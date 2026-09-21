import { test } from "node:test";
import assert from "node:assert/strict";
import { createRolimonsSource, parseItemEntry, salePriceFromRap } from "../src/sources/rolimons.js";
import { testConfig, fakeFetch, memoryStore } from "./helpers.js";
import { setLogLevel } from "../src/logger.js";

setLogLevel("silent");

// Shapes from the documented endpoints:
//   itemapi/itemdetails -> [name, acronym, rap, value, defaultValue,
//                           demand, trend, projected, hyped, rare]
//   api/activity        -> [epochSeconds, type, itemId, oldRap, newRap, uaid]
const ITEM_DETAILS = {
  success: true,
  item_count: 3,
  items: {
    1365767: ["8-Bit Tabby Cat", "8BIT", 7353, 8100, 8000, 3, 2, -1, -1, 1],
    1285307: ["Fall Fairy", null, 4200, 4000, 4000, 1, 0, 1, 1, -1],
    1272714: ["Black Iron Commando", "BIC", 22000, 0, 0, -1, -1, -1, -1, -1],
  },
};
const ACTIVITY = {
  success: true,
  activities: [
    [1662314641, 1, 1365767, 7360, 7314, 3144219],
    [1662314000, 1, 1365767, 7400, 7360, 3144220],
    [1662313000, 1, 9999999, 500, 505, 3144221],
  ],
  activities_count: 3,
};

function rolimonsConfig(overrides = {}) {
  return testConfig({ rolimons: { enabled: true, itemDetailsIntervalSeconds: 300, ...overrides } });
}

function router(overrides = {}) {
  return fakeFetch((url) => {
    if (url.includes("itemdetails")) return overrides.items ?? { body: ITEM_DETAILS };
    if (url.includes("activity")) return overrides.activity ?? { body: ACTIVITY };
    return { body: {} };
  });
}

test("item entries decode the documented array layout", () => {
  const cat = parseItemEntry("1365767", ITEM_DETAILS.items[1365767]);
  assert.deepEqual(cat, {
    id: 1365767,
    name: "8-Bit Tabby Cat",
    acronym: "8BIT",
    rap: 7353,
    value: 8100,
    defaultValue: 8000,
    demand: "High",
    trend: "Stable",
    projected: false,
    hyped: false,
    rare: true,
  });

  const fairy = parseItemEntry("1285307", ITEM_DETAILS.items[1285307]);
  assert.equal(fairy.demand, "Low");
  assert.equal(fairy.trend, "Lowering");
  assert.equal(fairy.projected, true, "1 means true");
  assert.equal(fairy.hyped, true);
  assert.equal(fairy.rare, false, "-1 means false");

  const bic = parseItemEntry("1272714", ITEM_DETAILS.items[1272714]);
  assert.equal(bic.value, null, "a value of 0 means 'no value set', not free");
  assert.equal(bic.demand, null, "-1 on the demand scale means 'not set'");
});

test("the sale price is recovered from the RAP movement", () => {
  // RAP is the mean of the last 10 sales: price = 10 * (new - old) + old.
  assert.equal(salePriceFromRap(7360, 7314), 6900);
  assert.equal(salePriceFromRap(584, 589), 634);
  assert.equal(salePriceFromRap(7000, 7000), 7000);
});

test("item details are cached for the configured interval", async () => {
  const fetchImpl = router();
  const rolimons = createRolimonsSource({ config: rolimonsConfig(), fetchImpl });
  const now = Date.now();

  const first = await rolimons.itemDetails({ now });
  assert.equal(first.size, 3);
  await rolimons.itemDetails({ now: now + 60_000 });
  assert.equal(fetchImpl.calls.length, 1, "inside the interval the cache answers");

  await rolimons.itemDetails({ now: now + 301_000 });
  assert.equal(fetchImpl.calls.length, 2, "after the interval it refreshes");
});

test("a rate limit or outage keeps the last good values", async () => {
  let fail = false;
  const fetchImpl = fakeFetch((url) => {
    if (url.includes("itemdetails")) {
      return fail ? { ok: false, status: 429 } : { body: ITEM_DETAILS };
    }
    return { body: ACTIVITY };
  });
  const rolimons = createRolimonsSource({ config: rolimonsConfig(), fetchImpl });
  const now = Date.now();
  await rolimons.itemDetails({ now });

  fail = true;
  const stale = await rolimons.itemDetails({ now: now + 400_000 });
  assert.equal(stale.size, 3, "stale community data beats no data");
  assert.equal(stale.get(1365767).value, 8100);
});

test("an empty first fetch yields an empty map rather than throwing", async () => {
  const rolimons = createRolimonsSource({
    config: rolimonsConfig(),
    fetchImpl: router({ items: { ok: false, status: 500 } }),
  });
  assert.equal((await rolimons.itemDetails()).size, 0);
  assert.equal(await rolimons.itemDetail(1365767), null);
});

test("recent sales are filtered per item and carry the recovered price", async () => {
  const rolimons = createRolimonsSource({ config: rolimonsConfig(), fetchImpl: router() });
  const sales = await rolimons.recentSales({ itemIds: [1365767] });

  assert.equal(sales.length, 2, "the other item's sale is filtered out");
  assert.equal(sales[0].ts, 1662314641000, "epoch seconds become milliseconds");
  assert.equal(sales[0].price, 6900);
  assert.equal(sales[0].uaid, 3144219);
  assert.ok(sales[0].ts > sales[1].ts, "newest first");

  const windowed = await rolimons.recentSales({ itemIds: [1365767], sinceMs: 1662314500000 });
  assert.equal(windowed.length, 1);
});

test("malformed activity rows are skipped, not crashed on", async () => {
  const rolimons = createRolimonsSource({
    config: rolimonsConfig(),
    fetchImpl: router({
      activity: {
        body: {
          activities: [null, [1, 2], ["x", 1, 1365767, 10, 11, 1], [1662314641, 1, 1365767, 7360, 7314, 1]],
        },
      },
    }),
  });
  const sales = await rolimons.recentSales({ itemIds: [1365767] });
  assert.equal(sales.length, 1);
  assert.equal(sales[0].price, 6900);
});

test("search resolves a name to an asset id without a Roblox cookie", async () => {
  const rolimons = createRolimonsSource({ config: rolimonsConfig(), fetchImpl: router() });
  const results = await rolimons.search("tabby");
  assert.equal(results[0].id, 1365767);
  assert.equal(results[0].value, 8100);

  const byAcronym = await rolimons.search("BIC");
  assert.equal(byAcronym[0].id, 1272714);
  assert.deepEqual(await rolimons.search("nothing matches this"), []);
});

test("observed sales are stored once, however often the feed repeats them", async () => {
  const store = memoryStore();
  store.upsertItem({ id: 1365767, name: "8-Bit Tabby Cat" });
  const rolimons = createRolimonsSource({ config: rolimonsConfig(), fetchImpl: router() });
  const sales = await rolimons.recentSales({ itemIds: [1365767] });

  assert.equal(store.insertSales(1365767, sales).length, 2);
  assert.equal(store.insertSales(1365767, sales).length, 0, "the second round adds nothing new");
  assert.equal(store.salesWindow(1365767, 0).count, 2);
  assert.equal(store.salesSince(1365767, 0)[0].price, 6900);
});
