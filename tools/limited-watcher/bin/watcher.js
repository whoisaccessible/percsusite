#!/usr/bin/env node
/**
 * Roblox Limited Watcher - command line interface.
 *
 * Monitoring and alerting only. Nothing in this tool buys, lists, trades or
 * automates anything on Roblox: it watches prices and tells you about them.
 */

import { parseArgs } from "node:util";
import { createRuntime } from "../src/app.js";
import { generateSeries } from "../src/sources/simulator.js";
import { AlertEngine } from "../src/alerts/engine.js";
import { buildItemAnalytics, rangeToMs } from "../src/analytics.js";
import { robux, percent, duration, LEVEL_EMOJI } from "../src/alerts/format.js";
import { log, setLogLevel } from "../src/logger.js";

const USAGE = `
Roblox Limited Watcher - price monitoring for manual Limited trading

Usage: watcher <command> [options]

Commands
  start                       collect on a schedule and serve the dashboard
  collect [--once]            run one collection round (or loop without the dashboard)
  add <assetId> [options]     add an item to the watchlist
  search <keyword>            look up asset ids by name (via Rolimons)
  list                        show the watchlist
  set <assetId> [options]     change thresholds
  remove <assetId>            remove an item and its history
  report <assetId>            price report: history, hourly profile, distribution
  alerts [--limit N]          recent alerts
  test-notify [--level L]     send a fake alert through every enabled channel
  test-call                   place a test phone call (phone layer only)
  demo [--days N]             fill the database with synthetic data for a test drive
  config                      print the effective configuration (secrets redacted)

Common options
  --config <path>             config file (default: ./config.json)
  --target <robux>            watch price
  --buy-zone <robux>          buy zone
  --critical <robux>          critical price
  --name <text>               item name
  --range <1h|6h|24h|7d|30d|all>
  --level <watch|interesting|buy_zone|critical>
  --log <debug|info|warn|error|silent>
  --no-server                 in 'start': collector only
  --no-collect                in 'start': dashboard only (useful with demo data)

Examples
  watcher add 1365767 --name "8-Bit Tabby Cat" --target 7300 --buy-zone 7000 --critical 6500
  watcher start
  watcher report 1365767 --range 7d
`;

const options = {
  config: { type: "string" },
  name: { type: "string" },
  target: { type: "string" },
  "buy-zone": { type: "string" },
  critical: { type: "string" },
  range: { type: "string" },
  level: { type: "string" },
  limit: { type: "string" },
  log: { type: "string" },
  days: { type: "string" },
  intraday: { type: "string" },
  interval: { type: "string" },
  once: { type: "boolean" },
  server: { type: "boolean", default: true },
  collect: { type: "boolean", default: true },
  help: { type: "boolean", short: "h" },
};

const { values, positionals } = parseArgs({ options, allowPositionals: true, strict: false });
const command = positionals[0] ?? "help";

if (values.log) setLogLevel(values.log);

const number = (value) => (value === undefined || value === "" ? null : Number(value));

