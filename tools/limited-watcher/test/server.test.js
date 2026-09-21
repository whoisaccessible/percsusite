import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createDashboardServer } from "../src/server.js";
import { memoryStore, testConfig, seed } from "./helpers.js";
import { setLogLevel } from "../src/logger.js";

setLogLevel("silent");

let store;
let dashboard;
let base;

before(async () => {
  store = memoryStore();
  store.upsertItem({ id: 1365767, name: "8-Bit Tabby Cat", target: 7300, buyZone: 7000, critical: 6500 });
  const now = Date.now();
  seed(store, 1365767, [7900, 7850, 7700, 7280], { start: now - 3 * 3600_000, stepMs: 3600_000 });

  store.upsertItemMeta(1365767, {
    value: 8100,
    rap: 7353,
    demand: "High",
    trend: "Stable",
    rare: true,
    projected: false,
    acronym: "8BIT",
  });
  store.insertSales(1365767, [
    { ts: now - 3600_000, price: 6950, oldRap: 7360, newRap: 7319, uaid: "u1" },
    { ts: now - 1800_000, price: 7800, oldRap: 7319, newRap: 7367, uaid: "u2" },
  ]);

  const config = testConfig({ server: { enabled: true, host: "127.0.0.1", port: 0, token: null } });
  dashboard = createDashboardServer({ store, config });
  const server = await dashboard.listen();
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await dashboard.close();
  store.close();
});

test("GET /api/state describes the watchlist", async () => {
  const state = await (await fetch(`${base}/api/state`)).json();
  assert.equal(state.items.length, 1);
  const [item] = state.items;
  assert.equal(item.name, "8-Bit Tabby Cat");
  assert.equal(item.latest.price, 7280);
  assert.equal(item.zone, "target", "7280 is inside the watch zone but above the buy zone");
  assert.equal(item.stats.lowest, 7280);
  assert.equal(state.phone.enabled, false);
  assert.equal(item.meta.value, 8100, "the Rolimons value rides along");
  assert.equal(item.meta.demand, "High");
  assert.equal(item.sales24h.count, 2);
  assert.equal(item.lastSale.price, 7800, "the newest observed sale");
  assert.equal(state.rolimons.enabled, true);
});

test("analytics carry the community value and the observed sales", async () => {
  const analytics = await (await fetch(`${base}/api/items/1365767/analytics?range=7d`)).json();
  assert.equal(analytics.meta.value, 8100);
  assert.equal(analytics.valueGap.value, 8100);
  assert.ok(analytics.valueGap.percent < 0, "7,280 is below the 8,100 value");
  assert.equal(analytics.saleVelocity["24h"].count, 2);
  assert.equal(analytics.saleVelocity["7d"].inZone, 1, "one sale landed in the buy zone");
  assert.equal(analytics.sales.length, 2);
});

test("sales have their own endpoint with a range", async () => {
  const all = await (await fetch(`${base}/api/items/1365767/sales?range=24h`)).json();
  assert.equal(all.sales.length, 2);
  assert.equal(all.sales[0].price, 7800, "newest first");

  const narrow = await (await fetch(`${base}/api/items/1365767/sales?range=1h`)).json();
  assert.equal(narrow.sales.length, 1);
});

test("history respects the requested range", async () => {
  const day = await (await fetch(`${base}/api/items/1365767/history?range=24h`)).json();
  assert.equal(day.snapshots.length, 4);
  const hour = await (await fetch(`${base}/api/items/1365767/history?range=1h`)).json();
  assert.deepEqual(
    hour.snapshots.map((snapshot) => snapshot.price),
    [7280],
  );
});

test("analytics answers the intraday question honestly on thin data", async () => {
  const analytics = await (await fetch(`${base}/api/items/1365767/analytics?range=7d`)).json();
  assert.equal(analytics.hourly.verdict, "insufficient_data");
  assert.equal(analytics.item.id, 1365767);
  assert.ok(analytics.distribution.buckets.length > 0);
});

test("items can be added, retuned and removed over the API", async () => {
  const created = await fetch(`${base}/api/items`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: 1285307, name: "Fall Fairy", target: 3900, buyZone: 3700, critical: 3400 }),
  });
  assert.equal(created.status, 201);

  const patched = await (
    await fetch(`${base}/api/items/1285307`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ target: 3950 }),
    })
  ).json();
  assert.equal(patched.item.target, 3950);

  const deleted = await (await fetch(`${base}/api/items/1285307`, { method: "DELETE" })).json();
  assert.equal(deleted.deleted, true);
  assert.equal(store.getItem(1285307), null);
});

test("bad input and unknown routes answer with JSON errors", async () => {
  const missing = await fetch(`${base}/api/items/999999/history`);
  assert.equal(missing.status, 404);

  const invalid = await fetch(`${base}/api/items`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "no id" }),
  });
  assert.equal(invalid.status, 400);

  const nowhere = await fetch(`${base}/api/nope`);
  assert.equal(nowhere.status, 404);
});

test("the dashboard page and its assets are served", async () => {
  const page = await fetch(`${base}/`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /ROBLOX LIMITED WATCHER/);
  assert.equal((await fetch(`${base}/app.js`)).status, 200);
  assert.equal((await fetch(`${base}/styles.css`)).status, 200);
});

test("path traversal out of the web directory is refused", async () => {
  const response = await fetch(`${base}/../src/config.js`);
  assert.ok(response.status === 404 || response.status === 403, `got ${response.status}`);
});

test("a configured token is required", async () => {
  const guarded = createDashboardServer({
    store,
    config: testConfig({ server: { enabled: true, host: "127.0.0.1", port: 0, token: "s3cret" } }),
  });
  const server = await guarded.listen();
  const url = `http://127.0.0.1:${server.address().port}/api/state`;
  try {
    assert.equal((await fetch(url)).status, 401);
    assert.equal((await fetch(`${url}?token=s3cret`)).status, 200);
    assert.equal((await fetch(url, { headers: { "X-Watcher-Token": "s3cret" } })).status, 200);
  } finally {
    await guarded.close();
  }
});
