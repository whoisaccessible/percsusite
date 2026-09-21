/**
 * Rolimons source - community value data and the sale firehose.
 *
 * Rolimons knows two things the Roblox endpoints do not hand out freely:
 *
 *   1. Community valuation per limited: value, demand, trend and the
 *      projected / hyped / rare flags.
 *      GET https://www.rolimons.com/itemapi/itemdetails
 *      One request per minute, server side cached. The payload covers every
 *      limited at once, so one request per round covers the whole watchlist.
 *      items: { "<assetId>": [name, acronym, rap, value, defaultValue,
 *                             demand, trend, projected, hyped, rare] }
 *      demand/trend are -1..4 scales, the three flags are -1 (false) / 1 (true).
 *
 *   2. Actual sales as they happen, across all items.
 *      GET https://www.rolimons.com/api/activity
 *      activities: [ [epochSeconds, type, itemId, oldRap, newRap, uaid], ... ]
 *      RAP is a rolling average of the last 10 sales, so the sale price is
 *      recoverable: price = 10 * (newRap - oldRap) + oldRap. Both RAP values
 *      are rounded to whole Robux before we see them, so a recovered price is
 *      accurate to roughly +/- 5 R$ - fine for "what is this trading at",
 *      not something to treat as an exact receipt.
 *
 * This gives recent sale prices and sales-based market velocity without a
 * Roblox cookie. What it does NOT give is the current cheapest listing, so
 * Rolimons enriches a price source, it does not replace one.
 *
 * Read only. Rolimons' trade-ad endpoints are deliberately not used.
 */

import { log } from "../logger.js";

export const DEMAND_LABELS = ["Terrible", "Low", "Normal", "High", "Amazing"];
export const TREND_LABELS = ["Lowering", "Unstable", "Stable", "Raising", "Fluctuating"];

/** -1 / null mean "not set"; 0..4 index the label lists. */
function scaleLabel(value, labels) {
  if (value === null || value === undefined || value < 0 || value >= labels.length) return null;
  return labels[value];
}

/** Rolimons encodes booleans as -1 (false) / 1 (true). */
function flag(value) {
  return value === 1 || value === true;
}

/**
 * The documented RAP formula, inverted. RAP is the mean of the last 10 sales,
 * so one sale moves it by (price - oldRap) / 10.
 * @param {number} oldRap @param {number} newRap
 */
export function salePriceFromRap(oldRap, newRap) {
  return Math.round(10 * (newRap - oldRap) + oldRap);
}

/** @param {any[]} entry one row of `items` from the item details payload */
export function parseItemEntry(id, entry) {
  const [name, acronym, rap, value, defaultValue, demand, trend, projected, hyped, rare] = entry;
  return {
    id: Number(id),
    name,
    acronym: acronym || null,
    rap: typeof rap === "number" && rap >= 0 ? rap : null,
    value: typeof value === "number" && value > 0 ? value : null,
    defaultValue: typeof defaultValue === "number" && defaultValue > 0 ? defaultValue : null,
    demand: scaleLabel(demand, DEMAND_LABELS),
    trend: scaleLabel(trend, TREND_LABELS),
    projected: flag(projected),
    hyped: flag(hyped),
    rare: flag(rare),
  };
}

/**
 * @param {{config:any, fetchImpl?: typeof fetch}} options
 */
