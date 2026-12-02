// The public brand and domain rules, one example per rule (see the README).
import assert from "node:assert/strict";
import { test } from "node:test";
import { BRAND_RULES, BRAND_RULES_VERSION, brandMentions, domainMatcher, mentionsBrand, nameClash, normalizeDomain, readableText } from "../index.js";

const says = (body, target) => mentionsBrand(body, typeof target === "string" ? { brand: target } : target);

test("letters and digits need a word boundary", () => {
  assert.equal(says("They said so.", "AI"), false);
  assert.equal(says("Try Qwen3 today", "Qwen"), false);
  assert.equal(says("Try Qwen today", "Qwen"), true);
  assert.equal(says("GPT-5.1 is out", "GPT-5"), false);
  assert.equal(says("We use example.net", ".NET"), false);
  assert.equal(says("C++ and Yahoo! work", "Yahoo!"), true);
});

test("case, width, accents and CJK spacing are normalized", () => {
  assert.equal(says("ＨＵＢＳＰＯＴ is popular", "HubSpot"), true);
  assert.equal(says("Nestlé makes coffee", "Nestle"), true);
  assert.equal(says("推荐小米 SU7", "小米SU7"), true);
  assert.equal(says("推荐华为手机", "华为"), true);
});

test("Katakana needs a boundary on both sides, Hangul only on the left", () => {
  assert.equal(says("オンラインで買う", "ライン"), false);
  assert.equal(says("삼성은 좋다", "삼성"), true);
  assert.equal(says("온라인 쇼핑", "라인"), false);
});

test("links count by their visible text; URLs, source labels, images, code blocks and source lists don't", () => {
  assert.equal(says("See [Acme](https://acme.com) for details", "Acme"), true);
  assert.equal(says("Read https://acme.com/guide first", "acme"), false);
  assert.equal(says("Source: [acme.com](https://acme.com/guide/x)", "acme.com"), false);
  assert.equal(says("![Acme logo](https://x.com/a.png)", "Acme"), false);
  assert.equal(says("Intro\n\n```\nAcme\n```\n\nEnd", "Acme"), false);
  assert.equal(says("Intro\n\n[1] Acme review https://example.com/acme", "Acme"), false);
  assert.equal(says("Use `Acme` here", "Acme"), true);
  assert.equal(readableText("HubSpot[1]is").includes("HubSpot is"), true);
});

test("excluded phrases block only matches fully inside them", () => {
  const target = { brand: "Apple", exclude: ["apple pie"] };
  assert.equal(says("I love apple pie", target), false);
  assert.equal(says("Apple pie and Apple phones", target), true);
});

test("negative mentions count; no brand means not measured", () => {
  assert.equal(says("I don't recommend Acme", "Acme"), true);
  assert.equal(mentionsBrand("Acme", {}), null);
});

test("brands are ordered by first mention; the longer match first at the same place", () => {
  // "Zoho" is first mentioned inside "Zoho CRM": same place, shorter match, so second.
  const found = brandMentions("Zoho CRM beats HubSpot", [], [{ brand: "HubSpot" }, { brand: "Zoho" }, { brand: "Zoho CRM" }]);
  assert.deepEqual(found.map((each) => [each.brand, each.position]), [["Zoho CRM", 1], ["Zoho", 2], ["HubSpot", 3]]);
  assert.deepEqual(brandMentions("HubSpot, then Zoho", [], [{ brand: "Zoho" }, { brand: "HubSpot" }]).map((each) => each.brand), ["HubSpot", "Zoho"]);
  assert.equal(brandMentions(null, [], [{ brand: "Acme" }]), null);
  assert.deepEqual(brandMentions("nothing here", [], [{ brand: "Acme" }]), []);
});

test("cited: true, false, or null when unclear", () => {
  const brands = [{ brand: "Acme", domains: ["acme.com"] }];
  assert.equal(brandMentions("Acme", [{ url: "https://www.acme.com/a", cited: true }], brands)[0].cited, true);
  assert.equal(brandMentions("Acme", [{ url: "https://acme.com/a", cited: false }], brands)[0].cited, false);
  assert.equal(brandMentions("Acme", [{ url: "https://acme.com/a", cited: null }], brands)[0].cited, null);
  assert.equal(brandMentions("Acme", null, brands)[0].cited, null);
});

test("a name can belong to only one brand", () => {
  assert.notEqual(nameClash([{ brand: "Microsoft", aliases: ["Copilot"] }, { brand: "GitHub", aliases: ["copilot"] }]), null);
  assert.equal(nameClash([{ brand: "Acme", aliases: ["ACME"] }, { brand: "Beta" }]), null);
});

test("domains include subdomains but not look-alikes", () => {
  const isTarget = domainMatcher(["www.example.com"]);
  assert.equal(isTarget({ url: "https://blog.example.com/x" }), true);
  assert.equal(isTarget({ url: "https://notexample.com" }), false);
  assert.equal(isTarget({ url: "https://example.com.evil.com" }), false);
  assert.equal(isTarget({ domain: "EXAMPLE.com" }), true);
  assert.equal(normalizeDomain("www.gov.uk"), "www.gov.uk");
  assert.equal(domainMatcher(["not a domain"]), null);
});

test("the rules text carries its version", () => {
  assert.match(BRAND_RULES, new RegExp(`^brand-rules/${BRAND_RULES_VERSION}:`));
});
