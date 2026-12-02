// ai-visibility-stats: brand mention rates, citation rates and competitor share in AI answers, with 95% intervals.
// No dependencies, no network. https://github.com/askcrawlhq/ai-visibility-stats
export { visibility, METHOD_VERSION, MIN_SAMPLES, MAX_MISSING_SHARE, MAX_UNKNOWN_SHARE } from "./src/visibility.js";
export { wilson, newcombe, union, Z95 } from "./src/wilson.js";
export { rateInterval, rateIntervals, bootstrapMean, bootstrapMeans, differenceInterval, mean, random, t975, SEED, RESAMPLES, MIN_PROMPTS, MIN_INFORMATIVE_PROMPTS } from "./src/bootstrap.js";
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
  readableText,
} from "./src/brand.js";
