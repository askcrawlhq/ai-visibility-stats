// Brand and domain matching. The rules are public and versioned: the full description is in README.md.
// Any change to a rule bumps BRAND_RULES_VERSION (and METHOD_VERSION in visibility.js).
//
// Only whether a brand is mentioned is checked, not whether the mention is positive: "I don't recommend Acme" counts.
const BRAND_RULES_VERSION = "2";
const BRAND_RULES = `brand-rules/${BRAND_RULES_VERSION}: checks the answer body only, never citation titles or URLs. Markdown links count by their visible text. Reference markers, numbered source lists, source labels, image alt text, emails and fenced code (also inside block quotes) are ignored; inline code counts. Text is normalized (NFKC, lower case, Latin accents removed, quotes, dashes and spaces unified, no space between CJK and Latin or digits). Letters and digits need a word boundary. Chinese, Hiragana and Thai do not. Katakana needs a boundary on both sides, Hangul only on the left. A match inside an excluded phrase does not count; other matches still do. Negative mentions count. Domains include their subdomains. Several brands are ordered by where each is first mentioned in the normalized body; at the same place the longer match comes first. A name or alias can belong to only one brand. See the README for the full rules.`;
const SOURCE_LINE_START = /^\s*(?:[-*+]\s+)?\[\^?\d+\]/;
const SOURCE_LINE_END = /https?:\/\/\S+$/i;
const FOOTNOTE_OR_REFERENCE = /^\s*\[(?:\^[^\]]+\]:|[^\]]+\]:\s*<?https?:\/\/)/i;
const LINK_TARGET = String.raw`\(\s*(<[^<>\n]{0,4000}>|(?:[^\s()<>]|\([^\s()]{0,500}\)){0,4000})(?:\s+(?:"[^"\n]{0,500}"|'[^'\n]{0,500}'))?\s*\)`;
const LINK_LABEL = String.raw`\[((?:[^\[\]\n]|\[[^\[\]\n]{0,200}\]){0,500})\]`;
const IMAGE = new RegExp(`!${LINK_LABEL}${LINK_TARGET}`, "g");
const LINK = new RegExp(`${LINK_LABEL}${LINK_TARGET}`, "g");
const BARE_URL = /(?:https?:\/\/(?:[\p{L}\p{N}-]{1,63}\.){0,10}|\bwww\.)(?:\([!#-'*-;=?-Z^_a-z~]{0,500}\)|[!#-'+-;=?-Z^_a-z~])+/giu;
const EMAIL = /[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63})+/g;
const BLOCK_TAG = /<\/?(?:br|p|div|li|ul|ol|tr|td|th|table|h[1-6])\b[^<>]*>/gi;
const REFERENCE = /\[\^[^\]\s]{1,50}\]|\[\d{1,3}(?:\s*[,，、–-]\s*\d{1,3})*\]|【(?:\d+|turn\d+)[^】\n]{0,50}】/g;
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'", nbsp: " " };
const BLOCK_START = /^\s*(?:#{1,6}\s|[-*+•]\s|\d+[.)、]|>|\|)/;
const STANDALONE = /^\s*(?:#{1,6}\s|\|)/;
function isSourceLabel(label, target) {
  const text = label.replace(/[*`_]/g, "").trim();
  if (/^\[?\^?\d+\]?$/.test(text)) return true;
  if (!/^[\p{L}\p{N}.-]+\.\p{L}{2,}$/u.test(text)) return false;
  const address = target.replace(/^<|>$/g, "");
  const host = hostname(address);
  if (host === null || host.replace(/^www\./, "") !== hostname(text)?.replace(/^www\./, "")) return false;
  const path = /^[a-z]+:\/\/[^/?#]+(\/[^?#]*)?/i.exec(address)?.[1];
  return path !== void 0 && path !== "/";
}
const QUOTED = /^[ \t]*((?:>[ \t]*)*)(.*)$/;
function withoutFences(text) {
  const lines = text.split("\n");
  const parts = lines.map((line) => {
    const [, quotes, rest] = QUOTED.exec(line);
    return { depth: quotes.split(">").length - 1, rest };
  });
  const kept = [];
  for (let i = 0; i < lines.length; i++) {
    const fence = /^(`{3,}|~{3,})/.exec(parts[i].rest)?.[1];
    let end = -1;
    if (fence !== void 0) {
      const { depth } = parts[i];
      for (let j = i + 1; j < lines.length; j++) {
        const { depth: inner, rest } = parts[j];
        if (depth > 0 && inner < depth) break;
        if (inner === depth && rest.startsWith(fence) && /^[`~]*[ \t]*$/.test(rest.slice(fence.length))) {
          end = j;
          break;
        }
      }
    }
    if (end < 0) kept.push(lines[i]);
    else {
      kept.push("\n\n");
      i = end;
    }
  }
  return kept.join("\n");
}
/** The text a reader sees in a markdown answer: no fenced code, URLs, emails, images, reference markers or source lists. */
function readableText(source) {
  const withoutCode = withoutFences(source.replace(/\r\n?/g, "\n")).replace(/<(cite|script|style)\b[^<>]*>[\s\S]*?<\/\1\s*>/gi, " ");
  const lines = withoutCode.split("\n").map((line) => {
    if (FOOTNOTE_OR_REFERENCE.test(line)) return "";
    return SOURCE_LINE_START.test(line) && SOURCE_LINE_END.test(line.trimEnd()) ? "" : line;
  });
  const inline = lines.join("\n").replace(IMAGE, " ").replace(LINK, (_, label, target) => isSourceLabel(label, target) ? " " : label).replace(BARE_URL, " ").replace(EMAIL, " ").replace(BLOCK_TAG, "\n\n").replace(/<\/?[a-z][a-z0-9-]*(?:\s[^<>]*)?\/?>/gi, "").replace(REFERENCE, " ").replace(/[¹²³⁰⁴-⁹₀-₉①-⓿❶-➓]+/g, " ").replace(/`+|\*{2,}|~~/g, "").replace(/(?<![\p{L}\p{N}*\\])\*(?=[^\s*])([^*\n]{1,300})(?<=[^\s*])\*/gu, "$1").replace(/\\([!-/:-@[-`{-~])/g, "$1").replace(/&(amp|lt|gt|quot|apos|#39|nbsp);/g, (_, name) => ENTITIES[name]);
  let text = "";
  let previous = "";
  for (const line of inline.split("\n")) {
    const separate = !line.trim() || !previous.trim() || BLOCK_START.test(line) || STANDALONE.test(previous);
    text += (separate ? "\n" : " ") + line;
    previous = line;
  }
  return text;
}
const CJK = String.raw`[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}ー]`;
const LATIN = String.raw`[\p{Script=Latin}\p{Nd}]`;
const MIXED_SPACE = new RegExp(`(?<=${CJK}) (?=${LATIN})|(?<=${LATIN}) (?=${CJK})`, "gu");
/** NFKC, lower case, Latin accents removed, quotes, dashes and spaces unified, no space between CJK and Latin or digits. Bodies and names use the same steps. */
function normalizeText(source) {
  let text = source.replace(/[™℠®©]/g, "").replace(/[‘’‚‛ʼ′´`]/g, "'").normalize("NFKC").toLowerCase().replace(/[­​-‏⁠-⁤︀-️﻿]/g, "").replace(/[‐-―−]/g, "-").replace(/ς/g, "\u03C3");
  if (/[^\x00-\x7f]/.test(text)) {
    text = text.normalize("NFD").replace(/(\p{Script=Latin})[̀-ͯ]+/gu, "$1").normalize("NFC");
  }
  return text.replace(/[^\S\n]+/g, " ").replace(MIXED_SPACE, "");
}
const normalizeNames = (names) => [
  ...new Set(names.map((name) => normalizeText((name ?? "").replace(/\s+/g, " ")).trim()).filter(Boolean))
];
function kindOf(char) {
  if (char === "") return "other";
  if (/[\p{Script=Katakana}ー]/u.test(char)) return "katakana";
  if (/\p{Script=Hangul}/u.test(char)) return "hangul";
  if (/\p{M}/u.test(char)) return "mark";
  if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Bopomofo}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u.test(char)) return "unspaced";
  return /[\p{L}\p{N}]/u.test(char) ? "word" : "other";
}
const charAt = (text, index) => {
  const point = text.codePointAt(index);
  return point === void 0 ? "" : String.fromCodePoint(point);
};
function charBefore(text, index) {
  if (index <= 0) return "";
  const low = text.charCodeAt(index - 1);
  return low >= 56320 && low <= 57343 && index >= 2 ? text.slice(index - 2, index) : text[index - 1];
}
const isDigit = (char) => char !== void 0 && char >= "0" && char <= "9";
function bounded(text, start, end) {
  const before = kindOf(charBefore(text, start));
  const first = kindOf(charAt(text, start));
  if ((first === "word" || first === "katakana" || first === "hangul") && before === first) return false;
  if (first === "word" && before === "mark") return false;
  if (first === "other" && before === "word") return false;
  if (isDigit(text[start]) && text[start - 1] === "." && isDigit(text[start - 2])) return false;
  const after = kindOf(charAt(text, end));
  const last = kindOf(charBefore(text, end));
  if (after === "mark") return false;
  if ((last === "word" || last === "katakana") && after === last) return false;
  return !(isDigit(text[end - 1]) && text[end] === "." && isDigit(text[end + 1]));
}
function* occurrences(text, name) {
  for (let start = text.indexOf(name); start >= 0; start = text.indexOf(name, start + 1)) {
    const end = start + name.length;
    if (bounded(text, start, end)) yield [start, end];
  }
}
function namesOf(target) {
  if (normalizeNames([target.brand]).length === 0) return null;
  return { names: normalizeNames([target.brand, ...target.aliases ?? []]), excluded: normalizeNames(target.exclude ?? []) };
}
function firstSpan(text, { names, excluded }) {
  let blocked;
  let first = null;
  for (const name of names) {
    for (const [start, end] of occurrences(text, name)) {
      if (first !== null && start > first[0]) break;
      blocked ??= excluded.flatMap((phrase) => [...occurrences(text, phrase)]);
      if (blocked.some(([from, to]) => from <= start && end <= to)) continue;
      if (first === null || start < first[0] || end > first[1]) first = [start, end];
      break;
    }
  }
  return first;
}
/** readableText, then normalizeText. Compute once per answer when checking several brands. */
const bodyText = (body) => normalizeText(readableText(body));
/** A brand name as compared: spellings that differ only in case, width or spacing get the same key. */
const brandKey = (name) => normalizeNames([name])[0] ?? "";
/** Returns a test for one brand ({ brand, aliases, exclude }), or null when no brand name is given (not measured, not "no mention"). */
function brandMatcher(target) {
  const names = namesOf(target);
  if (names === null) return null;
  return (body) => firstSpan(bodyText(body), names) !== null;
}
/** Whether the body mentions the brand; null when no brand name is given. */
function mentionsBrand(body, target) {
  return brandMatcher(target)?.(body) ?? null;
}
/** The first name or alias (after normalization) that belongs to two brands, or null. */
function nameClash(brands) {
  const owners = /* @__PURE__ */ new Map();
  for (const [index, target] of brands.entries()) {
    const names = [[null, target.brand ?? ""], ...(target.aliases ?? []).map((name, alias) => [alias, name])];
    for (const [alias, name] of names) {
      const key = brandKey(name);
      if (key === "") continue;
      const seen = owners.get(key);
      if (seen === void 0) owners.set(key, { brand: index, alias, name });
      else if (seen.brand !== index) return { first: seen, second: { brand: index, alias, name } };
    }
  }
  return null;
}
/** Returns a function that takes bodyText(body) and lists the brands mentioned, in order of first mention; at the same place the longer match comes first. */
function brandsFinder(targets) {
  const compiled = targets.map(namesOf);
  return (text) => compiled.flatMap((names, index) => {
    const found = names === null ? null : firstSpan(text, names);
    return found === null ? [] : [{ index, start: found[0], end: found[1] }];
  }).sort((a, b) => a.start - b.start || b.end - a.end || a.index - b.index);
}
/** The hostname of a URL or bare domain (WHATWG URL rules, IDN as punycode), or null. */
function hostname(source) {
  const text = source.trim();
  const address = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `http://${text.replace(/^\/\//, "")}`;
  let parsed;
  try {
    parsed = new URL(address);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  const host = parsed.hostname.replace(/\.+$/, "");
  return host.includes(".") ? host : null;
}
const SHARED_SUFFIX = /^(?:com|net|org|edu|gov|gob|gouv|ac|co|go|or|ne|re|mil|nhs)\.[a-z]{2}$/;
/** A target domain without a leading "*." or "www." (kept when the rest would be a shared suffix such as gov.uk). */
function normalizeDomain(source) {
  const host = hostname(source.trim().replace(/^\*?\./, ""));
  if (host === null || !host.startsWith("www.")) return host;
  const rest = host.slice(4);
  return rest.includes(".") && !SHARED_SUFFIX.test(rest) ? rest : host;
}
/** Returns a test for sources ({ url, domain }) on the domains or their subdomains, or null when no domain is valid (not measured). */
function domainMatcher(domains) {
  const targets = [...new Set((domains ?? []).map(normalizeDomain).filter((each) => each !== null))];
  if (targets.length === 0) return null;
  return (source) => {
    const host = (source.url ? hostname(source.url) : null) ?? (source.domain ? hostname(source.domain) : null);
    return host !== null && targets.some((target) => host === target || host.endsWith(`.${target}`));
  };
}
function citedFor(isTarget, citations) {
  if (isTarget === null || citations === null) return null;
  const own = citations.filter(isTarget);
  if (own.some((each) => each.cited === true)) return true;
  return own.some((each) => each.cited === null) ? null : false;
}
/** Compiles the brands once; returns (body, citations) => the mentioned brands with position (from 1) and cited, or null without a body. */
function brandReader(brands) {
  const find = brandsFinder(brands);
  const keys = brands.map((each) => brandKey(each.brand ?? ""));
  const domains = brands.map((each) => domainMatcher(each.domains));
  return (body, citations) => {
    if (body === null) return null;
    return find(bodyText(body)).map((found, i) => ({ brand: brands[found.index].brand, key: keys[found.index], position: i + 1, cited: citedFor(domains[found.index], citations) }));
  };
}
/** The brands given that one answer mentions, in order. Only the brands given are recognised; others are never guessed. */
const brandMentions = (body, citations, brands) => brandReader(brands)(body, citations);
export {
  BRAND_RULES,
  BRAND_RULES_VERSION,
  bodyText,
  brandKey,
  brandMatcher,
  brandMentions,
  brandReader,
  brandsFinder,
  domainMatcher,
  hostname,
  mentionsBrand,
  nameClash,
  normalizeDomain,
  normalizeText,
  readableText
};
