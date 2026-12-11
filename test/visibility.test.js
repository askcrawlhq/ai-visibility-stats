// visibility(): denominators, the enough flag, competitor share and input handling.
import assert from "node:assert/strict";
import { test } from "node:test";
import { MIN_SAMPLES, visibility } from "../index.js";

const times = (count, make) => Array.from({ length: count }, (_, i) => make(i));
const target = { brand: "Acme", domains: ["acme.com"] };

test("works with nothing but prompt, engine and text", () => {
  const answers = [
    { prompt: "best crm", engine: "chatgpt", text: "Acme is good" },
    { prompt: "best crm", engine: "chatgpt", text: "Beta is good" },
  ];
  const [row] = visibility(answers, target).rows;
  assert.equal(row.engine, "chatgpt");
  assert.deepEqual([row.mention_rate.count, row.mention_rate.sample_size, row.mention_rate.value, row.mention_rate.method], [1, 2, 0.5, "wilson_95"]);
  // search_triggered missing: unknown, so the citation rate has no data rather than 0%.
  assert.equal(row.citation_rate.value, null);
  assert.equal(row.search_unknown, 2);
});

test("one row per engine; failed and pending never enter a rate", () => {
  const answers = [
    { prompt: "q", engine: "a", text: "Acme" },
    { prompt: "q", engine: "a", status: "failed" },
    { prompt: "q", engine: "a", status: "no_answer" },
    { prompt: "q", engine: "b", text: "none" },
  ];
  const rows = visibility(answers, target).rows;
  assert.deepEqual(rows.map((row) => row.engine), ["a", "b"]);
  assert.deepEqual(rows[0].status_counts, { answered: 1, no_answer: 1, refused: 0, failed: 1, pending: 0 });
  assert.deepEqual([rows[0].answer_rate.count, rows[0].answer_rate.sample_size], [1, 2]);
  assert.deepEqual([rows[0].mention_rate.count, rows[0].mention_rate.sample_size], [1, 1]);
});

test("citation rate: only answers that searched, with every source marked", () => {
  const answers = [
    { prompt: "q", engine: "e", search_triggered: true, text: "x", citations: [{ url: "https://acme.com/a", cited: true }] },
    { prompt: "q", engine: "e", search_triggered: true, text: "x", citations: [{ url: "https://other.com", cited: true }, { url: "https://acme.com", cited: false }] },
    { prompt: "q", engine: "e", search_triggered: true, text: "x", citations: [] },
    { prompt: "q", engine: "e", search_triggered: false, text: "x", citations: [] },
    { prompt: "q", engine: "e", search_triggered: true, text: "x", citations: [{ url: "https://acme.com", cited: null }] },
  ];
  const [row] = visibility(answers, target).rows;
  assert.deepEqual([row.citation_rate.count, row.citation_rate.sample_size], [1, 3]);
  assert.equal(row.cited_unknown, 1);
});

test("several prompts: each prompt counts equally, with a resampled interval", () => {
  const answers = times(10, (p) => times(p === 0 ? 10 : 3, (i) => ({ prompt: `q${p}`, engine: "e", text: i === 0 && p < 5 ? "Acme" : "none" }))).flat();
  const [row] = visibility(answers, target).rows;
  assert.equal(row.mention_rate.method, "cluster_bootstrap_95");
  assert.equal(row.mention_rate.prompt_count, 10);
  // Average of per-prompt rates (0.1 + 4 × 1/3 + 5 × 0) / 10, not 5 / 37.
  assert.equal(row.mention_rate.value, Math.round(((0.1 + 4 / 3) / 10) * 1e6) / 1e6);
});

test("enough needs 30 distinct answers, 10 prompts with several, few failures and few unknowns", () => {
  // Every answer has its own text: answers with the same text count once (see below).
  const make = (prompts, samples, extra = []) => [...times(prompts, (p) => times(samples, (i) => ({ prompt: `q${p}`, engine: "e", text: `${(p + i) % 3 === 0 ? "Acme" : "no"} ${i}` }))).flat(), ...extra];
  assert.equal(visibility(make(1, MIN_SAMPLES), target).rows[0].mention_rate.enough, true);
  assert.equal(visibility(make(1, MIN_SAMPLES - 1), target).rows[0].mention_rate.enough, false);
  assert.equal(visibility(make(10, 3), target).rows[0].mention_rate.enough, true);
  assert.equal(visibility(make(9, 4), target).rows[0].mention_rate.enough, false);
  const failures = times(10, (p) => ({ prompt: `q${p}`, engine: "e", status: "failed" }));
  assert.equal(visibility(make(10, 3, failures), target).rows[0].mention_rate.enough, false);
});

