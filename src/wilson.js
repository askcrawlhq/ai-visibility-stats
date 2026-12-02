// 95% intervals for one proportion, and for the difference of two independent proportions.

/** The 97.5% quantile of the standard normal distribution. */
export const Z95 = 1.959963984540054;

/** The smallest interval that contains both. */
export function union(a, b) {
  return { low: Math.min(a.low, b.low), high: Math.max(a.high, b.high) };
}

/**
 * Wilson (1927) score interval, without continuity correction.
 * Not p ± 1.96·√(p(1−p)/n): that has zero width at 0% and 100%, and is too narrow for small samples.
 * Takes a rate rather than a count, because an average of per-prompt rates need not be a whole number of hits.
 */
export function wilson(rate, n) {
  if (!(n > 0) || !(rate >= 0 && rate <= 1)) throw new RangeError("wilson needs a rate from 0 to 1 and n above 0");
  const z2 = Z95 * Z95;
  const center = (rate + z2 / (2 * n)) / (1 + z2 / n);
  const half = (Z95 / (1 + z2 / n)) * Math.sqrt((rate * (1 - rate)) / n + z2 / (4 * n * n));
  // The ends are exact, so floating point never gives -1e-17 or 0.9999….
  return { low: rate === 0 ? 0 : center - half, high: rate === 1 ? 1 : center + half };
}

/** Newcombe (1998) method 10: the interval for b − a from two Wilson intervals, assuming independent groups. */
export function newcombe(a, nA, b, nB) {
  const left = wilson(a, nA);
  const right = wilson(b, nB);
  const difference = b - a;
  return {
    low: difference - Math.hypot(b - right.low, left.high - a),
    high: difference + Math.hypot(right.high - b, a - left.low),
  };
}
