// Types for ai-visibility-stats.

export interface Interval {
  low: number;
  high: number;
}

// --- Input ---------------------------------------------------------------------------

export type Status = "answered" | "no_answer" | "refused" | "failed" | "pending";

export interface Source {
  url?: string | null;
  domain?: string | null;
}
export interface CitedSource extends Source {
  /** true: used in the answer; false: only found while searching; null or missing: can't tell. */
  cited?: boolean | null;
}

export interface Location {
  country?: string | null;
  region?: string | null;
}

/** One AI answer. Only prompt and engine are required. AskCrawl answers can be passed as they come from the API. */
export interface AnswerInput {
  /** Optional. When given, the same id twice throws: an answer counted twice would narrow the interval. */
  id?: string | number | null;
  prompt: string;
  /** The AI platform, e.g. "chatgpt" or "perplexity.web". Rows are per engine (and per condition below). */
  engine: string;
  /** Default "answered". failed and pending are counted separately and never enter a rate. */
  status?: Status;
  /** Whether the platform searched the web. null or missing: unknown, and then the answer is not in the citation rate. */
  search_triggered?: boolean | null;
  /** The answer body. text is used first, markdown when text is null. Neither: the mention can't be judged. */
  text?: string | null;
  markdown?: string | null;
  /** null or missing: no list available. []: available, and nothing was cited. */
  citations?: readonly CitedSource[] | null;
  /** Optional collection details. Answers are grouped by them; a missing value is its own "unknown" value. */
  channel_id?: string | null;
  tier?: "basic" | "full";
  channel?: { id?: string | null; tier?: "basic" | "full" } | null;
  conditions?: {
    surface?: string | null;
    interface?: string | null;
    login?: string | null;
    thinking?: boolean | null;
    requested?: Location | null;
    actual?: Location | null;
  } | null;
}

export interface BrandTarget {
  brand?: string | null;
  /** Other ways the brand is written. */
  aliases?: readonly string[] | null;
  /** Phrases that contain the name but aren't the brand, such as "Apple Pie" for Apple. */
  exclude?: readonly string[] | null;
}
export interface Target extends BrandTarget {
  /** Domains that count as the brand's, subdomains included. */
  domains?: readonly string[] | null;
}

// --- Output --------------------------------------------------------------------------

export interface Rate {
  count: number;
  sample_size: number;
  /** Distinct answers in sample_size: the same text for the same prompt (after trimming and collapsing whitespace) counts once; an answer without text counts once. The interval and enough use it; value counts every result. */
  distinct_sample_size: number;
  /** Prompts with data. With several prompts, value is the average of per-prompt rates. */
  prompt_count: number;
  /** null: no data, or not measured. Never the same as 0%. */
  value: number | null;
  low: number | null;
  high: number | null;
  method: "wilson_95" | "cluster_bootstrap_95" | null;
  /** true only when every threshold is met (MIN_SAMPLES distinct answers, MIN_PROMPTS, MAX_MISSING_SHARE, MAX_UNKNOWN_SHARE). */
  enough: boolean;
}
export interface StatusCounts {
  answered: number;
  no_answer: number;
  refused: number;
  failed: number;
  pending: number;
}
export interface BrandShare {
  brand: string;
  key: string;
  mention_rate: Rate;
  /** Share of answers mentioning at least one given brand where this brand comes first. */
  first_share: Rate;
}
export interface VisibilityRow {
  engine: string;
  channel_id: string | null;
  tier: "basic" | "full";
  conditions: {
    surface: string | null;
    interface: string | null;
    login: string | null;
    thinking: boolean | null;
    country: string | null;
    region: string | null;
    /** Only set when the actual location is unknown; used for grouping, says nothing about the actual location. */
    requested_country: string | null;
    requested_region: string | null;
  };
  prompt_count: number;
  status_counts: StatusCounts;
  /** Distinct answers among the answered results: the same text for the same prompt counts once. */
  distinct_answers: number;
  /** A sentence when some answers were returned more than once; null when every answer is distinct. */
  duplicate_note: string | null;
  answer_rate: Rate;
  mention_rate: Rate;
  citation_rate: Rate;
  search_unknown: number;
  cited_unknown: number;
  /** null without competitors. */
  brands: BrandShare[] | null;
}
export interface Method {
  version: string;
  denominators: Record<"answer_rate" | "mention_rate" | "citation_rate" | "first_share", string>;
  brand_rules: string;
  seed: number;
}
export interface VisibilityReport {
  method: Method;
  rows: VisibilityRow[];
}

