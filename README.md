# ai-visibility-stats

How often does an AI platform mention your brand, cite your site, or name you before a competitor? Ask the same question many times and the answers vary, so a single percentage isn't enough. This package turns repeated AI answers into **mention rate, citation rate and competitor share, each with a 95% interval and a flag that says whether there is enough data**.

**中文：** AI 可见度统计的小工具包。同一个问题问 AI 很多次，回答每次都不一样，单个百分比说明不了问题。这个包把多次采样的 AI 回答（ChatGPT、Perplexity、Gemini、Google AI 概览、DeepSeek、豆包、元宝、千问……）算成**品牌提及率、域名引用率和竞品份额，每个都带 95% 区间和"样本够不够"的标记**，用于 GEO 监测和 AI 搜索里的品牌曝光分析。零依赖、不联网。

- Works with answers from any source: ChatGPT, Perplexity, Gemini, Google AI Overviews, Copilot, DeepSeek, Doubao, your own scraper or a CSV export.
- No dependencies, no network. Node.js 18+, ESM, types included.
- The same input always gives the same result, whatever the order of the answers.
- If it can't see a difference or doesn't have enough data, it says so: `enough: false`, and `null` (never 0%) when something wasn't measured.

```bash
npm install ai-visibility-stats
```

## Quick start

```js
import { visibility } from "ai-visibility-stats";

const answers = [
  { prompt: "best crm for small business", engine: "chatgpt", search_triggered: true, text: "HubSpot is a good start. Zoho is cheaper…",
    citations: [{ url: "https://www.hubspot.com/products/crm", cited: true }, { url: "https://www.zoho.com/crm/", cited: false }] },
  { prompt: "best crm for small business", engine: "chatgpt", search_triggered: true, text: "Zoho CRM and Pipedrive…", citations: [] },
  // … more samples of the same prompts, and other engines
];

const report = visibility(answers, { brand: "HubSpot", domains: ["hubspot.com"] }, { competitors: [{ brand: "Zoho", aliases: ["Zoho CRM"] }, { brand: "Pipedrive" }] });

for (const row of report.rows) {
  const { value, low, high, enough } = row.mention_rate;
  console.log(row.engine, `mentioned in ${value} (95% ${low}–${high})`, enough ? "" : "(not enough data)");
  for (const each of row.brands) console.log("  ", each.brand, "mentioned first in", each.first_share.value);
}
```

## With real AI answers / 配合真实 AI 回答

