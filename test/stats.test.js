// Intervals against published values and hand calculations. Run with `npm test`.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bootstrapMean, differenceInterval, newcombe, random, rateInterval, t975, wilson } from "../index.js";

const near = (actual, low, high, tolerance = 5e-5) => {
  assert.ok(Math.abs(actual.low - low) <= tolerance, `low ${actual.low}, expected ${low}`);
  assert.ok(Math.abs(actual.high - high) <= tolerance, `high ${actual.high}, expected ${high}`);
};
const times = (count, make) => Array.from({ length: count }, (_, i) => make(i));

test("Wilson matches Newcombe (1998), table I, method 3", () => {
  near(wilson(81 / 263, 263), 0.2553, 0.3662);
  near(wilson(15 / 148, 148), 0.0624, 0.1605);
  near(wilson(0, 20), 0, 0.1611);
  near(wilson(1 / 29, 29), 0.0061, 0.1718);
});

test("15 of 30 is about 33%–67%, and 0% or 100% still has width", () => {
  near(wilson(0.5, 30), 0.3315, 0.6685);
  near(wilson(0, 30), 0, 0.1135);
  near(wilson(1, 30), 0.8865, 1);
  assert.equal(wilson(0, 30).low, 0);
  assert.equal(wilson(1, 30).high, 1);
});

test("Wilson refuses invalid input", () => {
  for (const [rate, n] of [[0.5, 0], [1.1, 10], [-0.1, 10], [NaN, 10]]) assert.throws(() => wilson(rate, n), RangeError);
});

test("Newcombe matches Newcombe (1998), table II, method 10", () => {
  near(newcombe(48 / 80, 80, 56 / 70, 70), 0.0524, 0.3339);
  near(newcombe(3 / 10, 10, 9 / 10, 10), 0.1705, 0.809);
  near(newcombe(0, 29, 5 / 56, 56), -0.0381, 0.1926);
  near(newcombe(0, 10, 1, 10), 0.6075, 1);
});

test("t quantiles match the standard table", () => {
  for (const [df, expected] of [[9, 2.262], [19, 2.093], [49, 2.01], [99, 1.984]]) assert.ok(Math.abs(t975(df) - expected) < 0.001, `${df}: ${t975(df)}`);
});

test("mulberry32 gives its fixed output", () => {
  const next = random(0);
  assert.deepEqual([next(), next(), next()].map((value) => value * 4_294_967_296), [1144304738, 1416247, 958946056]);
});

test("the same input and seed always give the same interval", () => {
  const values = times(25, (i) => (i % 7) / 7);
  assert.deepEqual(bootstrapMean(values), bootstrapMean(values));
  assert.deepEqual(rateInterval(values), rateInterval(values));
});

test("20 prompts × 30 samples, all 0%: the upper limit is about 16%, not 0.6%", () => {
  const interval = rateInterval(times(20, () => 0));
  assert.equal(interval.low, 0);
  near(interval, 0, wilson(0, 20).high);
  assert.ok(interval.high > 0.15);
});

test("one prompt gets a Wilson interval; fewer than 10 prompts are widened to the conservative one", () => {
  near(rateInterval([0.4]), wilson(0.4, 1).low, wilson(0.4, 1).high, 0);
  const few = [0.1, 0.2, 0.3, 0.4, 0.5];
  const interval = rateInterval(few);
  const conservative = wilson(0.3, 5);
  assert.ok(interval.low <= conservative.low && interval.high >= conservative.high);
});

test("a difference with fewer than 6 changed prompts always contains 0", () => {
  const before = times(20, () => ({ rate: 0.2, n: 30 }));
  const after = times(20, (i) => ({ rate: i < 5 ? 0.9 : 0.2, n: 30 }));
  const interval = differenceInterval(before, after);
  assert.ok(interval.low <= 0 && interval.high >= 0);
});

test("a clear change across many prompts excludes 0", () => {
  const before = times(30, (i) => ({ rate: 0.1 + (i % 5) * 0.05, n: 30 }));
  const after = before.map((each, i) => ({ rate: each.rate + 0.3 + (i % 3) * 0.02, n: 30 }));
  assert.ok(differenceInterval(before, after).low > 0);
});
