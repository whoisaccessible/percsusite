/**
 * Analytics over the collected history.
 *
 * The intraday question ("is 8-Bit cheaper during the day than at night?") is
 * treated as a hypothesis to be tested, not as a given. `testIntradayPattern`
 * detrends each day, compares hour-of-day means and runs a circular-shift
 * permutation test: the hour labels of each day are rotated by a random
 * offset, which destroys the hour-of-day alignment while preserving the
 * autocorrelation of a price series. A plain shuffle would ignore that
 * autocorrelation and report significance far too eagerly.
 *
 * Until there is enough data the answer is "not enough data", never a guess.
 */

const HOUR_MS = 3600_000;
const DAY_MS = 24 * HOUR_MS;

export const RANGES = {
  "1h": HOUR_MS,
  "6h": 6 * HOUR_MS,
  "24h": DAY_MS,
  "7d": 7 * DAY_MS,
  "30d": 30 * DAY_MS,
  all: Number.MAX_SAFE_INTEGER,
};

/** @param {string} range */
export function rangeToMs(range) {
  return RANGES[range] ?? RANGES["24h"];
}

/** @param {number[]} values */
export function mean(values) {
  if (!values.length) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** @param {number[]} values */
export function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** @param {number[]} values @param {number} q 0..1 */
export function quantile(values, q) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const position = (sorted.length - 1) * q;
  const low = Math.floor(position);
  const high = Math.ceil(position);
  if (low === high) return sorted[low];
  return sorted[low] + (sorted[high] - sorted[low]) * (position - low);
}

/** Local-time day key, so "day" means the user's day, not UTC's. */
function dayKey(ts, offsetMinutes) {
  const shifted = new Date(ts + offsetMinutes * 60_000);
  return `${shifted.getUTCFullYear()}-${shifted.getUTCMonth()}-${shifted.getUTCDate()}`;
}

function hourOf(ts, offsetMinutes) {
  return new Date(ts + offsetMinutes * 60_000).getUTCHours();
}

/**
 * Per-hour view of the data, detrended by the median of each day so a general
 * price trend over the period cannot masquerade as a time-of-day effect.
 * @param {Array<{ts:number, price:number|null}>} snapshots
 * @param {{offsetMinutes?: number}} [options]
 */
export function hourlyProfile(snapshots, options = {}) {
  const offsetMinutes = options.offsetMinutes ?? -new Date().getTimezoneOffset();
  const points = snapshots.filter((snapshot) => typeof snapshot.price === "number");
  const byDay = new Map();
  for (const point of points) {
    const key = dayKey(point.ts, offsetMinutes);
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key).push(point);
  }

  const residuals = [];
  for (const dayPoints of byDay.values()) {
    const dayMedian = median(dayPoints.map((point) => point.price));
    if (!dayMedian) continue;
    for (const point of dayPoints) {
      residuals.push({
        ts: point.ts,
        hour: hourOf(point.ts, offsetMinutes),
        price: point.price,
        residual: ((point.price - dayMedian) / dayMedian) * 100,
      });
    }
  }

  const hours = Array.from({ length: 24 }, (_unused, hour) => {
    const bucket = residuals.filter((entry) => entry.hour === hour);
    return {
      hour,
      samples: bucket.length,
      averagePrice: bucket.length ? Math.round(mean(bucket.map((entry) => entry.price))) : null,
      medianPrice: bucket.length ? Math.round(median(bucket.map((entry) => entry.price))) : null,
      deviationPercent: bucket.length ? Number(mean(bucket.map((entry) => entry.residual)).toFixed(3)) : null,
    };
  });

  return { hours, residuals, days: byDay.size, offsetMinutes };
}

/**
 * Circular-shift permutation test for an hour-of-day effect.
 * @param {Array<{ts:number, price:number|null}>} snapshots
 * @param {{offsetMinutes?:number, permutations?:number, seed?:number,
 *          minDays?:number, minSamples?:number}} [options]
 */