async function main() {
  if (values.help || command === "help") {
    process.stdout.write(`${USAGE}\n`);
    return;
  }

  const runtime = createRuntime({ configPath: values.config ?? null });
  const { store, config, collector, source, notifier } = runtime;

  switch (command) {
    case "start": {
      if (values.server !== false) {
        const dashboard = runtime.createServer();
        await dashboard.listen();
        process.on("SIGINT", async () => {
          log.info("shutting down");
          collector.stop();
          await dashboard.close();
          runtime.store.close();
          process.exit(0);
        });
      }
      if (values.collect !== false) {
        log.info(`collecting every ${config.poll.intervalSeconds}s from source '${config.source.type}'`);
        collector.start();
      }
      await new Promise(() => {});
      break;
    }

    case "collect": {
      if (values.once) {
        await collector.collectAll();
        runtime.close();
      } else {
        collector.start();
        await new Promise(() => {});
      }
      break;
    }

    case "add": {
      const id = Number(positionals[1]);
      if (!id) throw new Error("usage: watcher add <assetId> --name <name> [--target N ...]");
      const item = store.upsertItem({
        id,
        name: values.name ?? `item-${id}`,
        target: number(values.target),
        buyZone: number(values["buy-zone"]),
        critical: number(values.critical),
      });
      process.stdout.write(
        `added ${item.name} (${item.id})\n` +
          `  watch price ${robux(item.target)} · buy zone ${robux(item.buyZone)} · critical ${robux(item.critical)}\n`,
      );
      runtime.close();
      break;
    }

    case "search": {
      const keyword = positionals.slice(1).join(" ");
      if (!keyword) throw new Error("usage: watcher search <keyword>");
      // Rolimons resolves names without a Roblox cookie, so prefer it.
      const finder = runtime.rolimons ?? source;
      const results = await finder.search(keyword);
      if (!results.length) process.stdout.write("no matches\n");
      for (const result of results) {
        const extra = [
          result.lowestPrice ? `lowest ${robux(result.lowestPrice)}` : null,
          result.rap ? `RAP ${robux(result.rap)}` : null,
          result.value ? `value ${robux(result.value)}` : null,
        ].filter(Boolean);
        process.stdout.write(
          `${String(result.id).padEnd(12)} ${result.name}` +
            (extra.length ? `  (${extra.join(" · ")})` : "") +
            "\n",
        );
      }
      runtime.close();
      break;
    }

    case "list": {
      const items = store.listItems();
      if (!items.length) process.stdout.write("watchlist is empty\n");
      for (const item of items) {
        const latest = store.latestSnapshot(item.id);
        const stats = store.getStats(item.id);
        process.stdout.write(
          `${item.enabled ? " " : "×"} ${String(item.id).padEnd(11)} ${item.name.padEnd(26)} ` +
            `now ${String(robux(latest?.price)).padStart(10)} · low ${String(robux(stats.lowest)).padStart(10)} · ` +
            `target ${robux(item.target)} / buy ${robux(item.buyZone)} / crit ${robux(item.critical)}\n`,
        );
      }
      runtime.close();
      break;
    }

    case "set": {
      const id = Number(positionals[1]);
      const patch = {};
      if (values.name !== undefined) patch.name = values.name;
      if (values.target !== undefined) patch.target = number(values.target);
      if (values["buy-zone"] !== undefined) patch.buyZone = number(values["buy-zone"]);
      if (values.critical !== undefined) patch.critical = number(values.critical);
      const item = store.updateItem(id, patch);
      if (!item) throw new Error(`no item with id ${id}`);
      process.stdout.write(
        `${item.name}: watch ${robux(item.target)} · buy ${robux(item.buyZone)} · critical ${robux(item.critical)}\n`,
      );
      runtime.close();
      break;
    }

    case "remove": {
      const id = Number(positionals[1]);
      process.stdout.write(store.deleteItem(id) ? `removed ${id}\n` : `no item with id ${id}\n`);
      runtime.close();
      break;
    }

    case "report": {
      const id = Number(positionals[1]);
      const item = store.getItem(id);
      if (!item) throw new Error(`no item with id ${id}`);
      printReport(buildItemAnalytics(store, item, { range: values.range ?? "7d" }));
      runtime.close();
      break;
    }

    case "alerts": {
      const alerts = store.recentAlerts({ limit: Number(values.limit ?? 20) });
      if (!alerts.length) process.stdout.write("no alerts yet\n");
      for (const alert of alerts.reverse()) {
        const stamp = new Date(alert.ts).toISOString().replace("T", " ").slice(0, 16);
        process.stdout.write(
          `${stamp}  ${alert.title ?? `${LEVEL_EMOJI[alert.level] ?? ""} ${alert.type}`}\n`,
        );
      }
      runtime.close();
      break;
    }

    case "test-notify": {
      const item = store.listItems()[0] ?? { id: 0, name: "Test item" };
      const level = values.level ?? "critical";
      const alert = store.insertAlert({
        itemId: item.id,
        level,
        type: "test",
        price: 6950,
        referencePrice: 7000,
        changePercent: -0.7,
        title: `${LEVEL_EMOJI[level]} test alert`,
        message: `${LEVEL_EMOJI[level]} ${item.name}\nTest alert from limited-watcher.`,
        payload: {},
      });
      const deliveries = await notifier.dispatch(alert, item);
      for (const delivery of deliveries) {
        process.stdout.write(`${delivery.channel.padEnd(8)} ${delivery.status} ${delivery.detail ?? ""}\n`);
      }
      if (!deliveries.length) process.stdout.write("no channel is enabled for this level\n");
      runtime.close();
      break;
    }

    case "test-call": {
      const phone = notifier.channels.phone;
      if (!phone.configured()) {
        throw new Error(
          "phone provider is not configured - set notifications.phone in config.json " +
            "or the TWILIO_* / ALERT_PHONE_TO environment variables",
        );
      }
      const result = await phone.test();
      process.stdout.write(`call requested: ${JSON.stringify(result)}\n`);
      runtime.close();
      break;
    }

    case "demo": {
      await seedDemo(runtime, {
        days: Number(values.days ?? 14),
        intraday: values.intraday === undefined ? 0.008 : Number(values.intraday),
        intervalMinutes: Number(values.interval ?? 10),
      });
      runtime.close();
      break;
    }

    case "config": {
      process.stdout.write(`${JSON.stringify(redact(config), null, 2)}\n`);
      runtime.close();
      break;
    }

    default:
      process.stderr.write(`unknown command: ${command}\n${USAGE}\n`);
      process.exitCode = 1;
      runtime.close();
  }
}

