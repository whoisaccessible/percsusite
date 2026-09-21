/**
 * Local dashboard server: a small JSON API plus the static dashboard.
 *
 * Binds to 127.0.0.1 by default. Set `server.token` (or WATCHER_TOKEN) if you
 * expose it anywhere else; every request then needs ?token= or X-Watcher-Token.
 */

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { ROOT } from "./config.js";
import { buildItemAnalytics, rangeToMs } from "./analytics.js";
import { log } from "./logger.js";

const WEB_DIR = resolve(ROOT, "web");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".json": "application/json; charset=utf-8",
};

function sendJson(response, status, body) {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload),
    "Cache-Control": "no-store",
  });
  response.end(payload);
}

async function readBody(request, limitBytes = 1_000_000) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limitBytes) throw new Error("request body too large");
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new Error("invalid JSON body");
  }
}

/** Everything the dashboard needs for the watchlist overview. */
function buildState(store, config) {
  const now = Date.now();
  const items = store.listItems().map((item) => {
    const latest = store.latestSnapshot(item.id);
    const stats = store.getStats(item.id);
    const day = store.window(item.id, now - 24 * 3600_000, now);
    const meta = store.getItemMeta(item.id);
    return {
      ...item,
      latest,
      stats,
      meta,
      window24h: day,
      listings: store.latestListings(item.id, 10),
      lastSale: store.salesSince(item.id, 0, 1)[0] ?? null,
      sales24h: store.salesWindow(item.id, now - 24 * 3600_000, now),
      zone: currentZone(item, latest?.price ?? null),
    };
  });
  return {
    ts: now,
    items,
    alerts: store.recentAlerts({ limit: 30 }),
    phone: {
      enabled: config.notifications.phone.enabled,
      provider: config.notifications.phone.provider,
      minLevel: config.notifications.phone.minLevel,
      callsToday: store.countNotifications("phone", now - 24 * 3600_000),
      maxCallsPerDay: config.notifications.phone.maxCallsPerDay,
      lastCall: store.lastNotification("phone")?.ts ?? null,
    },
    poll: { intervalSeconds: config.poll.intervalSeconds, source: config.source.type },
    rolimons: {
      enabled: Boolean(config.rolimons?.enabled),
      trackSales: config.rolimons?.trackSales !== false,
    },
  };
}

/** @param {any} item @param {number|null} price */
function currentZone(item, price) {
  if (price === null) return null;
  if (item.critical !== null && price <= item.critical) return "critical";
  if (item.buyZone !== null && price <= item.buyZone) return "buy_zone";
  if (item.target !== null && price <= item.target) return "target";
  return "above";
}

/**
 * @param {{store:any, config:any, collector?:any, notifier?:any}} options
 */
