import { test } from "node:test";
import assert from "node:assert/strict";
import { memoryStore, seed } from "./helpers.js";

test("items round-trip through the store", () => {
  const store = memoryStore();
  const item = store.upsertItem({
    id: 1365767,
    name: "8-Bit Tabby Cat",
    target: 7300,
    buyZone: 7000,
    critical: 6500,
  });
  assert.equal(item.name, "8-Bit Tabby Cat");
  assert.equal(item.buyZone, 7000);

  const updated = store.updateItem(1365767, { target: 7200, enabled: false });
  assert.equal(updated.target, 7200);
  assert.equal(updated.enabled, false);
  assert.equal(store.listItems({ enabledOnly: true }).length, 0);

  assert.equal(store.deleteItem(1365767), true);
  assert.equal(store.getItem(1365767), null);
});

test("snapshots fold into running highs and lows", () => {
  const store = memoryStore();
  store.upsertItem({ id: 1, name: "x" });
  seed(store, 1, [7900, 8200, 7000, 7100]);

  const stats = store.getStats(1);
  assert.equal(stats.lowest, 7000);
  assert.equal(stats.highest, 8200);
  assert.equal(stats.samples, 4);

  store.insertSnapshot(1, { ts: 5_000_000, price: 6950 });
  const after = store.getStats(1);
  assert.equal(after.lowest, 6950);
  assert.equal(after.previousLowest, 7000, "previous low is kept for the record-low message");
});

test("window aggregates only inside the window", () => {
  const store = memoryStore();
  store.upsertItem({ id: 1, name: "x" });
  const now = 10_000_000;
  store.insertSnapshot(1, { ts: now - 48 * 3600_000, price: 5000 });
  store.insertSnapshot(1, { ts: now - 3600_000, price: 7900 });
  store.insertSnapshot(1, { ts: now - 1800_000, price: 7500 });

  const day = store.window(1, now - 24 * 3600_000, now);
  assert.equal(day.low, 7500);
  assert.equal(day.high, 7900);
  assert.equal(day.samples, 2);
});

test("listings that disappear are closed out with a lifetime", () => {
  const store = memoryStore();
  store.upsertItem({ id: 1, name: "x" });
  const t0 = 1_000_000;
  store.syncListings(1, t0, [
    { key: "a", price: 7000 },
    { key: "b", price: 7100 },
    { key: "c", price: 7200 },
  ]);
  const vanished = store.syncListings(1, t0 + 600_000, [
    { key: "b", price: 7100 },
    { key: "c", price: 7200 },
  ]);
  assert.equal(vanished.length, 1);
  assert.equal(vanished[0].listingKey, "a");
  assert.equal(vanished[0].lifetimeMs, 600_000);
});

test("a listing pushed out of the observed depth is not counted as sold", () => {
  const store = memoryStore();
  store.upsertItem({ id: 1, name: "x" });
  const t0 = 1_000_000;
  store.syncListings(1, t0, [
    { key: "a", price: 7000 },
    { key: "expensive", price: 9000 },
  ]);
  // Next round only shows cheaper listings: "expensive" fell out of view.
  const vanished = store.syncListings(1, t0 + 60_000, [
    { key: "a", price: 7000 },
    { key: "d", price: 6800 },
  ]);
  assert.deepEqual(vanished, []);
});

test("notification counters drive the phone guardrails", () => {
  const store = memoryStore();
  store.recordNotification(null, "phone", "sent", "call 1");
  store.recordNotification(null, "phone", "failed", "call 2");
  assert.equal(store.countNotifications("phone", 0), 1);
  assert.equal(store.countNotifications("phone", 0, "failed"), 1);
  assert.equal(store.lastNotification("phone").detail, "call 1");
});