/** Fill an empty database with synthetic history so the dashboard has data. */
async function seedDemo(runtime, { days, intraday, intervalMinutes }) {
  const { store, config } = runtime;
  const demoItems = [
    {
      id: 1365767,
      name: "8-Bit Tabby Cat",
      base: 7900,
      target: 7300,
      buyZone: 7000,
      critical: 6500,
      meta: { value: 8100, rap: 7353, demand: "High", trend: "Stable", rare: true, acronym: "8BIT" },
    },
    {
      id: 1285307,
      name: "Fall Fairy",
      base: 4200,
      target: 3900,
      buyZone: 3700,
      critical: 3400,
      meta: { value: 4000, rap: 4150, demand: "Low", trend: "Lowering", projected: true },
    },
    {
      id: 1272714,
      name: "Black Iron Commando",
      base: 22000,
      target: 20500,
      buyZone: 19500,
      critical: 18000,
      meta: { value: 23500, rap: 21800, demand: "Amazing", trend: "Raising", rare: true, hyped: true },
    },
    {
      id: 1031429,
      name: "Pinstripe Fedora",
      base: 15500,
      target: 14500,
      buyZone: 13800,
      critical: 12500,
      meta: { value: 15000, rap: 14900, demand: "Normal", trend: "Stable" },
    },
  ];
  const engine = new AlertEngine({ store, config });

  for (const demo of demoItems) {
    const item = store.upsertItem(demo);
    // Stand-in for the Rolimons layer, which the simulator source does not call.
    if (demo.meta) store.upsertItemMeta(item.id, demo.meta, "simulator");
    const series = generateSeries({
      base: demo.base,
      days,
      intervalMinutes,
      intradayAmplitude: intraday,
      seed: demo.id,
    });
    let previous = null;
    for (const point of series) {
      const statsBefore = store.getStats(item.id);
      const stored = store.insertSnapshot(item.id, point);
      if (point.listings?.length) store.syncListings(item.id, stored.ts, point.listings);
      engine.run({ item, snapshot: { ...point, ...stored }, statsBefore, previous });
      previous = { ts: stored.ts, price: point.price };
    }
    // Synthetic sales, as the Rolimons activity feed would have reported them.
    // RAP is the mean of the last 10 sales, so each sale nudges it by a tenth
    // of the gap - the same mechanic the sale price is recovered from.
    let rap = demo.meta?.rap ?? demo.base;
    const sales = series
      .filter((_point, index) => index % 7 === 3)
      .map((point, index) => {
        const price = Math.round(point.price * (1 + (index % 5) * 0.004));
        const oldRap = rap;
        rap = Math.round(oldRap + (price - oldRap) / 10);
        return { ts: point.ts, price, oldRap, newRap: rap, uaid: `demo-${demo.id}-${index}` };
      });
    store.insertSales(item.id, sales, "simulator");

    const stats = store.getStats(item.id);
    process.stdout.write(
      `seeded ${item.name}: ${series.length} snapshots, ${sales.length} sales, ` +
        `low ${robux(stats.lowest)}, high ${robux(stats.highest)}\n`,
    );
  }
  process.stdout.write(
    `\nDemo data is synthetic (intraday amplitude ${intraday}). ` +
      `Run \`watcher start --no-collect\` to browse it, and delete ${config.dbPath} before going live.\n`,
  );
}

