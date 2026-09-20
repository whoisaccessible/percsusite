import { test } from "node:test";
import assert from "node:assert/strict";
import { createRobloxSource } from "../src/sources/roblox.js";
import { testConfig, fakeFetch } from "./helpers.js";
import { setLogLevel } from "../src/logger.js";

setLogLevel("silent");

const CATALOG = {
  data: [{ id: 1365767, name: "8-Bit Tabby Cat", lowestResalePrice: 7950, collectibleItemId: "abc-123" }],
};
const RESALE = { recentAveragePrice: 7353, sales: 42801, assetStock: null };
const RESELLERS = {
  data: [
    { userAssetId: 11, price: 7900, seller: { id: 1, name: "alice" }, serialNumber: 5 },
    { userAssetId: 12, price: 8100, seller: { id: 2, name: "bob" }, serialNumber: null },
    { userAssetId: 13, price: 7990, seller: { id: 3, name: "carol" }, serialNumber: null },
  ],
};

function router(overrides = {}) {
  return fakeFetch((url) => {
    if (url.includes("/resale-data")) return overrides.resale ?? { body: RESALE };
    if (url.includes("/catalog/items/details")) return overrides.catalog ?? { body: CATALOG };
    if (url.includes("/resellers")) return overrides.resellers ?? { body: RESELLERS };
    if (url.includes("thumbnails")) return { body: { data: [{ imageUrl: "https://img/1.png" }] } };
    return { body: {} };
  });
}

test("a snapshot combines catalog, resale data and the order book", async () => {
  const config = testConfig({ source: { type: "roblox", cookie: "COOKIE", retries: 0 } });
  const fetchImpl = router();
  const source = createRobloxSource({ config, fetchImpl });

  const snapshot = await source.snapshot({ id: 1365767, listingDepth: 2 });
  assert.equal(snapshot.price, 7900, "price is the cheapest listing, not the catalog value");
  assert.equal(snapshot.rap, 7353);
  assert.equal(snapshot.salesTotal, 42801);
  assert.equal(snapshot.listingCount, 3);
  assert.equal(snapshot.listings.length, 2, "listings are trimmed to the configured depth");
  assert.deepEqual(
    snapshot.listings.map((listing) => listing.price),
    [7900, 7990],
    "and sorted cheapest first",
  );
  assert.equal(snapshot.listings[0].sellerName, "alice");
  assert.equal(snapshot.collectibleItemId, "abc-123");

  const authenticated = fetchImpl.calls.find((call) => call.url.includes("/resellers"));
  assert.match(authenticated.headers.Cookie, /^\.ROBLOSECURITY=COOKIE$/);
});

test("without a cookie it falls back to the catalog price and skips the order book", async () => {
  const config = testConfig({ source: { type: "roblox", cookie: null, retries: 0 } });
  const fetchImpl = router();
  const source = createRobloxSource({ config, fetchImpl });

  const snapshot = await source.snapshot({ id: 1365767 });
  assert.equal(snapshot.price, 7950, "catalog lowest resale price");
  assert.deepEqual(snapshot.listings, []);
  assert.equal(
    fetchImpl.calls.some((call) => call.url.includes("/resellers")),
    false,
  );
});

test("a failing order book does not lose the snapshot", async () => {
  const config = testConfig({ source: { type: "roblox", cookie: "COOKIE", retries: 0 } });
  const source = createRobloxSource({ config, fetchImpl: router({ resellers: { ok: false, status: 403 } }) });
  const snapshot = await source.snapshot({ id: 1365767 });
  assert.equal(snapshot.price, 7950);
  assert.equal(snapshot.listingCount, null);
});

test("no price anywhere is an error, not a fake zero", async () => {
  const config = testConfig({ source: { type: "roblox", cookie: null, retries: 0 } });
  const source = createRobloxSource({
    config,
    fetchImpl: router({ catalog: { body: { data: [{ id: 1365767, name: "x" }] } } }),
  });
  await assert.rejects(() => source.snapshot({ id: 1365767 }), /no price available/);
});

test("rate limiting is retried, then reported", async () => {
  const config = testConfig({ source: { type: "roblox", cookie: null, retries: 1 } });
  let attempts = 0;
  const fetchImpl = fakeFetch((url) => {
    if (url.includes("/resale-data")) {
      attempts += 1;
      return attempts === 1 ? { ok: false, status: 429 } : { body: RESALE };
    }
    return { body: CATALOG };
  });
  const source = createRobloxSource({ config, fetchImpl });
  const snapshot = await source.snapshot({ id: 1365767 });
  assert.equal(attempts, 2, "the 429 was retried once");
  assert.equal(snapshot.rap, 7353);
});

test("newer collectible items use the marketplace-sales endpoint", async () => {
  const config = testConfig({ source: { type: "roblox", cookie: "COOKIE", retries: 0 } });
  const fetchImpl = fakeFetch((url) => {
    if (url.includes("marketplace-sales")) {
      return {
        body: {
          data: [{ collectibleProductId: "p-1", price: 7700, seller: { sellerId: 9, name: "dave" } }],
        },
      };
    }
    if (url.includes("/resale-data")) return { body: RESALE };
    return { body: CATALOG };
  });
  const source = createRobloxSource({ config, fetchImpl });
  const snapshot = await source.snapshot({ id: 1365767, collectibleItemId: "abc-123" });
  assert.equal(snapshot.price, 7700);
  assert.equal(snapshot.listings[0].key, "p-1");
  assert.ok(
    fetchImpl.calls.some((call) => call.url.includes("/marketplace-sales/v1/item/abc-123/resellers")),
  );
});

test("search returns ids with names", async () => {
  const config = testConfig({ source: { type: "roblox", retries: 0 } });
  const fetchImpl = fakeFetch((url) => {
    if (url.includes("/search/items")) return { body: { data: [{ id: 1365767, itemType: "Asset" }] } };
    return { body: CATALOG };
  });
  const results = await createRobloxSource({ config, fetchImpl }).search("8-Bit Tabby Cat");
  assert.deepEqual(results, [
    { id: 1365767, name: "8-Bit Tabby Cat", collectibleItemId: "abc-123", lowestPrice: 7950 },
  ]);
});
