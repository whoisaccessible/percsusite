/**
 * Roblox price source.
 *
 * Public endpoints used:
 *   GET  economy.roblox.com/v1/assets/{assetId}/resale-data
 *        -> recentAveragePrice (RAP), sales, price/volume data points
 *   POST catalog.roblox.com/v1/catalog/items/details
 *        -> name, lowestPrice / lowestResalePrice, collectibleItemId
 *   GET  economy.roblox.com/v1/assets/{assetId}/resellers?limit=100
 *        -> the actual order book. Requires a .ROBLOSECURITY cookie.
 *   GET  apis.roblox.com/marketplace-sales/v1/item/{collectibleItemId}/resellers
 *        -> the same thing for the newer collectible items. Also needs auth.
 *   GET  thumbnails.roblox.com/v1/assets -> icon for the dashboard
 *   GET  catalog.roblox.com/v1/search/items -> resolve a name to an asset id
 *
 * Without a cookie the watcher still works: it falls back to the catalog's
 * lowest price and RAP, it just cannot see the individual listings (and so
 * cannot measure market velocity).
 *
 * This module only reads. Nothing here buys, lists, or trades anything.
 */

import { log } from "../logger.js";

export class SourceError extends Error {
  /** @param {string} message @param {{status?:number, retryable?:boolean}} [meta] */
  constructor(message, meta = {}) {
    super(message);
    this.name = "SourceError";
    this.status = meta.status ?? null;
    this.retryable = meta.retryable ?? false;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * @param {{config: any, fetchImpl?: typeof fetch}} options
 */
export function createRobloxSource({ config, fetchImpl = fetch }) {
  const source = config.source ?? {};
  const timeoutMs = source.timeoutMs ?? 15000;
  const retries = source.retries ?? 2;
  const cookie = source.cookie ?? null;

  async function request(url, { method = "GET", body, auth = false } = {}) {
    const headers = {
      Accept: "application/json",
      "User-Agent": source.userAgent ?? "limited-watcher/0.1",
    };
    if (body) headers["Content-Type"] = "application/json";
    if (auth && cookie) headers.Cookie = `.ROBLOSECURITY=${cookie}`;

    let lastError = null;
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      if (attempt > 0) await sleep(500 * 2 ** (attempt - 1));
      try {
        const response = await fetchImpl(url, {
          method,
          headers,
          body: body ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (response.status === 429) {
          lastError = new SourceError("rate limited by Roblox", { status: 429, retryable: true });
          continue;
        }
        if (response.status === 401 || response.status === 403) {
          throw new SourceError(`not authorised for ${url} (cookie missing or expired)`, {
            status: response.status,
          });
        }
        if (!response.ok) {
          const retryable = response.status >= 500;
          lastError = new SourceError(`${method} ${url} failed with ${response.status}`, {
            status: response.status,
            retryable,
          });
          if (!retryable) throw lastError;
          continue;
        }
        return await response.json();
      } catch (error) {
        if (error instanceof SourceError && !error.retryable) throw error;
        lastError = error;
      }
    }
    throw lastError ?? new SourceError(`${method} ${url} failed`);
  }

  /** @param {number} assetId */
  async function resaleData(assetId) {
    return request(`https://economy.roblox.com/v1/assets/${assetId}/resale-data`);
  }

  /** @param {number} assetId */
  async function catalogDetails(assetId) {
    const payload = await request("https://catalog.roblox.com/v1/catalog/items/details", {
      method: "POST",
      body: { items: [{ itemType: "Asset", id: assetId }] },
    });
    return payload?.data?.[0] ?? null;
  }

  /**
   * The order book. Returns [] (not an error) when we have no cookie.
   * @param {number} assetId
   * @param {{collectibleItemId?: string|null, limit?: number}} [options]
   */
  async function resellers(assetId, options = {}) {
    if (!cookie) return { listings: [], total: null, authenticated: false };
    const limit = options.limit ?? 100;
    try {
      if (options.collectibleItemId) {
        const payload = await request(
          `https://apis.roblox.com/marketplace-sales/v1/item/${options.collectibleItemId}/resellers?limit=${limit}`,
          { auth: true },
        );
        return {
          listings: (payload?.data ?? []).map((entry) => ({
            price: entry.price,
            key: String(entry.collectibleProductId ?? entry.collectibleItemInstanceId ?? ""),
            sellerId: entry.seller?.sellerId ?? entry.seller?.id ?? null,
            sellerName: entry.seller?.name ?? null,
            serialNumber: entry.serialNumber ?? null,
          })),
          total: payload?.data?.length ?? 0,
          hasMore: Boolean(payload?.nextPageCursor),
          authenticated: true,
        };
      }
      const payload = await request(
        `https://economy.roblox.com/v1/assets/${assetId}/resellers?limit=${limit}`,
        { auth: true },
      );
      return {
        listings: (payload?.data ?? []).map((entry) => ({
          price: entry.price,
          key: String(entry.userAssetId ?? ""),
          sellerId: entry.seller?.id ?? null,
          sellerName: entry.seller?.name ?? null,
          serialNumber: entry.serialNumber ?? null,
        })),
        total: payload?.data?.length ?? 0,
        hasMore: Boolean(payload?.nextPageCursor),
        authenticated: true,
      };
    } catch (error) {
      log.warn(`reseller lookup for ${assetId} failed: ${error.message}`);
      return { listings: [], total: null, authenticated: false, error: error.message };
    }
  }

  /** @param {number} assetId */
  async function thumbnail(assetId) {
    try {
      const payload = await request(
        `https://thumbnails.roblox.com/v1/assets?assetIds=${assetId}&size=150x150&format=Png&isCircular=false`,
      );
      return payload?.data?.[0]?.imageUrl ?? null;
    } catch {
      return null;
    }
  }

  /**
   * One complete observation of an item.
   * @param {{id:number, collectibleItemId?:string|null, listingDepth?:number}} item
   */
  async function snapshot(item) {
    const ts = Date.now();
    const [details, resale] = await Promise.all([
      catalogDetails(item.id).catch((error) => {
        log.warn(`catalog details for ${item.id} failed: ${error.message}`);
        return null;
      }),
      resaleData(item.id).catch((error) => {
        log.warn(`resale data for ${item.id} failed: ${error.message}`);
        return null;
      }),
    ]);

    const collectibleItemId = item.collectibleItemId ?? details?.collectibleItemId ?? null;
    const book = await resellers(item.id, { collectibleItemId });
    const depth = item.listingDepth ?? 10;
    const listings = [...book.listings].sort((a, b) => a.price - b.price);

    const catalogLow = details?.lowestResalePrice ?? details?.lowestPrice ?? null;
    const price = listings.length ? listings[0].price : catalogLow;

    if (price === null || price === undefined) {
      throw new SourceError(`no price available for asset ${item.id}`);
    }

    return {
      ts,
      price,
      rap: resale?.recentAveragePrice ?? null,
      listingCount: book.authenticated ? book.total : (details?.unitsAvailableForConsumption ?? null),
      listingCountExact: Boolean(book.authenticated && !book.hasMore),
      salesTotal: resale?.sales ?? null,
      listings: listings.slice(0, depth),
      name: details?.name ?? null,
      collectibleItemId,
      recentSales: (resale?.priceDataPoints ?? []).slice(0, 10).map((point) => ({
        price: point.value,
        date: point.date,
      })),
      source: "roblox",
    };
  }

  /**
   * Resolve a name like "8-Bit Tabby Cat" to a collectible asset id.
   * @param {string} keyword
   */
  async function search(keyword, limit = 10) {
    const url =
      "https://catalog.roblox.com/v1/search/items?category=Collectibles&salesTypeFilter=2" +
      `&limit=${limit}&keyword=${encodeURIComponent(keyword)}`;
    const payload = await request(url);
    const ids = (payload?.data ?? []).map((entry) => entry.id).filter(Boolean);
    if (!ids.length) return [];
    const details = await request("https://catalog.roblox.com/v1/catalog/items/details", {
      method: "POST",
      body: { items: ids.map((id) => ({ itemType: "Asset", id })) },
    });
    return (details?.data ?? []).map((entry) => ({
      id: entry.id,
      name: entry.name,
      collectibleItemId: entry.collectibleItemId ?? null,
      lowestPrice: entry.lowestResalePrice ?? entry.lowestPrice ?? null,
    }));
  }

  return { snapshot, search, thumbnail, resaleData, catalogDetails, resellers, name: "roblox" };
}