/** @param {ReturnType<import("../src/analytics.js").buildItemAnalytics>} analytics */
function printReport(analytics) {
  const { item, latest, stats, window24h, changes, hourly, distribution, velocity, meta } = analytics;
  const line = "─".repeat(52);
  const out = [];
  out.push(line);
  out.push(`  ${item.name}  (${item.id})`);
  out.push(line);
  out.push(`  Current       ${robux(latest?.price)}`);
  out.push(`  RAP           ${robux(latest?.rap)}`);
  if (meta) {
    const flags = [meta.projected && "PROJECTED", meta.rare && "rare", meta.hyped && "hyped"]
      .filter(Boolean)
      .join(" · ");
    out.push(`  Value         ${robux(meta.value)}${flags ? `   [${flags}]` : ""}`);
    if (analytics.valueGap) out.push(`  vs value      ${percent(analytics.valueGap.percent)}`);
    out.push(`  Demand/Trend  ${meta.demand ?? "—"} / ${meta.trend ?? "—"}`);
  }
  out.push(
    `  Lowest        ${robux(stats.lowest)}${stats.lowestAt ? `   (${new Date(stats.lowestAt).toLocaleString()})` : ""}`,
  );
  out.push(`  Highest       ${robux(stats.highest)}`);
  out.push(`  24h high      ${robux(window24h.high)}`);
  out.push(`  24h low       ${robux(window24h.low)}`);
  out.push(`  24h average   ${robux(window24h.average)}`);
  out.push("");
  out.push(`  Target        ${robux(item.target)}`);
  out.push(`  Buy zone      ${robux(item.buyZone)}`);
  out.push(`  Critical      ${robux(item.critical)}`);
  out.push("");
  out.push(
    `  Change        1h ${changes["1h"] ? percent(changes["1h"].percent) : "—"} · ` +
      `24h ${changes["24h"] ? percent(changes["24h"].percent) : "—"} · ` +
      `7d ${changes["7d"] ? percent(changes["7d"].percent) : "—"}`,
  );
  out.push(`  Snapshots     ${stats.samples} (range ${analytics.range}: ${analytics.samples})`);
  out.push("");
  out.push("  Average price by hour");
  const withData = hourly.hours.filter((hour) => hour.samples > 0);
  const extreme = Math.max(1, ...withData.map((hour) => Math.abs(hour.deviationPercent ?? 0)));
  for (const hour of withData) {
    const width = Math.round((Math.abs(hour.deviationPercent ?? 0) / extreme) * 24);
    const bar = (hour.deviationPercent ?? 0) < 0 ? "▁".repeat(width) : "█".repeat(width);
    out.push(
      `  ${String(hour.hour).padStart(2, "0")}:00  ${String(robux(hour.averagePrice)).padStart(10)}  ` +
        `${(hour.deviationPercent ?? 0).toFixed(2).padStart(6)}%  ${bar}`,
    );
  }
  out.push("");
  out.push(`  ${hourly.summary}`);
  out.push("");
  out.push("  Price distribution");
  const maxCount = Math.max(1, ...distribution.buckets.map((bucket) => bucket.count));
  for (const bucket of distribution.buckets) {
    const bar = "█".repeat(Math.round((bucket.count / maxCount) * 30));
    out.push(
      `  ${String(bucket.from).padStart(7)}–${String(bucket.to).padEnd(7)} ${bar} ${(bucket.share * 100).toFixed(1)}%`,
    );
  }
  out.push("");
  const sales24h = analytics.saleVelocity?.["24h"];
  const sales7d = analytics.saleVelocity?.["7d"];
  if (sales24h?.count || sales7d?.count) {
    out.push("  Observed sales (Rolimons)");
    out.push(`  last 24h             ${sales24h.count} sales, median ${robux(sales24h.medianPrice)}`);
    out.push(`  last 7d              ${sales7d.count} sales, ${sales7d.inZone} inside your zone`);
    for (const sale of (analytics.sales ?? []).slice(0, 5)) {
      out.push(`    ${new Date(sale.ts).toLocaleString()}  ${robux(sale.price)}`);
    }
    out.push("");
  }
  out.push("  Market velocity");
  if (velocity.observed) {
    out.push(`  listings gone (7d)   ${velocity.observed}`);
    out.push(
      `  median on market     ${velocity.medianLifetimeMs ? duration(velocity.medianLifetimeMs) : "—"}`,
    );
    out.push(`  fastest              ${velocity.fastestMs ? duration(velocity.fastestMs) : "—"}`);
    out.push(`  per hour             ${velocity.perHour}`);
  } else {
    out.push("  no listing disappearances recorded (needs order book access)");
  }
  out.push(line);
  process.stdout.write(`${out.join("\n")}\n`);
}

function redact(config) {
  const clone = JSON.parse(JSON.stringify(config));
  const mask = (value) => (value ? "***redacted***" : value);
  clone.source.cookie = mask(clone.source.cookie);
  clone.notifications.phone.twilio.authToken = mask(clone.notifications.phone.twilio.authToken);
  clone.notifications.phone.twilio.accountSid = mask(clone.notifications.phone.twilio.accountSid);
  clone.notifications.push.pushover.token = mask(clone.notifications.push.pushover.token);
  clone.notifications.push.ntfy.token = mask(clone.notifications.push.ntfy.token);
  clone.server.token = mask(clone.server.token);
  return clone;
}

main().catch((error) => {
  log.error(error.message);
  process.exitCode = 1;
});
