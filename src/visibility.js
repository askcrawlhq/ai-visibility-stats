// Visibility of a brand in AI answers: answer rate, mention rate, citation rate and competitor share, each with a 95%
// interval and an `enough` flag. The same input always gives the same result, whatever the order of the answers.
import { mean, MIN_PROMPTS, rateIntervals, SEED } from "./bootstrap.js";
import { BRAND_RULES, brandKey, brandMatcher, brandsFinder, bodyText, domainMatcher, nameClash } from "./brand.js";
import { wilson } from "./wilson.js";

/** Bumped whenever a denominator, interval, matching rule or threshold changes. Same version, same results. */
export const METHOD_VERSION = "1.2.0";

/** A rate needs at least 30 distinct answers. At 30, the widest Wilson interval is about ±17 points: enough to read the interval, not to rank. */
export const MIN_SAMPLES = 30;
/** Failed and pending answers may be at most 20% (per-prompt average): failures are rarely random. */
export const MAX_MISSING_SHARE = 0.2;
/** Unknown outcomes (search or citation status unclear) may be at most 5%: why an outcome is unknown often depends on what it is. */
export const MAX_UNKNOWN_SHARE = 0.05;

const PER_PROMPT = "With more than one prompt, value is the average of the per-prompt rates, so each prompt counts equally and value can differ from count / sample_size.";
const DISTINCT =
  "Intervals and enough count distinct answers (distinct_sample_size): results for the same prompt whose text is identical after trimming and collapsing whitespace count once, " +
  "and results without text count once each. value still counts every result, because the same answer really was returned that many times.";
