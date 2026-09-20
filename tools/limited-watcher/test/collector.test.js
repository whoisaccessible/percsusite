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