export declare function visibility(answers: readonly AnswerInput[], target?: Target, options?: { competitors?: readonly BrandTarget[] }): VisibilityReport;

export declare const METHOD_VERSION: string;
export declare const MIN_SAMPLES: number;
export declare const MAX_MISSING_SHARE: number;
export declare const MAX_UNKNOWN_SHARE: number;

// --- Intervals -----------------------------------------------------------------------

export declare const Z95: number;
export declare const SEED: number;
export declare const RESAMPLES: number;
export declare const MIN_PROMPTS: number;
export declare const MIN_INFORMATIVE_PROMPTS: number;
/** Wilson score interval for a rate from 0 to 1 over n samples. */
export declare function wilson(rate: number, n: number): Interval;
/** Newcombe method 10: interval for b − a of two independent rates. */
export declare function newcombe(a: number, nA: number, b: number, nB: number): Interval;
export declare function union(a: Interval, b: Interval): Interval;
/** Interval of the average of per-prompt rates, resampling prompts, with the safeguards described in the README. */
export declare function rateInterval(rates: readonly number[], seed?: number): Interval;
export declare function rateIntervals(list: readonly (readonly number[])[], seed?: number): Interval[];
/** Resampled interval of a mean, without safeguards. */
export declare function bootstrapMean(values: readonly number[], seed?: number): Interval;
export declare function bootstrapMeans(list: readonly (readonly number[])[], seed?: number): Interval[];
/** Interval of b − a for the same prompts measured twice, a[i] and b[i] being the same prompt. */
export declare function differenceInterval(a: readonly { rate: number; n: number }[], b: readonly { rate: number; n: number }[], seed?: number): Interval;
export declare function mean(values: readonly number[]): number;
/** mulberry32. Not for security. */
export declare function random(seed: number): () => number;
export declare function t975(df: number): number;

// --- Brands and domains ----------------------------------------------------------------

export declare const BRAND_RULES_VERSION: string;
export declare const BRAND_RULES: string;
export interface Found {
  index: number;
  start: number;
  end: number;
}
export interface BrandMention {
  brand: string;
  key: string;
  /** Order of first mention among the brands given, from 1. Not the rank among every brand in the answer. */
  position: number;
  /** Whether a source used in the answer is on the brand's domains; null without domains or when unclear. */
  cited: boolean | null;
}
export declare function readableText(source: string): string;
export declare function normalizeText(source: string): string;
export declare function bodyText(body: string): string;
export declare function brandKey(name: string): string;
export declare function brandMatcher(target: BrandTarget): ((body: string) => boolean) | null;
export declare function mentionsBrand(body: string, target: BrandTarget): boolean | null;
export declare function nameClash(brands: readonly BrandTarget[]): { first: { brand: number; alias: number | null; name: string }; second: { brand: number; alias: number | null; name: string } } | null;
export declare function brandsFinder(targets: readonly BrandTarget[]): (text: string) => Found[];
export declare function hostname(source: string): string | null;
export declare function normalizeDomain(source: string): string | null;
export declare function domainMatcher(domains: readonly string[] | null | undefined): ((source: Source) => boolean) | null;
export declare function brandReader(brands: readonly Target[]): (body: string | null, citations: readonly CitedSource[] | null) => BrandMention[] | null;
export declare function brandMentions(body: string | null, citations: readonly CitedSource[] | null, brands: readonly Target[]): BrandMention[] | null;