export function createRolimonsSource({ config, fetchImpl = fetch }) {
  const settings = config.rolimons ?? {};
  const itemsUrl = settings.itemDetailsUrl ?? "https://www.rolimons.com/itemapi/itemdetails";
  const activityUrl = settings.activityUrl ?? "https://www.rolimons.com/api/activity";
  const timeoutMs = settings.timeoutMs ?? 15000;
  // Rolimons documents one request per minute for item details and caches the
  // response server side, so asking faster gains nothing and risks a 429.
  const itemsIntervalMs = (settings.itemDetailsIntervalSeconds ?? 300) * 1000;
  const activityIntervalMs = (settings.activityIntervalSeconds ?? 60) * 1000;

  const cache = {
    items: { data: null, fetchedAt: 0 },
    activity: { data: null, fetchedAt: 0 },
  };

  async function request(url) {
    const response = await fetchImpl(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": config.source?.userAgent ?? "limited-watcher/0.1",
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.status === 429) {
      const error = new Error(`rolimons rate limited: ${url}`);
      error.rateLimited = true;
      throw error;
    }
    if (!response.ok) throw new Error(`GET ${url} failed with ${response.status}`);
    return response.json();
  }

  /**
   * Community details for every limited, keyed by asset id.
   * Served from cache between refreshes; a failure keeps the last good copy.
   * @param {{force?: boolean, now?: number}} [options]
   * @returns {Promise<Map<number, ReturnType<typeof parseItemEntry>>>}
   */
  async function itemDetails(options = {}) {
    const now = options.now ?? Date.now();
    const fresh = now - cache.items.fetchedAt < itemsIntervalMs;
    if (cache.items.data && fresh && !options.force) return cache.items.data;

    try {
      const payload = await request(itemsUrl);
      if (!payload?.items) throw new Error("rolimons item details payload had no items");
      const map = new Map();
      for (const [id, entry] of Object.entries(payload.items)) {
        if (Array.isArray(entry)) map.set(Number(id), parseItemEntry(id, entry));
      }
      cache.items = { data: map, fetchedAt: now };
      log.debug(`rolimons: ${map.size} items refreshed`);
      return map;
    } catch (error) {
      log.warn(`rolimons item details failed: ${error.message}`);
      // Stale community data is still better than none; mark it as stale by
      // not moving fetchedAt, so the next round retries.
      return cache.items.data ?? new Map();
    }
  }

  /** @param {number} id */
  async function itemDetail(id, options = {}) {
    return (await itemDetails(options)).get(Number(id)) ?? null;
  }

  /**
   * Recent sales across all items, newest first, with the price recovered
   * from the RAP movement.
   * @param {{itemIds?: number[], sinceMs?: number, now?: number}} [options]
   */
  async function recentSales(options = {}) {
    const now = options.now ?? Date.now();
    if (!cache.activity.data || now - cache.activity.fetchedAt >= activityIntervalMs) {
      try {
        const payload = await request(activityUrl);
        cache.activity = { data: payload?.activities ?? [], fetchedAt: now };
      } catch (error) {
        log.warn(`rolimons activity failed: ${error.message}`);
        cache.activity = { data: cache.activity.data ?? [], fetchedAt: cache.activity.fetchedAt };
      }
    }

    const wanted = options.itemIds ? new Set(options.itemIds.map(Number)) : null;
    const sales = [];
    for (const row of cache.activity.data ?? []) {
      if (!Array.isArray(row) || row.length < 6) continue;
      const [epochSeconds, , itemId, oldRap, newRap, uaid] = row;
      if (typeof epochSeconds !== "number" || typeof itemId !== "number") continue;
      if (wanted && !wanted.has(itemId)) continue;
      const ts = epochSeconds * 1000;
      if (options.sinceMs && ts < options.sinceMs) continue;
      sales.push({
        ts,
        itemId,
        oldRap,
        newRap,
        price: salePriceFromRap(oldRap, newRap),
        uaid: uaid ?? null,
      });
    }
    return sales.sort((a, b) => b.ts - a.ts);
  }

  /**
   * Name lookup straight from the item details payload - resolves an asset id
   * without needing a Roblox catalog request.
   * @param {string} keyword
   */
  async function search(keyword, limit = 10) {
    const needle = keyword.trim().toLowerCase();
    const items = await itemDetails();
    const matches = [];
    for (const item of items.values()) {
      const name = (item.name ?? "").toLowerCase();
      const acronym = (item.acronym ?? "").toLowerCase();
      if (name.includes(needle) || (acronym && acronym === needle)) {
        matches.push({
          id: item.id,
          name: item.name,
          collectibleItemId: null,
          lowestPrice: null,
          rap: item.rap,
          value: item.value,
        });
      }
    }
    // Exact matches first, then the closest names.
    matches.sort((a, b) => {
      const aExact = a.name?.toLowerCase() === needle ? 0 : 1;
      const bExact = b.name?.toLowerCase() === needle ? 0 : 1;
      return aExact - bExact || (a.name?.length ?? 0) - (b.name?.length ?? 0);
    });
    return matches.slice(0, limit);
  }

  return { name: "rolimons", itemDetails, itemDetail, recentSales, search, salePriceFromRap };
}
