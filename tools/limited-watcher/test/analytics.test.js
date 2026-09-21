import { test } from "node:test";
import assert from "node:assert/strict";
import {
  hourlyProfile,
  testIntradayPattern,
  priceDistribution,
  marketVelocity,
  changeOver,
  median,
  quantile,
  saleVelocity,
  valueGap,
} from "../src/analytics.js";
import { generateSeries } from "../src/sources/simulator.js";

test("summary statistics", () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 2, 3]), 2.5);
  assert.equal(quantile([1, 2, 3, 4], 0.5), 2.5);
  assert.equal(median([]), null);
});

test("hourly profile detrends each day before comparing hours", () => {
  // Two days at very different price levels but the same shape: the detrended
  // hourly deviations must match, otherwise a trend would look like a pattern.
  const snapshots = [];
  for (const [day, base] of [
    [0, 7000],
    [1, 9000],
  ]) {
    for (let hour = 0; hour < 24; hour += 1) {
      const ts = Date.UTC(2026, 0, 1 + day, hour, 0, 0);
      snapshots.push({ ts, price: base + (hour < 12 ? -base * 0.01 : base * 0.01) });
    }
  }
  const profile = hourlyProfile(snapshots, { offsetMinutes: 0 });
  assert.equal(profile.days, 2);
  assert.ok(profile.hours[3].deviationPercent < 0);
  assert.ok(profile.hours[15].deviationPercent > 0);
  assert.equal(
    Math.round(profile.hours[3].deviationPercent * 100),
    Math.round(profile.hours[4].deviationPercent * 100),
  );
});

test("the intraday test says 'not enough data' instead of guessing", () => {
  const short = generateSeries({ days: 1, intervalMinutes: 60, seed: 3 });
  const result = testIntradayPattern(short, { offsetMinutes: 0, permutations: 200 });
  assert.equal(result.verdict, "insufficient_data");
  assert.equal(result.pValue, null);
  assert.match(result.summary, /Not enough data/);
});

test("no intraday pattern is reported when the data has none", () => {
  const flat = generateSeries({ days: 12, intervalMinutes: 10, intradayAmplitude: 0, seed: 11 });
  const result = testIntradayPattern(flat, { offsetMinutes: 0, permutations: 400 });
  assert.equal(result.verdict, "no_pattern");
  assert.ok(result.pValue > 0.05);
  assert.match(result.summary, /No significant time-of-day effect/);
});

test("a real intraday pattern is detected, with the cheap hours named", () => {
  const cyclic = generateSeries({ days: 12, intervalMinutes: 10, intradayAmplitude: 0.02, seed: 11 });
  const result = testIntradayPattern(cyclic, { offsetMinutes: 0, permutations: 400 });
  assert.equal(result.verdict, "pattern_detected");
  assert.ok(result.pValue < 0.05);
  // The generator makes midday cheapest and midnight dearest.
  assert.ok(
    result.cheapestHours.some((hour) => hour >= 10 && hour <= 14),
    result.summary,
  );
  assert.ok(
    result.dearestHours.some((hour) => hour >= 22 || hour <= 2),
    result.summary,
  );
});

test("price distribution buckets cover every sample", () => {
  const distribution = priceDistribution([6600, 6900, 7100, 7200, 7800, 8100].map((price) => ({ price })));
  const counted = distribution.buckets.reduce((sum, bucket) => sum + bucket.count, 0);
  assert.equal(counted, 6);
  assert.ok(Math.abs(distribution.buckets.reduce((sum, bucket) => sum + bucket.share, 0) - 1) < 1e-9);
});

test("market velocity summarises how long listings survive", () => {
  const vanished = [
    { price: 7000, lifetimeMs: 42_000, vanishedAt: 1_000_000 },
    { price: 7100, lifetimeMs: 600_000, vanishedAt: 1_600_000 },
    { price: 7200, lifetimeMs: 1_200_000, vanishedAt: 2_200_000 },
  ];
  const velocity = marketVelocity(vanished, { referencePrice: 7100 });
  assert.equal(velocity.observed, 3);
  assert.equal(velocity.medianLifetimeMs, 600_000);
  assert.equal(velocity.fastestMs, 42_000);
  assert.equal(velocity.cheapMedianMs, 321_000);
  assert.deepEqual(marketVelocity([]), {
    observed: 0,
    medianLifetimeMs: null,
    fastestMs: null,
    perHour: 0,
    cheapMedianMs: null,
  });
});

test("change over a window needs at least two points", () => {
  const now = 10_000_000;
  const snapshots = [
    { ts: now - 3600_000, price: 8000 },
    { ts: now - 60_000, price: 7600 },
  ];
  assert.equal(changeOver(snapshots, 2 * 3600_000, now).percent, -5);
  assert.equal(changeOver([{ ts: now, price: 100 }], 3600_000, now), null);
});

test("sale velocity summarises the sales seen in a window", () => {
  const now = 10_000_000_000;
  const sales = [
    { ts: now - 1000, price: 6900 },
    { ts: now - 3600_000, price: 7100 },
    { ts: now - 12 * 3600_000, price: 7300 },
    { ts: now - 5 * 24 * 3600_000, price: 8000 },
  ];
  const day = saleVelocity(sales, { now, zone: 7000 });
  assert.equal(day.count, 3, "the five-day-old sale is outside the 24h window");
  assert.equal(day.medianPrice, 7100);
  assert.equal(day.low, 6900);
  assert.equal(day.inZone, 1, "one sale happened at or below the buy zone");

  const week = saleVelocity(sales, { now, windowMs: 7 * 24 * 3600_000, zone: 7000 });
  assert.equal(week.count, 4);
  assert.equal(saleVelocity([], { now }).count, 0);
});

test("the value gap is relative to the community value, and skips projected items", () => {
  assert.deepEqual(valueGap(7000, { value: 8000, projected: false }), {
    value: 8000,
    percent: -12.5,
    projected: false,
  });
  assert.equal(valueGap(7000, { value: null }), null);
  assert.equal(valueGap(null, { value: 8000 }), null);
  assert.equal(valueGap(7000, { value: 8000, projected: true }, { ignoreProjected: true }), null);
  assert.equal(valueGap(7000, { value: 8000, projected: true }).projected, true, "otherwise it is flagged");
});