export function createDashboardServer({ store, config, collector, notifier }) {
  /** @type {Set<import("node:http").ServerResponse>} */
  const streams = new Set();

  function broadcast(event, data) {
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const stream of streams) stream.write(payload);
  }

  collector?.on("snapshot", ({ item, snapshot }) =>
    broadcast("snapshot", { itemId: item.id, price: snapshot.price, ts: snapshot.ts }),
  );
  collector?.on("alert", ({ item, alert }) =>
    broadcast("alert", { item: { id: item.id, name: item.name }, alert }),
  );

  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);

    if (config.server.token) {
      const provided = url.searchParams.get("token") ?? request.headers["x-watcher-token"];
      if (provided !== config.server.token) {
        sendJson(response, 401, { error: "unauthorised" });
        return;
      }
    }

    try {
      if (url.pathname.startsWith("/api/")) {
        await handleApi(request, response, url);
        return;
      }
      await serveStatic(url.pathname, response);
    } catch (error) {
      log.error(`request ${request.method} ${url.pathname} failed: ${error.message}`);
      sendJson(response, 500, { error: error.message });
    }
  });

  async function handleApi(request, response, url) {
    const { pathname } = url;
    const method = request.method ?? "GET";

    if (pathname === "/api/state" && method === "GET") {
      sendJson(response, 200, buildState(store, config));
      return;
    }

    if (pathname === "/api/alerts" && method === "GET") {
      const limit = Math.min(Number(url.searchParams.get("limit") ?? 50), 500);
      const itemId = url.searchParams.get("itemId");
      sendJson(response, 200, {
        alerts: store.recentAlerts({ limit, itemId: itemId ? Number(itemId) : undefined }),
      });
      return;
    }

    if (pathname === "/api/items" && method === "POST") {
      const body = await readBody(request);
      if (!body.id || !body.name) {
        sendJson(response, 400, { error: "id and name are required" });
        return;
      }
      const item = store.upsertItem({
        id: Number(body.id),
        name: String(body.name),
        target: body.target ?? null,
        buyZone: body.buyZone ?? null,
        critical: body.critical ?? null,
      });
      sendJson(response, 201, { item });
      return;
    }

    const itemMatch = pathname.match(/^\/api\/items\/(\d+)(?:\/(\w+))?$/);
    if (itemMatch) {
      const itemId = Number(itemMatch[1]);
      const sub = itemMatch[2];
      const item = store.getItem(itemId);
      if (!item) {
        sendJson(response, 404, { error: "unknown item" });
        return;
      }

      if (!sub && (method === "PATCH" || method === "PUT")) {
        const body = await readBody(request);
        const patch = {};
        for (const key of ["name", "target", "buyZone", "critical", "enabled"]) {
          if (key in body) patch[key] = body[key];
        }
        sendJson(response, 200, { item: store.updateItem(itemId, patch) });
        return;
      }
      if (!sub && method === "DELETE") {
        sendJson(response, 200, { deleted: store.deleteItem(itemId) });
        return;
      }
      if (sub === "history" && method === "GET") {
        const range = url.searchParams.get("range") ?? "24h";
        const windowMs = rangeToMs(range);
        const since = windowMs === Number.MAX_SAFE_INTEGER ? 0 : Date.now() - windowMs;
        sendJson(response, 200, { range, snapshots: store.history(itemId, since) });
        return;
      }
      if (sub === "sales" && method === "GET") {
        const range = url.searchParams.get("range") ?? "7d";
        const windowMs = rangeToMs(range);
        const since = windowMs === Number.MAX_SAFE_INTEGER ? 0 : Date.now() - windowMs;
        const limit = Math.min(Number(url.searchParams.get("limit") ?? 100), 500);
        sendJson(response, 200, { range, sales: store.salesSince(itemId, since, limit) });
        return;
      }
      if (sub === "analytics" && method === "GET") {
        const range = url.searchParams.get("range") ?? "7d";
        const offsetParam = url.searchParams.get("offsetMinutes");
        sendJson(
          response,
          200,
          buildItemAnalytics(store, item, {
            range,
            offsetMinutes: offsetParam === null ? undefined : Number(offsetParam),
          }),
        );
        return;
      }
    }

    if (pathname === "/api/collect" && method === "POST") {
      if (!collector) {
        sendJson(response, 503, { error: "collector is not running in this process" });
        return;
      }
      const results = await collector.collectAll();
      sendJson(response, 200, {
        collected: results.map(({ item, snapshot, alerts }) => ({
          itemId: item.id,
          price: snapshot.price,
          alerts: alerts.length,
        })),
      });
      return;
    }

    if (pathname === "/api/test-notification" && method === "POST") {
      if (!notifier) {
        sendJson(response, 503, { error: "notifier unavailable" });
        return;
      }
      const body = await readBody(request);
      const level = body.level ?? "critical";
      const item = store.listItems()[0] ?? { id: 0, name: "Test item" };
      const alert = {
        id: null,
        itemId: item.id,
        ts: Date.now(),
        level,
        type: "test",
        price: 1234,
        referencePrice: 2000,
        changePercent: -38.3,
        title: "Test alert",
        message: "Test alert from the Limited Watcher dashboard.",
        payload: {},
      };
      const deliveries = await notifier.dispatch(alert, item);
      sendJson(response, 200, { deliveries });
      return;
    }

    if (pathname === "/api/events" && method === "GET") {
      response.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      });
      response.write(`event: hello\ndata: ${JSON.stringify({ ts: Date.now() })}\n\n`);
      streams.add(response);
      const keepAlive = setInterval(() => response.write(": ping\n\n"), 25000);
      keepAlive.unref?.();
      request.on("close", () => {
        clearInterval(keepAlive);
        streams.delete(response);
      });
      return;
    }

    sendJson(response, 404, { error: "unknown endpoint" });
  }

  async function serveStatic(pathname, response) {
    const relative = pathname === "/" ? "index.html" : normalize(pathname).replace(/^(\.\.[/\\])+/, "");
    const filePath = join(WEB_DIR, relative);
    if (!filePath.startsWith(WEB_DIR)) {
      sendJson(response, 403, { error: "forbidden" });
      return;
    }
    try {
      const file = await readFile(filePath);
      response.writeHead(200, { "Content-Type": MIME[extname(filePath)] ?? "application/octet-stream" });
      response.end(file);
    } catch {
      sendJson(response, 404, { error: "not found" });
    }
  }

  return {
    server,
    broadcast,
    listen() {
      return new Promise((resolvePromise) => {
        server.listen(config.server.port, config.server.host, () => {
          log.info(`dashboard on http://${config.server.host}:${config.server.port}`);
          resolvePromise(server);
        });
      });
    },
    close() {
      for (const stream of streams) stream.end();
      streams.clear();
      return new Promise((resolvePromise) => server.close(() => resolvePromise(undefined)));
    },
  };
}