Answers from the [`askcrawl`](https://www.npmjs.com/package/askcrawl) client ([Python on PyPI](https://pypi.org/project/askcrawl/)) can be passed in as they are. The public demo key `ac_DEMO-public-samples-no-charge` returns one real saved answer per platform and never charges (get your own key in the [console](https://www.askcrawl.com/console/keys/?utm_source=ai-visibility-stats)):
[`askcrawl`](https://www.npmjs.com/package/askcrawl)（[Python 版 PyPI](https://pypi.org/project/askcrawl/)，AI 可见度 / GEO 数据 API）拿到的回答可以直接传进来。公开演示 Key `ac_DEMO-public-samples-no-charge` 每个端返回一条真实样例，不收费（[控制台建 Key](https://www.askcrawl.com/zh/console/keys/?utm_source=ai-visibility-stats)）：

```js
import { AskCrawl } from "askcrawl";
import { visibility } from "ai-visibility-stats";

const client = new AskCrawl({ apiKey: "ac_DEMO-public-samples-no-charge" });
// Rerun to get the same job at no extra charge. For a new run, change run-1 to run-2.
const job = await client.ask({ prompts: ["best crm for small business"], engines: ["chatgpt.web"], maxPrice: "0.05", idempotencyKey: "visibility-stats-crm-chatgpt-d7bb562f-run-1" });
const answers = [];
for await (const answer of client.answers(job.id)) answers.push(answer);

const report = visibility(answers, { brand: "HubSpot", domains: ["hubspot.com"] });
for (const row of report.rows.filter((r) => r.mention_rate.value)) console.log(row.engine, row.mention_rate.value, row.citation_rate.value, row.mention_rate.enough);
```

Real output (2026-12-06). One sample per platform, so `enough` is `false`; `null` means there were no sources to check, not 0%:
真实输出（2026-12-06）。每个端只有一条样本，所以 `enough` 都是 `false`；`null` 表示这个端这次没有可核对的来源，不是 0%：

```text
claude.api 1 0 false
copilot.web 1 0 false
doubao.web 1 0 false
doubao.web_signed_out 1 null false
google.ai_overview 1 null false
naver.ai_briefing 1 null false
naver.ai_tab 1 0 false
perplexity.api 1 null false
perplexity.web 1 0 false
```

Each answer needs only `prompt` and `engine`. The rest is optional:

| Field | Meaning |
|---|---|
| `prompt` | The question. Answers to the same prompt are samples of one prompt |
| `engine` | The AI platform, any label you like (`"chatgpt"`, `"perplexity.web"`) |
| `status` | `answered` (default), `no_answer`, `refused`, `failed` or `pending` |
| `text`, `markdown` | The answer body. `text` is used first. Neither means the mention can't be judged |
| `search_triggered` | `true` if the platform searched the web, `false` if not. Missing means unknown, and the answer is left out of the citation rate |
| `citations` | `[{ url, domain, cited }]`. `cited: true` used in the answer, `false` only found while searching, missing or `null` can't tell. `[]` means no citations; a missing list means unknown |
| `id` | Optional. The same id twice throws |
| `channel_id`, `tier`, `conditions` | Optional collection details (surface, login, thinking, requested and actual country/region). Answers are grouped by them |

Answers from the [AskCrawl API](https://www.askcrawl.com) already have this shape, so you can pass them as they are:

```js
import { AskCrawl } from "askcrawl";
import { visibility } from "ai-visibility-stats";

const client = new AskCrawl();
const answers = [];
for await (const answer of client.answers(jobId)) answers.push(answer);
visibility(answers, { brand: "HubSpot", domains: ["hubspot.com"] });
```

## What you get

One row per engine (and per distinct set of collection conditions):

```js
{
  engine: "chatgpt",
  prompt_count,                 // prompts with answers in this row
  status_counts: { answered, no_answer, refused, failed, pending },
  distinct_answers,             // answered results with different text (repeats of one answer count once)
  duplicate_note,               // a sentence when some answers came back more than once, otherwise null
  answer_rate:   { count, sample_size, distinct_sample_size, prompt_count, value, low, high, method, enough },
  mention_rate:  { … },         // same shape; value, low and high are null when not measured
  citation_rate: { … },
  search_unknown,               // answered, but can't tell whether it searched
  cited_unknown,                // searched, but can't tell which sources were used
  brands: [{ brand, key, mention_rate: { … }, first_share: { … } }, …]  // null without competitors
}
```

`method` is `"wilson_95"` with one prompt and `"cluster_bootstrap_95"` with several. Values are rounded to 6 decimal places.

`report.method` records the method version, the denominators, the brand rules and the random seed, so anyone can reproduce the numbers.

### Denominators

| Metric | Numerator | Denominator |
|---|---|---|
| `answer_rate` | `answered` | `answered` + `no_answer` + `refused` |
| `mention_rate` | answers that mention the brand | all `answered` results with a body, including those without a search |
| `citation_rate` | answers with at least one target domain cited in the body | `answered` results that searched and where every source is marked as cited or not cited |
| `brands[].mention_rate` | answers that mention this brand | the same as `mention_rate` |
| `brands[].first_share` | answers where this brand comes first | `answered` results with a body that mention at least one of the brands given. The brands add up to about 100% |

- `failed` and `pending` are never in a denominator. They are counted separately.
- If an answered result has no body, it is left out of the mention rate. An empty string counts as no mention.
- If we can't tell whether an answer searched, it counts in `search_unknown`, even if it has citations: including only answers with citations would bias the rate.
- **A `null` citation list counts in `cited_unknown`; an empty list (`[]`) counts as not cited**, unless every non-empty list in the group is unclear.
- **Whether an answer is included never depends on the target domain.** If any source is unclear, the whole answer is left out. Otherwise only "not cited" answers would remain, and the rate would always be 0%.
- Without `brand`, the mention rate isn't measured; without a valid domain, the citation rate isn't measured. Both are then `null`, **not 0%**.
- **A name or alias can belong to only one brand**, or an error is thrown: if two brands shared an alias, which one a mention counts for would depend on the order of the list.

### Values and intervals

- **Repeated answers count once in the interval.** Some platforms (Google AI Overviews, AI Mode, Baidu AI Search) return word-for-word the same answer to the same prompt for a while. Answers to the same prompt whose text is identical after trimming and collapsing whitespace count once in `distinct_sample_size`; an answer without text counts once. Intervals and `enough` use `distinct_sample_size`; `value` still counts every result. Only identical text is merged, never similar text.
- **One prompt:** the rate is `count / sample_size`, with a Wilson score interval over `distinct_sample_size`.
- **Several prompts:** each prompt gets its own rate and the rates are averaged, so **each prompt counts equally**. The interval comes from resampling prompts, not answers (repeated answers to one prompt are alike), 5,000 times, with Hesterberg's expanded percentile method.
- **Resampling alone can give false certainty**, so with fewer than 10 prompts, or fewer than 6 that differ from the most common result, the interval is widened to the Wilson interval that counts each prompt as one sample. Example: 20 prompts × 30 samples, all 0%, give an upper limit of 16%, not the 0.6% you'd get from 600 samples. If 5% of similar prompts always mentioned the brand, there would be a 36% chance that none of them were among your 20.

### How much data is enough

`enough` is `true` only if all of these are met. Otherwise rates and intervals are still shown, but they can't support a conclusion.

| Requirement | Threshold | Why |
|---|---|---|
| Distinct answers | 30 | With 30, the widest Wilson interval is about ±17 points. 8 copies of one answer count as 1 |
| Prompts, when there are several | 10 | With fewer, the interval misses cases not seen. 10 is the minimum from simulations |
| Failed and pending | at most 20% | Failures often aren't random |
| Unknown outcomes | at most 5% | Why a result is unknown often depends on what it is |
| Citation rate | at least one non-empty list with every source marked | Empty lists alone can't show that the platform marks cited sources |

In simulations (1,000 runs per case), rate intervals covered the true value 93.1%–100% of the time, for 10–100 prompts with 1–10 samples each.

## Brand rules (version 2)

**We check whether the brand is mentioned, not whether the mention is positive. "I don't recommend Acme" counts.** Only the body is checked, never citation titles or URLs.

| Content | Rule |
|---|---|
| Markdown links | Only the visible text counts |
| Source labels | Ignored: links whose visible text is their own domain and that point to an inner page, such as `[example.com](https://example.com/guide)` |
| Source lists | Ignored: lines that start with `[1]` or `[^1]` and end with a URL, plus footnote and reference definitions |
| Reference markers | Ignored: `[1]`, `[1, 2]`, `[^1]`, `【1】`, `<cite>`, superscript and circled numbers |
| Images, URLs, emails, fenced code | Ignored. Inline code counts; a bare domain such as `Monday.com` counts |
| HTML | Tags removed, text kept |

- Text is normalized: Unicode NFKC (full-width = half-width), lower case, quotes and dashes unified, invisible characters and `™ ® ©` removed, accents removed from Latin letters only (`Nestlé` = `Nestle`), and no space between Chinese/Japanese/Korean and Latin or digits (`小米 SU7` = `小米SU7`).
- **Letters and digits need a word boundary:** `AI` doesn't match `said`, `Qwen` doesn't match `Qwen3`, `GPT-5` doesn't match `GPT-5.1`, `.NET` doesn't match `example.net`.
- **Chinese, Hiragana, Thai, Lao, Khmer and Burmese don't need a boundary.** Use `exclude` for common words.
- **Katakana needs a boundary on both sides** (`ライン` doesn't match `オンライン`); **Hangul only on the left** (`삼성` matches `삼성은`).
- **Excluded phrases:** a match is ignored only if it lies entirely inside an excluded phrase. Other mentions still count.
- **Several brands** are ordered by where each is first mentioned; at the same place the longer match comes first (`Zoho CRM` before `Zoho`). Only the brands given are ranked; other brands are never guessed.
- **Domains** include their subdomains (`example.com` matches `blog.example.com`, not `notexample.com`). A leading `www.` or `*.` is removed from targets, except where that would leave a shared suffix such as `gov.uk`.

## Lower-level functions

```js
import { wilson, newcombe, rateInterval, differenceInterval, mentionsBrand, brandMentions, domainMatcher } from "ai-visibility-stats";

wilson(15 / 30, 30);                      // { low: 0.3315…, high: 0.6685… }
rateInterval([0.2, 0.4, 0, 1, 0.6]);      // interval of the average of per-prompt rates, with the safeguards above
differenceInterval(before, after);        // b − a for the same prompts measured twice: [{ rate, n }]
mentionsBrand("Try HubSpot", { brand: "hubspot" });  // true
brandMentions(text, citations, [{ brand: "HubSpot", domains: ["hubspot.com"] }, { brand: "Zoho" }]);
// [{ brand: "HubSpot", key: "hubspot", position: 1, cited: true }, …]
```

## How to read the results

- **To rank brands, look at the intervals.** With 15 of 30, the interval is about 33%–67%, so collect more than 30 samples when brands are 10–20 points apart.
- Use at least 10 prompts and spread samples over time: back-to-back samples of one prompt tend to resemble each other.
- Intervals cover sampling variation for prompts like the ones you used. Check brand aliases and the number of failed answers separately.

## Reproducing a result

Use the same answers (including failed and pending ones), the same target, and the same `method.version`. Prompts are sorted in JavaScript's default string order; the generator is mulberry32 from `method.seed`, restarted for every group and metric; values are rounded to 6 decimal places.

## License

MIT © Aurevant LLC. Questions: support@askcrawl.com
