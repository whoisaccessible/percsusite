import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluate, AlertEngine } from "../src/alerts/engine.js";
import { formatAlert, formatSpoken } from "../src/alerts/format.js";
import { memoryStore, testConfig, seed } from "./helpers.js";

const item = { id: 1365767, name: "8-Bit Tabby Cat", target: 7300, buyZone: 7000, critical: 6500 };
const config = testConfig();

function context(overrides = {}) {
  return {
    item,
    snapshot: { ts: 1_000_000, price: 7900 },
    previous: { ts: 900_000, price: 7900 },
    statsBefore: { lowest: 7000, samples: 100 },
    window24h: { low: 7500, high: 8000, average: 7800, samples: 50 },
    rapidReference: null,
    listings: [],
    config,
    ...overrides,
  };
}

test("no alert while the price sits above every threshold", () => {
  assert.deepEqual(evaluate(context()), []);
});

test("thresholds map to the right notification level", () => {
  const watch = evaluate(context({ snapshot: { ts: 1, price: 7280 } }))[0];
  assert.equal(watch.type, "threshold");
  assert.equal(watch.level, "interesting");
  assert.equal(watch.referencePrice, 7300);

  const buy = evaluate(context({ snapshot: { ts: 1, price: 6990 } })).find((a) => a.type === "threshold");
  assert.equal(buy.level, "buy_zone");
  assert.equal(buy.payload.zone, "buy_zone");

  const critical = evaluate(context({ snapshot: { ts: 1, price: 6490 } })).find(
    (a) => a.type === "threshold",
  );
  assert.equal(critical.level, "critical");
  assert.equal(critical.payload.zone, "critical");
});

test("record low uses our own history and needs enough samples", () => {
  const found = evaluate(
    context({ snapshot: { ts: 1, price: 6950 }, statsBefore: { lowest: 7000, samples: 100 } }),
  );
  const low = found.find((alert) => alert.type === "record_low");
  assert.equal(low.level, "critical");
  assert.equal(low.referencePrice, 7000);

  const tooEarly = evaluate(
    context({ snapshot: { ts: 1, price: 6950 }, statsBefore: { lowest: 7000, samples: 3 } }),
  );
  assert.equal(
    tooEarly.find((alert) => alert.type === "record_low"),
    undefined,
  );
});

test("percentage drop is measured against the window high", () => {
  const alerts = evaluate(
    context({
      snapshot: { ts: 1, price: 7100 },
      window24h: { low: 7100, high: 8000, average: 7800, samples: 40 },
    }),
  );
  const drop = alerts.find((alert) => alert.type === "percent_drop");
  assert.ok(drop);
  assert.ok(drop.changePercent < -11 && drop.changePercent > -12);
});

test("rapid drop reports the size and the elapsed window", () => {
  const alerts = evaluate(
    context({
      snapshot: { ts: 14 * 60_000, price: 7200 },
      rapidReference: { ts: 0, price: 7900 },
    }),
  );
  const rapid = alerts.find((alert) => alert.type === "rapid_drop");
  assert.ok(rapid);
  assert.equal(Math.round(rapid.changePercent * 10) / 10, -8.9);
  assert.equal(rapid.payload.windowMs, 14 * 60_000);
  assert.match(formatAlert(rapid, item), /RAPID DROP\n-8\.9% in 14 minutes/);
});

test("smart alert needs both a cheap price and stacked listings", () => {
  const listings = [{ price: 7100 }, { price: 7150 }, { price: 7180 }, { price: 7600 }];
  const alerts = evaluate(
    context({
      snapshot: { ts: 1, price: 7100 },
      window24h: { low: 7100, high: 8100, average: 7800, samples: 40 },
      listings,
      item: { ...item, target: null, buyZone: null, critical: null },
    }),
  );
  const smart = alerts.find((alert) => alert.type === "smart");
  assert.ok(smart);
  assert.match(smart.message, /below its 24h average and currently has 3 listings below/);

  const thin = evaluate(
    context({
      snapshot: { ts: 1, price: 7100 },
      window24h: { low: 7100, high: 8100, average: 7800, samples: 40 },
      listings: [{ price: 7100 }],
      item: { ...item, target: null, buyZone: null, critical: null },
    }),
  );
  assert.equal(
    thin.find((alert) => alert.type === "smart"),
    undefined,
  );
});

test("ordinary movement only shows up when nothing louder fired", () => {
  const quiet = evaluate(context({ snapshot: { ts: 1, price: 7600 }, previous: { ts: 0, price: 7900 } }));
  assert.equal(quiet[0].type, "price_move");
  assert.equal(quiet[0].level, "watch");

  const loud = evaluate(context({ snapshot: { ts: 1, price: 6400 }, previous: { ts: 0, price: 7900 } }));
  assert.equal(
    loud.find((alert) => alert.type === "price_move"),
    undefined,
  );
});