export function testIntradayPattern(snapshots, options = {}) {
  const permutations = options.permutations ?? 2000;
  const minDays = options.minDays ?? 4;
  const minSamples = options.minSamples ?? 120;
  const profile = hourlyProfile(snapshots, options);
  const covered = profile.hours.filter((hour) => hour.samples > 0).length;
  const samples = profile.residuals.length;

  const base = {
    days: profile.days,
    samples,
    hoursCovered: covered,
    hours: profile.hours,
  };

  if (profile.days < minDays || samples < minSamples || covered < 18) {
    return {
      ...base,
      verdict: "insufficient_data",
      pValue: null,
      effectPercent: null,
      summary:
        `Not enough data yet to say anything about time of day: ${samples} samples over ` +
        `${profile.days} day(s), ${covered}/24 hours covered. ` +
        `Need at least ${minSamples} samples across ${minDays} days.`,
    };
  }

  // Observed statistic: spread between the cheapest and dearest hour mean.
  const hourMeans = (entries) => {
    const sums = new Array(24).fill(0);
    const counts = new Array(24).fill(0);
    for (const entry of entries) {
      sums[entry.hour] += entry.residual;
      counts[entry.hour] += 1;
    }
    return sums.map((sum, hour) => (counts[hour] ? sum / counts[hour] : null));
  };
  const spread = (means) => {
    const present = means.filter((value) => value !== null);
    return Math.max(...present) - Math.min(...present);
  };

  const observedMeans = hourMeans(profile.residuals);
  const observed = spread(observedMeans);

  // Rotate each day's hour labels by a random offset: keeps the shape of the
  // series (and its autocorrelation), removes the hour-of-day alignment.
  const byDay = new Map();
  for (const entry of profile.residuals) {
    const key = dayKey(entry.ts, profile.offsetMinutes);
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key).push(entry);
  }
  let seed = (options.seed ?? 42) >>> 0;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  let atLeastAsExtreme = 0;
  for (let round = 0; round < permutations; round += 1) {
    const shifted = [];
    for (const dayEntries of byDay.values()) {
      const offset = Math.floor(random() * 24);
      for (const entry of dayEntries) {
        shifted.push({ hour: (entry.hour + offset) % 24, residual: entry.residual });
      }
    }
    if (spread(hourMeans(shifted)) >= observed) atLeastAsExtreme += 1;
  }
  const pValue = (atLeastAsExtreme + 1) / (permutations + 1);

  const ranked = profile.hours
    .filter((hour) => hour.deviationPercent !== null)
    .sort((a, b) => a.deviationPercent - b.deviationPercent);
  const cheapest = ranked.slice(0, 3).map((hour) => hour.hour);
  const dearest = ranked
    .slice(-3)
    .map((hour) => hour.hour)
    .reverse();
  const significant = pValue < 0.05;

  return {
    ...base,
    pValue: Number(pValue.toFixed(4)),
    effectPercent: Number(observed.toFixed(2)),
    cheapestHours: cheapest,
    dearestHours: dearest,
    verdict: significant ? "pattern_detected" : "no_pattern",
    summary: significant
      ? `Time of day looks real: cheapest around ${cheapest
          .map((hour) => `${String(hour).padStart(2, "0")}:00`)
          .join(", ")}, dearest around ${dearest
          .map((hour) => `${String(hour).padStart(2, "0")}:00`)
          .join(", ")}. Spread between the best and worst hour is ${observed.toFixed(
          2,
        )}% of the daily median (p = ${pValue.toFixed(4)}, ${samples} samples over ${profile.days} days).`
      : `No significant time-of-day effect in the data so far: the ${observed.toFixed(
          2,
        )}% spread between hours is within what random daily movement produces ` +
        `(p = ${pValue.toFixed(4)}, ${samples} samples over ${profile.days} days).`,
  };
}

/**
 * How often the price has been in each band - the "buy zone confidence" view.
 * Not advice: just where the price has actually spent its time.
 * @param {Array<{price:number|null}>} snapshots
 * @param {{bucketSize?:number, buckets?:number}} [options]
 */
export function priceDistribution(snapshots, options = {}) {
  const prices = snapshots.map((snapshot) => snapshot.price).filter((price) => typeof price === "number");
  if (!prices.length) return { buckets: [], total: 0, bucketSize: 0 };
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const targetBuckets = options.buckets ?? 8;
  const rawSize = Math.max(1, (high - low) / targetBuckets);
  const magnitude = 10 ** Math.floor(Math.log10(rawSize));
  const bucketSize = options.bucketSize ?? Math.max(magnitude, Math.ceil(rawSize / magnitude) * magnitude);
  const start = Math.floor(low / bucketSize) * bucketSize;
  const buckets = [];
  for (let edge = start; edge <= high; edge += bucketSize) {
    const count = prices.filter((price) => price >= edge && price < edge + bucketSize).length;
    buckets.push({
      from: edge,
      to: edge + bucketSize - 1,
      count,
      share: count / prices.length,
    });
  }
  return { buckets, total: prices.length, bucketSize, low, high };
}

/**
 * Market velocity: how quickly cheap listings disappear.
 * @param {Array<{price:number, lifetimeMs:number|null, vanishedAt:number|null}>} vanished
 * @param {{referencePrice?:number|null}} [options]
 */
export function marketVelocity(vanished, options = {}) {
  const closed = vanished.filter((entry) => entry.lifetimeMs !== null && entry.lifetimeMs >= 0);
  if (!closed.length) {
    return { observed: 0, medianLifetimeMs: null, fastestMs: null, perHour: 0, cheapMedianMs: null };
  }
  const lifetimes = closed.map((entry) => entry.lifetimeMs);
  const span =
    Math.max(...closed.map((entry) => entry.vanishedAt)) -
    Math.min(...closed.map((entry) => entry.vanishedAt));
  const reference = options.referencePrice ?? median(closed.map((entry) => entry.price));
  const cheap = closed.filter((entry) => entry.price <= reference).map((entry) => entry.lifetimeMs);
  return {
    observed: closed.length,
    medianLifetimeMs: Math.round(median(lifetimes)),
    fastestMs: Math.min(...lifetimes),
    perHour: span > 0 ? Number((closed.length / (span / HOUR_MS)).toFixed(2)) : closed.length,
    cheapMedianMs: cheap.length ? Math.round(median(cheap)) : null,
    cheapReference: reference,
  };
}