const method = () => ({
  version: METHOD_VERSION,
  denominators: {
    answer_rate: `answered / (answered + no_answer + refused). failed and pending are counted separately. ${PER_PROMPT} ${DISTINCT}`,
    mention_rate: `answered results that mention the brand / all answered results, including those without a search. Positive and negative mentions both count. ${PER_PROMPT} ${DISTINCT}`,
    citation_rate: `answered results with at least one target domain cited in the answer / answered results that searched and whose citations are all marked as cited or not cited. An empty citation list counts as not cited, unless every non-empty list in the group is unclear. A missing list is unknown. Inclusion never depends on the target domains. ${PER_PROMPT} ${DISTINCT}`,
    first_share: `answered results where the brand is mentioned before every other brand in brands / answered results that mention at least one of them. Only the brands given are ranked, not every brand in the answer. Each brand's mention_rate in brands uses the mention_rate denominator. ${PER_PROMPT} ${DISTINCT}`
  },
  brand_rules: BRAND_RULES,
  seed: SEED
});
// Map.groupBy, for Node.js versions before 21.
function groupBy(items, keyOf) {
  const groups = new Map();
  for (const item of items) {
    const key = keyOf(item);
    const list = groups.get(key);
    if (list) list.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}
const byText = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const isMissing = (answer) => answer.status === "failed" || answer.status === "pending";
const planKey = ({ engine, tier, conditions: { requested } }) => JSON.stringify([engine, tier, requested.country, requested.region]);
function fieldsOf(answer) {
  const { surface, interface: entry, login, thinking, actual, requested } = answer.conditions;
  return {
    engine: answer.engine,
    channel_id: answer.channel_id,
    tier: answer.tier,
    conditions: {
      surface,
      interface: entry,
      login,
      thinking,
      country: actual.country,
      region: actual.region,
      // Country and region are separate: with only the country known, different requested regions stay apart.
      requested_country: actual.country === null ? requested.country : null,
      requested_region: actual.region === null ? requested.region : null
    }
  };
}
const flatten = ({ conditions, ...rest }) => ({ ...rest, ...conditions });
const keyOf = (fields) => JSON.stringify(Object.values(flatten(fields)));
function group(answers) {
  const groups = /* @__PURE__ */ new Map();
  const ids = /* @__PURE__ */ new Set();
  const add = (answer, fields = fieldsOf(answer)) => {
    const key = keyOf(fields);
    let found = groups.get(key);
    if (!found) groups.set(key, found = { key, fields, answers: [], plans: /* @__PURE__ */ new Set(), planned: [] });
    found.answers.push(answer);
    found.plans.add(planKey(answer));
  };
  for (const answer of answers) {
    if (ids.has(answer.id)) throw new Error(`Duplicate answer id: ${answer.id}`);
    ids.add(answer.id);
    if (!isMissing(answer)) add(answer);
  }
  const finished = [...groups.values()].map((each) => ({ fields: each.fields, plans: new Set(each.plans) }));
  for (const answer of answers) {
    if (!isMissing(answer)) continue;
    const own = fieldsOf(answer);
    const plan = planKey(answer);
    const matches = finished.filter(
      ({ fields, plans }) => plans.has(plan) && (own.channel_id === null || fields.channel_id === own.channel_id) && ["surface", "interface", "login", "thinking", "country", "region"].every((name) => own.conditions[name] === null || own.conditions[name] === fields.conditions[name])
    );
    add(answer, matches.length === 1 ? matches[0].fields : own);
  }
  const byPlan = groupBy(answers, planKey);
  const sorted = [...groups.values()].sort((a, b) => byText(a.key, b.key));
  for (const each of sorted) {
    const { thinking } = each.fields.conditions;
    each.planned = [...each.plans].flatMap((plan) => byPlan.get(plan)).filter((answer) => {
      const other = answer.conditions.thinking;
      return other === thinking || isMissing(answer) && (other === null || thinking === null);
    });
  }
  return sorted;
}
// Some engines return word-for-word the same answer to the same prompt for a while. Counted as independent samples,
// they make the interval far too narrow (8 identical answers give [0.68, 1]). So answers to the same prompt with
// identical text (after trimming and collapsing whitespace) count once; nothing is merged by similarity. An answer
// without text can't be compared and counts once on its own.
const bodyOf = (answer) => answer.text ?? answer.markdown;
const normalizeAnswer = (body) => body.trim().replace(/\s+/g, " ");
// The same characters as \s in a JavaScript regular expression, which normalizeAnswer collapses.
const isSpace = (code) => code === 32 || code >= 9 && code <= 13 || code === 160 || code === 5760 || code >= 8192 && code <= 8202 || code === 8232 || code === 8233 || code === 8239 || code === 8287 || code === 12288 || code === 65279;
// Fingerprint of the normalised text (its length and two 32-bit hashes), in one pass without building a new string.
// Equal fingerprints are checked against the text again, so the result is exactly that of comparing normalised texts.
const fingerprints = /* @__PURE__ */ new WeakMap();
function fingerprint(answer, body) {
  let known = fingerprints.get(answer);
  if (known !== void 0) return known;
  let one = 2166136261;
  let two = 2537863820;
  let length = 0;
  let started = false;
  let space = false;
  const add = (code) => {
    one = Math.imul(one ^ code, 16777619);
    two = Math.imul(two ^ code, 1540483477);
    two ^= two >>> 13;
    length++;
  };
  for (let i = 0; i < body.length; i++) {
    const code = body.charCodeAt(i);
    if (isSpace(code)) {
      space = started;
      continue;
    }
    if (space) add(32);
    space = false;
    started = true;
    add(code);
  }
  fingerprints.set(answer, known = `${length}:${one >>> 0}:${two >>> 0}`);
  return known;
}
// How many distinct answers there are among answers to one prompt.
function distinctCount(answers) {
  const seen = /* @__PURE__ */ new Map();
  let count = 0;
  for (const answer of answers) {
    const body = bodyOf(answer);
    if (body === null) {
      count++;
      continue;
    }
    const key = fingerprint(answer, body);
    const bodies = seen.get(key);
    if (!bodies) seen.set(key, [body]);
    else if (bodies.some((other) => other === body || normalizeAnswer(other) === normalizeAnswer(body))) continue;
    else bodies.push(body);
    count++;
  }
  return count;
}
function tally(answers, outcome, reliable = true) {
  const seen = /* @__PURE__ */ new Map();
  for (const answer of answers) {
    const result = outcome(answer);
    if (result === void 0) continue;
    let prompt = seen.get(answer.prompt);
    if (!prompt) seen.set(answer.prompt, prompt = { count: 0, n: 0, unknown: 0, counted: [] });
    if (result === null) prompt.unknown++;
    else {
      prompt.n++;
      prompt.counted.push(answer);
      if (result) prompt.count++;
    }
  }
  const sorted = [...seen].sort(([a], [b]) => byText(a, b));
  return {
    prompts: new Map(sorted.filter(([, each]) => each.n > 0).map(([prompt, { count, n, counted }]) => [prompt, { count, n, distinct: distinctCount(counted) }])),
    due: new Set(seen.keys()),
    unknownShare: sorted.length ? mean(sorted.map(([, each]) => each.unknown / (each.unknown + each.n))) : 0,
    reliable
  };
}
function citationClarity(answers) {
  let clearLists = 0;
  let unclearLists = 0;
  for (const { status, search_triggered, citations } of answers) {
    if (status !== "answered" || search_triggered !== true || !citations?.length) continue;
    if (citations.every((each) => each.cited !== null)) clearLists++;
    else unclearLists++;
  }
  const emptyCounts = clearLists > 0 || unclearLists === 0;
  return {
    clear: ({ citations }) => citations !== null && (citations.length ? citations.every((each) => each.cited !== null) : emptyCounts),
    // Only empty lists seen: nothing shows the channel can tell cited sources apart, so no conclusion.
    proven: clearLists > 0
  };
}
function mentionTest(target) {
  const matches = brandMatcher(target);
  if (matches === null) return null;
  return (answer) => {
    const body = answer.text ?? answer.markdown;
    return body === null ? null : matches(body);
  };
}
function measure(answers, target, mentions = mentionTest(target)) {
  const isTarget = domainMatcher(target.domains);
  return group(answers).map((each) => {
    const clarity = citationClarity(each.answers);
    const answered = each.answers.filter((answer) => answer.status === "answered");
    const tallies = {
      answer_rate: tally(each.answers, (answer) => isMissing(answer) ? void 0 : answer.status === "answered")
    };
    if (mentions) {
      tallies.mention_rate = tally(answered, mentions);
    }
    if (isTarget) {
      tallies.citation_rate = tally(
        answered,
        (answer) => {
          if (answer.search_triggered === false) return void 0;
          if (answer.search_triggered === null || !clarity.clear(answer)) return null;
          return answer.citations.some((citation) => citation.cited === true && isTarget(citation));
        },
        clarity.proven
      );
    }
    return {
      ...each,
      tallies,
      asked: new Set(each.planned.map((answer) => answer.prompt)),
      present: new Set(each.answers.filter((answer) => !isMissing(answer)).map((answer) => answer.prompt)),
      missingShare: mean(
        [...groupBy(each.planned, (answer) => answer.prompt)].sort(([a], [b]) => byText(a, b)).map(([, list]) => list.filter(isMissing).length / list.length)
      ),
      searchUnknown: answered.filter((answer) => answer.search_triggered === null).length,
      citedUnknown: answered.filter((answer) => answer.search_triggered === true && !clarity.clear(answer)).length
    };
  });
}
const round = (value) => Math.round(value * 1e6) / 1e6 + 0;
// The rate counts every result; n is the number of distinct answers, which the interval uses.
const rateOf = ({ count, n, distinct }) => ({ rate: count / n, n: distinct });
// several: the plan has more than one prompt. Even if only one has data, it can't stand for the whole set.
function rates(results, source, several, only) {
  const prompts = results.map((result) => [...result?.prompts ?? []].filter(([prompt]) => !only || only.has(prompt)).map(([, each]) => each));
  const values = prompts.map((list) => list.map((each) => rateOf(each).rate));
  const measured = [...values.keys()].filter((index) => values[index].length > 0);
  const intervals = new Map(several ? rateIntervals(measured.map((index) => values[index])).map((interval, k) => [measured[k], interval]) : []);
  return results.map((result, index) => {
    const list = prompts[index];
    if (!result || list.length === 0) {
      return { count: 0, sample_size: 0, distinct_sample_size: 0, prompt_count: 0, value: null, low: null, high: null, method: null, enough: false };
    }
    const value = mean(values[index]);
    const samples = list.reduce((sum, each) => sum + each.n, 0);
    // The same answer counts once however often it came back: the interval and the sample threshold use this.
    const distinct = list.reduce((sum, each) => sum + each.distinct, 0);
    const interval = several ? intervals.get(index) : wilson(value, distinct);
    return {
      count: list.reduce((sum, each) => sum + each.count, 0),
      sample_size: samples,
      distinct_sample_size: distinct,
      prompt_count: list.length,
      value: round(value),
      low: round(interval.low),
      high: round(interval.high),
      method: several ? "cluster_bootstrap_95" : "wilson_95",
      enough: distinct >= MIN_SAMPLES && (!several || list.length >= MIN_PROMPTS) && // Round first: an average of 0.2s can be 0.2000…01.
      round(source.missingShare) <= MAX_MISSING_SHARE && round(result.unknownShare) <= MAX_UNKNOWN_SHARE && result.reliable
    };
  });
}
function shares(each, several, brands, found, own) {
  const answered = each.answers.filter((answer) => answer.status === "answered");
  const listed = (answer) => found.get(answer);
  const mentions = brands.map(
    (_, index) => index === 0 && own !== null ? void 0 : tally(answered, (answer) => listed(answer)?.some((one) => one.index === index) ?? null)
  );
  const firsts = brands.map(
    (_, index) => tally(answered, (answer) => {
      const list = listed(answer);
      return list === null ? null : list.length === 0 ? void 0 : list[0].index === index;
    })
  );
  const mentionRates = rates(mentions, each, several);
  const firstShares = rates(firsts, each, several);
  return brands.map((brand, index) => ({
    brand: brand.brand,
    key: brandKey(brand.brand),
    mention_rate: index === 0 && own !== null ? own : mentionRates[index],
    first_share: firstShares[index]
  }));
}
function duplicateNote(answered, distinct) {
  if (distinct >= answered) return null;
  return `The ${answered} answered results contain only ${distinct} distinct ${distinct === 1 ? "answer" : "answers"} (the same text for the same prompt, after trimming and collapsing whitespace): ` + "the same answer came back more than once. Rates count every result; intervals and enough count each distinct answer once.";
}
function report(answers, target, competitors) {
  const named = (each) => brandKey(each.brand ?? "") !== "";
  const ownBrand = named(target);
  const brands = competitors.length === 0 ? [] : [...ownBrand ? [target] : [], ...competitors.filter(named)];
  const clash = nameClash(brands);
  if (clash) throw new Error(`The name "${clash.second.name}" belongs to more than one brand`);
  const find = brandsFinder(brands);
  const found = /* @__PURE__ */ new Map();
  if (brands.length > 0) {
    for (const answer of answers) {
      if (answer.status !== "answered") continue;
      const body = answer.text ?? answer.markdown;
      found.set(answer, body === null ? null : find(bodyText(body)));
    }
  }
  const mentions = brands.length === 0 || !ownBrand ? mentionTest(target) : (answer) => found.get(answer)?.some((one) => one.index === 0) ?? null;
  return {
    method: method(),
    rows: measure(answers, target, mentions).map((each) => {
      const several = each.asked.size > 1;
      const counts = { answered: 0, no_answer: 0, refused: 0, failed: 0, pending: 0 };
      for (const answer of each.answers) counts[answer.status]++;
      const answered = each.answers.filter((answer) => answer.status === "answered");
      const distinct = [...groupBy(answered, (answer) => answer.prompt).values()].reduce((sum, list) => sum + distinctCount(list), 0);
      const [answerRate, mentionRate, citationRate] = rates([each.tallies.answer_rate, each.tallies.mention_rate, each.tallies.citation_rate], each, several);
      return {
        ...each.fields,
        prompt_count: new Set(each.answers.map((answer) => answer.prompt)).size,
        status_counts: counts,
        distinct_answers: distinct,
        duplicate_note: duplicateNote(counts.answered, distinct),
        answer_rate: answerRate,
        mention_rate: mentionRate,
        citation_rate: citationRate,
        search_unknown: each.searchUnknown,
        cited_unknown: each.citedUnknown,
        brands: brands.length === 0 ? null : shares(each, several, brands, found, ownBrand ? mentionRate : null)
      };
    })
  };
}
const STATUSES = ["answered", "no_answer", "refused", "failed", "pending"];
const orNull = (value) => (value === undefined ? null : value);
const textOrNull = (value) => (typeof value === "string" ? value : null);

// Fills in the optional fields of one answer. AskCrawl answers can be passed as they come from the API.
function input(answer, index) {
  const at = `answers[${index}]`;
  if (typeof answer?.prompt !== "string") throw new TypeError(`${at}.prompt must be a string`);
  if (typeof answer.engine !== "string" || answer.engine === "") throw new TypeError(`${at}.engine must name the AI platform, for example "chatgpt"`);
  const status = answer.status ?? "answered";
  if (!STATUSES.includes(status)) throw new TypeError(`${at}.status must be one of ${STATUSES.join(", ")}`);
  if (answer.citations != null && !Array.isArray(answer.citations)) throw new TypeError(`${at}.citations must be an array or null`);
  const conditions = answer.conditions ?? {};
  const place = (where) => ({ country: orNull(where?.country), region: orNull(where?.region) });
  return {
    // Ids are only used to refuse duplicates; an answer without one gets a private id.
    id: answer.id == null ? Symbol(at) : String(answer.id),
    prompt: answer.prompt,
    engine: answer.engine,
    channel_id: orNull(answer.channel_id ?? answer.channel?.id),
    tier: answer.tier ?? answer.channel?.tier ?? "basic",
    status,
    search_triggered: orNull(answer.search_triggered),
    text: textOrNull(answer.text),
    markdown: textOrNull(answer.markdown),
    citations: Array.isArray(answer.citations) ? answer.citations.map((each) => ({ url: orNull(each?.url), domain: orNull(each?.domain), cited: orNull(each?.cited) })) : null,
    conditions: {
      surface: orNull(conditions.surface),
      interface: orNull(conditions.interface),
      login: orNull(conditions.login),
      thinking: orNull(conditions.thinking),
      requested: place(conditions.requested),
      actual: place(conditions.actual),
    },
    prompt_set: null,
  };
}

/**
 * Rates with 95% intervals, one row per group of answers collected under the same conditions (engine, channel, tier,
 * surface, login, thinking, location; a field you leave out is one "unknown" value).
 *
 * target: { brand, aliases, exclude, domains }. Without brand, the mention rate is not measured; without a valid
 * domain, the citation rate is not measured (value null, not 0%). options.competitors: [{ brand, aliases, exclude }];
 * with them, each row gets brands[] with every brand's mention_rate and first_share.
 */
export function visibility(answers, target = {}, { competitors = [] } = {}) {
  if (!Array.isArray(answers)) throw new TypeError("answers must be an array");
  return report(answers.map(input), target ?? {}, competitors);
}
