// 95% intervals with several prompts: resample prompts, not answers.
//
// Repeated answers to the same prompt are alike, so they are not independent samples. Each prompt gets its own rate,
// the rates are averaged, and every prompt has the same weight.
import { newcombe, union, wilson, Z95 } from "./wilson.js";

export const SEED = 20261130;
export const RESAMPLES = 5_000;

/** With fewer prompts, there is no conclusion: resampling keeps drawing the same few, and cases never seen are missing from the interval. */
export const MIN_PROMPTS = 10;

/**
 * At least this many prompts must differ from the most common result before resampling is used on its own.
 * Two-sided sign test: 5 prompts all moving one way gives p = 2 × 0.5^5 = 0.0625; 6 gives 0.031.
 */
export const MIN_INFORMATIVE_PROMPTS = 6;

// Two differences can disagree in the last bit (0.3 − 0.2 and 0.4 − 0.3), so values are compared at 1e-9.
const SCALE = 1e9;

/** mulberry32: a public 32-bit generator using integer arithmetic only, so every runtime gives the same numbers. Not for security. */
export function random(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

// Upper tail of the standard normal distribution, x ≥ 0. Abramowitz & Stegun 26.2.17, error below 7.5e-8.
function upperTail(x) {
  const t = 1 / (1 + 0.2316419 * x);
  const density = Math.exp((-x * x) / 2) / Math.sqrt(2 * Math.PI);
  return density * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
}

/** The 97.5% quantile of Student's t. Abramowitz & Stegun 26.7.5; error below 0.001 from 9 degrees of freedom. */
export function t975(df) {
  const z = Z95;
  return (
    z +
    (z ** 3 + z) / (4 * df) +
    (5 * z ** 5 + 16 * z ** 3 + 3 * z) / (96 * df ** 2) +
    (3 * z ** 7 + 19 * z ** 5 + 17 * z ** 3 - 15 * z) / (384 * df ** 3)
  );
}

export function mean(values) {
  let sum = 0;
  for (const value of values) sum += value;
  return sum / values.length;
}

/**
 * Resampled interval of a mean, without the safeguards below. Pass values in a fixed order.
 * Hesterberg (2015) expanded percentile: each tail is Φ(−√(m/(m−1)) × t), t with m−1 degrees of freedom.
 */
export function bootstrapMean(values, seed = SEED) {
  return bootstrapMeans([values], seed)[0];
}

/**
 * Several lists with the same number of prompts, resampled together: each starts from the same seed and draws the same
 * prompt indexes, so the result equals computing them one by one.
 */
export function bootstrapMeans(list, seed = SEED) {
  const size = list[0]?.length ?? 0;
  if (size < 2 || list.some((values) => values.length !== size)) throw new RangeError("bootstrapMeans needs two or more prompts, the same number in every list");
  const sources = list.map((values) => Float64Array.from(values));
  const means = list.map(() => new Float64Array(RESAMPLES));
  const sums = new Float64Array(list.length);
  const next = random(seed);
  for (let round = 0; round < RESAMPLES; round++) {
    sums.fill(0);
    for (let i = 0; i < size; i++) {
      const index = Math.floor(next() * size);
      for (let k = 0; k < sources.length; k++) sums[k] += sources[k][index];
    }
    for (let k = 0; k < sources.length; k++) means[k][round] = sums[k] / size;
  }
  // Symmetric positions, so swapping a and b mirrors the interval exactly.
  const index = Math.floor(upperTail(Math.sqrt(size / (size - 1)) * t975(size - 1)) * RESAMPLES);
  return means.map((each) => {
    each.sort();
    return { low: each[index], high: each[RESAMPLES - 1 - index] };
  });
}

// Too few prompts, or nearly all the same: the data cannot show how much prompts differ.
// All 0% or all 100% is the extreme case, where resampling gives a zero-width interval.
function tooLittleVariation(values) {
  if (values.length < MIN_PROMPTS) return true;
  const times = new Map();
  let most = 0;
  for (const value of values) {
    const key = Math.round(value * SCALE);
    const seen = (times.get(key) ?? 0) + 1;
    times.set(key, seen);
    if (seen > most) most = seen;
  }
  return values.length - most < MIN_INFORMATIVE_PROMPTS;
}

/**
 * The interval of the average of per-prompt rates.
 * When the variation between prompts can't be seen, it is widened to include the Wilson interval that counts each
 * prompt as one sample. That is the most conservative choice: for values in [0, 1] with mean p, the variance is at
 * most p(1−p) (Bhatia–Davis). So 20 prompts × 30 samples, all 0%, give an upper limit of 16%, not 0.6%.
 */
export function rateInterval(rates, seed = SEED) {
  return rateIntervals([rates], seed)[0];
}

/** Several lists at once; the same result as calling rateInterval on each. Every list needs at least one prompt. */
export function rateIntervals(list, seed = SEED) {
  const resampled = new Map();
  const bySize = new Map();
  list.forEach((rates, index) => {
    const indexes = bySize.get(rates.length);
    if (indexes) indexes.push(index);
    else bySize.set(rates.length, [index]);
  });
  for (const [size, indexes] of bySize) {
    if (size < 2) continue;
    bootstrapMeans(indexes.map((index) => list[index]), seed).forEach((interval, k) => resampled.set(indexes[k], interval));
  }
  return list.map((rates, index) => {
    if (rates.length === 0) throw new RangeError("rateIntervals needs at least one prompt in every list");
    const conservative = wilson(mean(rates), rates.length);
    if (rates.length < 2) return conservative;
    return tooLittleVariation(rates) ? union(resampled.get(index), conservative) : resampled.get(index);
  });
}

/**
 * The interval of b − a for the same prompts measured twice. a[i] and b[i] are the same prompt ({ rate, n }); a drawn
 * prompt brings both its before and after results.
 */
export function differenceInterval(a, b, seed = SEED) {
  const size = a.length;
  if (size < 2 || b.length !== size) throw new RangeError("differenceInterval needs the same two or more prompts on both sides");
  const before = a.map((each) => each.rate);
  const after = b.map((each) => each.rate);
  const changes = after.map((rate, i) => rate - before[i]);
  let result = bootstrapMean(changes, seed);

  if (tooLittleVariation(changes)) {
    // The changes barely differ between prompts: count each prompt as one sample, as above.
    result = union(result, newcombe(mean(before), size, mean(after), size));
  } else if (tooLittleVariation(before) || tooLittleVariation(after)) {
    // The changes vary, but one side is almost all 0% or 100%, and its own sampling error is missing from the changes.
    // Count answers instead: prompts × the smallest sample count of any prompt.
    const samples = (side) => size * side.reduce((least, each) => Math.min(least, each.n), Infinity);
    result = union(result, newcombe(mean(before), samples(a), mean(after), samples(b)));
  }

  // With too few changed prompts, the sign test can't rule out "no change", so the interval must contain 0.
  const changed = changes.filter((change) => Math.round(change * SCALE) !== 0).length;
  return changed < MIN_INFORMATIVE_PROMPTS ? union(result, { low: 0, high: 0 }) : result;
}