test("the same answer returned many times counts once in the interval and in enough, not in value", () => {
  const copies = (count, text) => times(count, () => ({ prompt: "q", engine: "e", text }));
  const [row] = visibility([...copies(30, "Acme is best"), ...copies(10, "  Acme   is best\n")], target).rows;
  assert.deepEqual([row.mention_rate.value, row.mention_rate.sample_size, row.mention_rate.distinct_sample_size, row.mention_rate.enough], [1, 40, 1, false]);
  assert.equal(row.distinct_answers, 1);
  assert.match(row.duplicate_note, /40 answered results contain only 1 distinct answer/);
  const [mixed] = visibility([...copies(6, "Acme"), ...copies(1, "Beta"), ...copies(1, "Gamma")], target).rows;
  assert.deepEqual([mixed.mention_rate.value, mixed.mention_rate.distinct_sample_size, mixed.distinct_answers], [0.75, 3, 3]);
  const [unique] = visibility([...copies(1, "Acme"), ...copies(1, "Beta")], target).rows;
  assert.deepEqual([unique.distinct_answers, unique.duplicate_note], [2, null]);
});

test("competitor share: brand first, then competitors; first_share splits answers that mention any", () => {
  const answers = [
    { prompt: "q", engine: "e", text: "Acme then Beta" },
    { prompt: "q", engine: "e", text: "Beta then Acme" },
    { prompt: "q", engine: "e", text: "Beta only" },
    { prompt: "q", engine: "e", text: "nobody" },
  ];
  const [row] = visibility(answers, { brand: "Acme" }, { competitors: [{ brand: "Beta" }] }).rows;
  assert.deepEqual(row.brands.map((each) => [each.brand, each.mention_rate.value, each.first_share.count, each.first_share.sample_size]), [["Acme", 0.5, 1, 3], ["Beta", 0.75, 2, 3]]);
  assert.equal(visibility(answers, { brand: "Acme" }).rows[0].brands, null);
  assert.throws(() => visibility(answers, { brand: "Acme" }, { competitors: [{ brand: "ACME" }] }), /more than one brand/);
});

test("not measured is null, never 0%", () => {
  const [row] = visibility([{ prompt: "q", engine: "e", text: "Acme" }]).rows;
  assert.equal(row.mention_rate.value, null);
  assert.equal(row.citation_rate.value, null);
});

test("the order of the answers doesn't matter", () => {
  const answers = times(12, (p) => times(3, (i) => ({ prompt: `q${p}`, engine: i % 2 ? "a" : "b", text: (p * i) % 4 ? "Acme" : "no" }))).flat();
  assert.deepEqual(visibility([...answers].reverse(), target), visibility(answers, target));
});

test("AskCrawl answers can be passed as they are", () => {
  const answer = {
    id: "ans_1", job_id: "job_1", engine: "perplexity.api", prompt: "q", status: "answered", search_triggered: true, text: "Acme", markdown: "Acme",
    citations: [{ position: 1, url: "https://acme.com/x", domain: "acme.com", title: "t", cited: true }],
    conditions: { surface: "api", interface: "official-api", login: null, thinking: null, requested: { country: "US", region: null }, actual: { country: null, region: null } },
    channel: { id: "c1", tier: "basic", fallback: false },
  };
  const [row] = visibility([answer], target).rows;
  assert.deepEqual([row.channel_id, row.tier, row.conditions.surface, row.conditions.requested_country, row.citation_rate.count], ["c1", "basic", "api", "US", 1]);
});

test("bad input is refused with the field named; duplicate ids throw", () => {
  assert.throws(() => visibility([{ engine: "e" }]), /answers\[0\]\.prompt/);
  assert.throws(() => visibility([{ prompt: "q" }]), /answers\[0\]\.engine/);
  assert.throws(() => visibility([{ prompt: "q", engine: "e", status: "ok" }]), /status/);
  assert.throws(() => visibility([{ id: 1, prompt: "q", engine: "e" }, { id: "1", prompt: "q", engine: "e" }]), /Duplicate answer id/);
  assert.doesNotThrow(() => visibility([{ prompt: "q", engine: "e" }, { prompt: "q", engine: "e" }]));
});