/**
 * Sales-based velocity, from the sales Rolimons' activity feed gave us. This
 * works without a Roblox cookie, unlike the listing-based velocity above.
 * @param {Array<{ts:number, price:number}>} sales
 * @param {{now?:number, windowMs?:number, zone?:number|null}} [options]
 */
export function saleVelocity(sales, options = {}) {
  const now = options.now ?? Date.now();
  const windowMs = options.windowMs ?? DAY_MS;
  const within = sales.filter((sale) => sale.ts >= now - windowMs);
  if (!within.length) {
    return { count: 0, perHour: 0, medianPrice: null, low: null, high: null, inZone: 0, windowMs };
  }
  const prices = within.map((sale) => sale.price);
  return {
    count: within.length,
    perHour: Number((within.length / (windowMs / HOUR_MS)).toFixed(2)),
    medianPrice: Math.round(median(prices)),
    low: Math.min(...prices),
    high: Math.max(...prices),
    inZone: options.zone ? within.filter((sale) => sale.price <= options.zone).length : 0,
    windowMs,
  };
}

/**
 * Where the current price sits relative to the Rolimons community value.
 * Returns null when there is no value, or when the item is projected and the
 * caller asked to ignore those - a projected item's value is the unreliable
 * part, so reporting a gap against it would be misleading.
 * @param {number|null} price @param {any} meta
 */
export function valueGap(price, meta, { ignoreProjected = false } = {}) {
  if (!meta?.value || price === null || price === undefined) return null;
  if (ignoreProjected && meta.projected) return null;
  return {
    value: meta.value,
    percent: Number((((price - meta.value) / meta.value) * 100).toFixed(2)),
    projected: Boolean(meta.projected),
  };
}

/** Change over a window, for the dashboard's 1h / 24h / 7d deltas. */
export function changeOver(snapshots, windowMs, now = Date.now()) {
  const within = snapshots.filter(
    (snapshot) => typeof snapshot.price === "number" && snapshot.ts >= now - windowMs,
  );
  if (within.length < 2) return null;
  const first = within[0].price;
  const last = within[within.length - 1].price;
  return { from: first, to: last, percent: Number((((last - first) / first) * 100).toFixed(2)) };
}

/**
 * Everything the dashboard shows for one item.
 * @param {import("./db.js").Store} store
 * @param {any} item
 * @param {{range?:string, hourlyRange?:string, offsetMinutes?:number, now?:number}} [options]
 */
export function buildItemAnalytics(store, item, options = {}) {
  const now = options.now ?? Date.now();
  const range = options.range ?? "7d";
  const windowMs = rangeToMs(range);
  const since = windowMs === Number.MAX_SAFE_INTEGER ? 0 : now - windowMs;
  const history = store.history(item.id, since);
  const stats = store.getStats(item.id);
  const latest = store.latestSnapshot(item.id);
  const day = store.window(item.id, now - DAY_MS, now);

  // The hour-of-day question needs days of data, so it always looks at a wide
  // window regardless of which range the chart is showing.
  const hourlyWindowMs = rangeToMs(options.hourlyRange ?? "30d");
  const hourlySince = hourlyWindowMs === Number.MAX_SAFE_INTEGER ? 0 : now - hourlyWindowMs;
  const hourlyHistory = hourlySince < since ? store.history(item.id, hourlySince) : history;

  const meta = store.getItemMeta(item.id);
  const sales = store.salesSince(item.id, now - 7 * DAY_MS, 200);
  const zone = item.buyZone ?? item.target ?? null;

  return {
    item,
    latest,
    stats,
    meta,
    window24h: day,
    valueGap: valueGap(latest?.price ?? null, meta),
    sales: sales.slice(0, 25),
    saleVelocity: {
      "24h": saleVelocity(sales, { now, windowMs: DAY_MS, zone }),
      "7d": saleVelocity(sales, { now, windowMs: 7 * DAY_MS, zone }),
    },
    salesWindow24h: store.salesWindow(item.id, now - DAY_MS, now),
    changes: {
      "1h": changeOver(history, HOUR_MS, now),
      "24h": changeOver(history, DAY_MS, now),
      "7d": changeOver(history, 7 * DAY_MS, now),
    },
    hourly: testIntradayPattern(hourlyHistory, { offsetMinutes: options.offsetMinutes }),
    distribution: priceDistribution(history),
    velocity: marketVelocity(store.vanishedListings(item.id, now - 7 * DAY_MS), {
      referencePrice: latest?.price ?? null,
    }),
    listings: store.latestListings(item.id, 10),
    range,
    samples: history.length,
    hourlySamples: hourlyHistory.length,
  };
}
