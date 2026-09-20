/**
 * Offline price source.
 *
 * Used for development, for the test suite, and for `watcher demo`, which
 * seeds the database so the dashboard and the analytics have something to show
 * without touching the live API.
 *
 * The generated series is a mean-reverting random walk with optional dips and
 * an optional intraday component. The intraday amplitude is a knob, not an
 * assumption: set it to 0 and the analytics should report "no significant
 * pattern" - that is exactly how the hypothesis test is meant to behave.
 */

/** Deterministic PRNG so demo data and tests are reproducible. */
export function mulberry32(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * @param {{
 *   base?: number, days?: number, intervalMinutes?: number, endTs?: number,
 *   intradayAmplitude?: number, volatility?: number, meanReversion?: number,
 *   dipChance?: number, seed?: number, rap?: number,
 * }} [options]
 */
export function generateSeries(options = {}) {
  const base = options.base ?? 7900;
  const days = options.days ?? 14;
  const intervalMinutes = options.intervalMinutes ?? 10;
  const endTs = options.endTs ?? Date.now();
  // Fraction of the base price by which the cheapest listing swings over a day.
  const intraday = options.intradayAmplitude ?? 0.008;
  const volatility = options.volatility ?? 0.004;
  const meanReversion = options.meanReversion ?? 0.03;
  const dipChance = options.dipChance ?? 0.004;
  const random = mulberry32(options.seed ?? 20260920);

  const stepMs = intervalMinutes * 60 * 1000;
  const steps = Math.max(1, Math.round((days * 24 * 60) / intervalMinutes));
  const startTs = endTs - steps * stepMs;

  let level = base;
  let dipRemaining = 0;
  let dipDepth = 0;
  const points = [];
  let salesTotal = 40000 + Math.floor(random() * 5000);

  for (let step = 0; step <= steps; step += 1) {
    const ts = startTs + step * stepMs;
    const hour = new Date(ts).getUTCHours() + new Date(ts).getUTCMinutes() / 60;
    // Cheapest around midday, dearest around midnight, when amplitude > 0.
    const cycle = -Math.cos(((hour - 12) / 24) * 2 * Math.PI);
    const shock = (random() - 0.5) * 2 * volatility * base;
    level += meanReversion * (base - level) + shock;

    if (dipRemaining > 0) {
      dipRemaining -= 1;
    } else if (random() < dipChance) {
      dipRemaining = 2 + Math.floor(random() * 6);
      dipDepth = (0.02 + random() * 0.06) * base;
    } else {
      dipDepth = 0;
    }

    const price = Math.max(
      Math.round(base * 0.55),
      Math.round(level + cycle * intraday * base - (dipRemaining > 0 ? dipDepth : 0)),
    );

    const listingCount = Math.max(1, Math.round(14 - (price < base * 0.95 ? 5 : 0) + (random() - 0.5) * 6));
    const listings = [];
    let cursor = price;
    for (let index = 0; index < Math.min(listingCount, 10); index += 1) {
      listings.push({
        price: cursor,
        // Stable per seller slot and price band, so a listing keeps its
        // identity across rounds and its lifetime means something.
        key: `sim-${index}-${Math.round(cursor / 25)}`,
        sellerId: 100000 + Math.floor(random() * 900000),
        sellerName: `seller_${Math.floor(random() * 9999)}`,
      });
      cursor += Math.round(base * (0.004 + random() * 0.012));
    }
    if (random() < 0.3) salesTotal += 1;

    points.push({
      ts,
      price,
      rap: options.rap ?? Math.round(base * 0.93),
      listingCount,
      listingCountExact: true,
      salesTotal,
      listings,
      source: "simulator",
    });
  }
  return points;
}

/** @param {{config?: any, options?: any}} [options] */
export function createSimulatorSource({ config, options = {} } = {}) {
  const state = new Map();

  return {
    name: "simulator",
    /** @param {{id:number, name?:string, listingDepth?:number}} item */
    async snapshot(item) {
      const seed = options.seed ?? item.id;
      const series = state.get(item.id) ?? generateSeries({ ...options, seed, days: 0.2, endTs: Date.now() });
      state.set(item.id, series);
      const point = series[series.length - 1];
      const fresh = generateSeries({
        ...options,
        seed: seed + Math.floor(Date.now() / 60000),
        days: 0.01,
        base: point.price,
        endTs: Date.now(),
      });
      const next = fresh[fresh.length - 1];
      state.set(item.id, [...series.slice(-500), next]);
      return { ...next, name: item.name ?? `item-${item.id}`, recentSales: [] };
    },
    async search(keyword) {
      return [{ id: 1365767, name: keyword, collectibleItemId: null, lowestPrice: 7900 }];
    },
    async thumbnail() {
      return null;
    },
  };
}