test("the same alert is not repeated inside its cooldown, but a deeper low is", () => {
  const store = memoryStore();
  store.upsertItem(item);
  seed(
    store,
    item.id,
    Array.from({ length: 30 }, () => 7900),
    { start: 0, stepMs: 600_000 },
  );
  const engine = new AlertEngine({ store, config });
  const now = 30 * 600_000;

  const first = engine.run({
    item,
    snapshot: { ts: now, price: 7250, listings: [] },
    statsBefore: store.getStats(item.id),
    previous: { ts: now - 600_000, price: 7900 },
  });
  assert.equal(first.filter((alert) => alert.type === "threshold").length, 1);

  const repeat = engine.run({
    item,
    snapshot: { ts: now + 60_000, price: 7249, listings: [] },
    statsBefore: store.getStats(item.id),
    previous: { ts: now, price: 7250 },
  });
  assert.equal(
    repeat.filter((alert) => alert.type === "threshold").length,
    0,
    "cooldown suppresses a repeat",
  );

  const deeper = engine.run({
    item,
    snapshot: { ts: now + 120_000, price: 7000, listings: [] },
    statsBefore: store.getStats(item.id),
    previous: { ts: now + 60_000, price: 7249 },
  });
  assert.ok(
    deeper.some((alert) => alert.type === "threshold"),
    "a materially lower price still gets through",
  );
});

test("alerts come back loudest first", () => {
  const store = memoryStore();
  store.upsertItem(item);
  seed(
    store,
    item.id,
    Array.from({ length: 40 }, (_unused, index) => 7900 - index),
    { stepMs: 600_000 },
  );
  const engine = new AlertEngine({ store, config });
  const stats = store.getStats(item.id);
  const alerts = engine.run({
    item,
    snapshot: { ts: 41 * 600_000, price: 6400, listings: [] },
    statsBefore: stats,
    previous: { ts: 40 * 600_000, price: 7860 },
  });
  assert.equal(alerts[0].level, "critical");
});

test("messages match the formats the watcher promises", () => {
  const recordLow = {
    type: "record_low",
    level: "critical",
    price: 6950,
    referencePrice: 7000,
    itemId: item.id,
    ts: Date.now(),
    payload: {},
  };
  assert.equal(
    formatAlert(recordLow, item),
    [
      "🚨 NEW RECORD LOW",
      "",
      "8-Bit Tabby Cat",
      "6,950 R$",
      "",
      "Previous low: 7,000 R$",
      "New low: 6,950 R$",
    ].join("\n"),
  );

  const watchZone = {
    type: "threshold",
    level: "interesting",
    price: 7280,
    referencePrice: 7300,
    itemId: item.id,
    ts: Date.now(),
    payload: { zone: "target" },
  };
  assert.equal(
    formatAlert(watchZone, item),
    ["🟡 8-Bit Tabby Cat", "Price: 7,280 R$", "Target: 7,300 R$", "", "Price entered watch zone."].join("\n"),
  );

  assert.match(formatSpoken(recordLow, item), /new record low of 6,950 robux/);
  assert.doesNotMatch(formatSpoken(recordLow, item), /[🚨🟡]/, "spoken text carries no emoji");
});

test("a price far below the Rolimons value raises a value gap alert", () => {
  const meta = { value: 8100, projected: false, demand: "High", trend: "Stable" };
  const alerts = evaluate(
    context({
      snapshot: { ts: 1, price: 7000 },
      meta,
      item: { ...item, target: null, buyZone: null, critical: null },
    }),
  );
  const gap = alerts.find((alert) => alert.type === "value_gap");
  assert.ok(gap);
  assert.equal(gap.referencePrice, 8100);
  assert.ok(gap.changePercent < -13 && gap.changePercent > -14);
  assert.match(gap.message, /below its Rolimons value of 8,100 R\$ \(demand: High, trend: Stable\)/);
});

test("projected items are left out of the value comparison", () => {
  const meta = { value: 8100, projected: true, demand: "Amazing", trend: "Raising" };
  const alerts = evaluate(
    context({
      snapshot: { ts: 1, price: 7000 },
      meta,
      item: { ...item, target: null, buyZone: null, critical: null },
    }),
  );
  assert.equal(
    alerts.find((alert) => alert.type === "value_gap"),
    undefined,
  );
});

test("every alert carries the projected flag, and the message warns about it", () => {
  const meta = { value: 8100, projected: true, demand: null, trend: null };
  const [alert] = evaluate(context({ snapshot: { ts: 1, price: 6490 }, meta }));
  assert.equal(alert.payload.projected, true);
  assert.match(formatAlert(alert, item), /flags this item as projected/);
});

test("a sale inside the buy zone is reported with the cheapest sale price", () => {
  const alerts = evaluate(
    context({
      snapshot: { ts: 1, price: 7900 },
      newSales: [
        { ts: 1, price: 6950 },
        { ts: 2, price: 6800 },
        { ts: 3, price: 7500 },
      ],
    }),
  );
  const sale = alerts.find((alert) => alert.type === "sale_in_zone");
  assert.ok(sale);
  assert.equal(sale.price, 6800, "the cheapest sale in the zone leads");
  assert.equal(sale.referencePrice, 7000, "compared against the buy zone");
  assert.equal(sale.payload.sales, 2);
  assert.match(sale.message, /2 copies of 8-Bit Tabby Cat just sold at 6,800 R\$/);
});

test("sales above the zone raise nothing", () => {
  const alerts = evaluate(context({ snapshot: { ts: 1, price: 7900 }, newSales: [{ ts: 1, price: 7800 }] }));
  assert.equal(
    alerts.find((alert) => alert.type === "sale_in_zone"),
    undefined,
  );
});
