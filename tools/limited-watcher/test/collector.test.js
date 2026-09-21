import { test } from "node:test";
import assert from "node:assert/strict";
import { Collector } from "../src/collector.js";
import { createNotifier } from "../src/notify/index.js";
import { memoryStore, testConfig } from "./helpers.js";
import { setLogLevel } from "../src/logger.js";

setLogLevel("silent");

/** A source that replays a fixed list of prices. */
function scriptedSource(prices) {
  let index = 0;
  return {
    name: "scripted",
    async snapshot() {
      const price = prices[Math.min(index, prices.length - 1)];
      index += 1;
      return {
        ts: Date.now(),
        price,
        rap: 7353,
        listingCount: 5,
        listings: [{ price, key: `k${price}` }],
        source: "scripted",
      };
    },
  };
}

test("a collection round stores a snapshot, raises alerts and notifies", async () => {
  const store = memoryStore();
  store.upsertItem({ id: 1365767, name: "8-Bit Tabby Cat", target: 7300, buyZone: 7000, critical: 6500 });
  const config = testConfig({
    alerts: { minSamplesForRecordLow: 2 },
    notifications: { webhook: { enabled: true, minLevel: "watch", url: "https://example.test/hook" } },
  });

  const delivered = [];
  const notifier = createNotifier({
    store,
    config,
    channels: {
      webhook: {
        name: "webhook",
        send: async (alert) => {
          delivered.push(alert.type);
          return { status: "sent" };
        },
      },
    },
  });
  const collector = new Collector({
    store,
    config,
    source: scriptedSource([7900, 7800, 6900]),
    notifier,
  });

  const events = [];
  collector.on("alert", ({ alert }) => events.push(alert.level));

  await collector.collectAll();
  await collector.collectAll();
  const third = await collector.collectAll();

  assert.equal(store.getStats(1365767).samples, 3);
  assert.equal(store.getStats(1365767).lowest, 6900);

  const types = third[0].alerts.map((alert) => alert.type);
  assert.ok(types.includes("record_low"), `expected a record low, got ${types.join(", ")}`);
  assert.ok(types.includes("threshold"));
  assert.equal(third[0].alerts[0].level, "critical", "the loudest alert is delivered first");
  assert.ok(delivered.includes("record_low"));
  assert.ok(events.includes("critical"));
});

test("one broken item does not stop the rest of the round", async () => {
  const store = memoryStore();
  store.upsertItem({ id: 1, name: "broken" });
  store.upsertItem({ id: 2, name: "fine" });
  const config = testConfig({ poll: { spacingMs: 0 } });
  const notifier = createNotifier({ store, config, channels: {} });

  const source = {
    name: "flaky",
    async snapshot(item) {
      if (item.id === 1) throw new Error("API is down");
      return { ts: Date.now(), price: 4200, listings: [], source: "flaky" };
    },
  };
  const collector = new Collector({ store, config, source, notifier });
  const failures = [];
  collector.on("error-item", ({ item }) => failures.push(item.id));

  const results = await collector.collectAll();
  assert.equal(results.length, 1);
  assert.equal(results[0].item.id, 2);
  assert.deepEqual(failures, [1]);
  assert.equal(store.latestSnapshot(2).price, 4200);
});

test("disabled items are skipped", async () => {
  const store = memoryStore();
  store.upsertItem({ id: 1, name: "paused", enabled: false });
  const config = testConfig();
  const collector = new Collector({
    store,
    config,
    source: scriptedSource([1000]),
    notifier: createNotifier({ store, config, channels: {} }),
  });
  assert.deepEqual(await collector.collectAll(), []);
  assert.equal(store.latestSnapshot(1), null);
});

test("Rolimons enrichment is fetched once per round and stored per item", async () => {
  const store = memoryStore();
  store.upsertItem({ id: 1365767, name: "8-Bit Tabby Cat", target: 7300, buyZone: 7000, critical: 6500 });
  store.upsertItem({ id: 1285307, name: "Fall Fairy", target: 3900, buyZone: 3700 });
  const config = testConfig({ poll: { spacingMs: 0 } });

  let detailCalls = 0;
  let activityCalls = 0;
  const rolimons = {
    name: "rolimons",
    async itemDetails() {
      detailCalls += 1;
      return new Map([
        [
          1365767,
          {
            id: 1365767,
            name: "8-Bit Tabby Cat",
            value: 8100,
            rap: 7353,
            demand: "High",
            trend: "Stable",
            projected: false,
            hyped: false,
            rare: true,
            acronym: "8BIT",
          },
        ],
      ]);
    },
    async recentSales() {
      activityCalls += 1;
      return [
        { ts: 1000, itemId: 1365767, price: 6950, oldRap: 7360, newRap: 7319, uaid: "u1" },
        { ts: 2000, itemId: 1365767, price: 7800, oldRap: 7319, newRap: 7367, uaid: "u2" },
      ];
    },
  };

  const collector = new Collector({
    store,
    config,
    // 7,100 is 12.3% below the 8,100 community value.
    source: scriptedSource([7100]),
    notifier: createNotifier({ store, config, channels: {} }),
    rolimons,
  });

  const saleEvents = [];
  collector.on("sales", ({ sales }) => saleEvents.push(sales.length));

  const first = await collector.collectAll();
  assert.equal(detailCalls, 1, "one details request covers the whole watchlist");
  assert.equal(activityCalls, 1);

  const meta = store.getItemMeta(1365767);
  assert.equal(meta.value, 8100);
  assert.equal(meta.demand, "High");
  assert.equal(meta.rare, true);
  assert.equal(store.getItemMeta(1285307), null, "items Rolimons does not know are left alone");
  assert.deepEqual(saleEvents, [2]);

  const types = first.find((entry) => entry.item.id === 1365767).alerts.map((alert) => alert.type);
  assert.ok(types.includes("sale_in_zone"), `expected a sale-in-zone alert, got ${types.join(", ")}`);
  assert.ok(types.includes("value_gap"), `expected a value-gap alert, got ${types.join(", ")}`);

  await collector.collectAll();
  assert.equal(store.salesWindow(1365767, 0).count, 2, "the repeated feed does not duplicate sales");
});

test("a failing Rolimons layer never blocks a collection round", async () => {
  const store = memoryStore();
  store.upsertItem({ id: 1365767, name: "8-Bit Tabby Cat" });
  const config = testConfig();
  const collector = new Collector({
    store,
    config,
    source: scriptedSource([7900]),
    notifier: createNotifier({ store, config, channels: {} }),
    rolimons: {
      name: "rolimons",
      itemDetails: async () => {
        throw new Error("rolimons is down");
      },
      recentSales: async () => {
        throw new Error("rolimons is down");
      },
    },
  });

  const results = await collector.collectAll();
  assert.equal(results.length, 1);
  assert.equal(store.latestSnapshot(1365767).price, 7900);
});
