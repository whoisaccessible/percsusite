/**
 * SQLite storage. Uses the built-in node:sqlite module (Node >= 22.5) so the
 * tool stays dependency free.
 *
 * Everything the watcher knows lives here: the watchlist, every price snapshot
 * it has taken, the cheapest listings per snapshot, listing lifetimes (for
 * market velocity), per-item highs and lows, and the alert/notification log.
 *
 * Timestamps are milliseconds since the epoch, stored as INTEGER.
 */

import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

/** node:sqlite prints an experimental warning on import; it is expected here. */
function loadSqlite() {
  const original = process.emitWarning;
  process.emitWarning = (warning, ...rest) => {
    const text = typeof warning === "string" ? warning : (warning?.message ?? "");
    const type = typeof rest[0] === "string" ? rest[0] : rest[0]?.type;
    if (type === "ExperimentalWarning" && /SQLite/i.test(text)) return;
    return original.call(process, warning, ...rest);
  };
  try {
    return require("node:sqlite");
  } finally {
    process.emitWarning = original;
  }
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  collectible_item_id TEXT,
  image_url TEXT,
  target INTEGER,
  buy_zone INTEGER,
  critical INTEGER,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  ts INTEGER NOT NULL,
  price INTEGER,
  rap INTEGER,
  listing_count INTEGER,
  sales_total INTEGER,
  source TEXT
);
CREATE INDEX IF NOT EXISTS idx_snapshots_item_ts ON snapshots(item_id, ts);

CREATE TABLE IF NOT EXISTS listings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  snapshot_id INTEGER NOT NULL REFERENCES snapshots(id) ON DELETE CASCADE,
  item_id INTEGER NOT NULL,
  ts INTEGER NOT NULL,
  rank INTEGER NOT NULL,
  price INTEGER NOT NULL,
  listing_key TEXT,
  seller_id INTEGER,
  seller_name TEXT
);
CREATE INDEX IF NOT EXISTS idx_listings_item_ts ON listings(item_id, ts);

-- One row per listing the watcher has ever seen near the bottom of the book.
-- When a row stops showing up it is either sold or delisted; the lifetime is
-- what "market velocity" is computed from.
CREATE TABLE IF NOT EXISTS listing_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL,
  listing_key TEXT NOT NULL,
  price INTEGER NOT NULL,
  first_seen INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  vanished_at INTEGER,
  lifetime_ms INTEGER,
  UNIQUE(item_id, listing_key, price)
);
CREATE INDEX IF NOT EXISTS idx_listing_events_item ON listing_events(item_id, vanished_at);

CREATE TABLE IF NOT EXISTS item_stats (
  item_id INTEGER PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
  lowest INTEGER,
  lowest_at INTEGER,
  previous_lowest INTEGER,
  highest INTEGER,
  highest_at INTEGER,
  first_seen INTEGER,
  last_seen INTEGER,
  samples INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL,
  ts INTEGER NOT NULL,
  level TEXT NOT NULL,
  type TEXT NOT NULL,
  price INTEGER,
  reference_price INTEGER,
  change_percent REAL,
  title TEXT,
  message TEXT,
  payload TEXT
);
CREATE INDEX IF NOT EXISTS idx_alerts_item_ts ON alerts(item_id, ts);
CREATE INDEX IF NOT EXISTS idx_alerts_type_ts ON alerts(item_id, type, ts);

-- Sales observed through Rolimons' activity feed. One row per sale; the
-- Rolimons user asset id plus the timestamp keeps re-polls idempotent.
CREATE TABLE IF NOT EXISTS sales (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL,
  ts INTEGER NOT NULL,
  price INTEGER NOT NULL,
  old_rap INTEGER,
  new_rap INTEGER,
  uaid TEXT,
  source TEXT,
  UNIQUE(item_id, uaid, ts)
);
CREATE INDEX IF NOT EXISTS idx_sales_item_ts ON sales(item_id, ts);

-- Community valuation from Rolimons: value, demand, trend and the flags.
CREATE TABLE IF NOT EXISTS item_meta (
  item_id INTEGER PRIMARY KEY,
  value INTEGER,
  default_value INTEGER,
  rap INTEGER,
  demand TEXT,
  trend TEXT,
  projected INTEGER NOT NULL DEFAULT 0,
  hyped INTEGER NOT NULL DEFAULT 0,
  rare INTEGER NOT NULL DEFAULT 0,
  acronym TEXT,
  source TEXT,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  alert_id INTEGER REFERENCES alerts(id) ON DELETE CASCADE,
  ts INTEGER NOT NULL,
  channel TEXT NOT NULL,
  status TEXT NOT NULL,
  detail TEXT
);
CREATE INDEX IF NOT EXISTS idx_notifications_channel_ts ON notifications(channel, ts);
`;

export class Store {
  /** @param {string} path filesystem path, or ":memory:" for tests */
  constructor(path) {
    const { DatabaseSync } = loadSqlite();
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.path = path;
    this.db = new DatabaseSync(path);
    this.db.exec("PRAGMA journal_mode = WAL");
    this.db.exec("PRAGMA foreign_keys = ON");
    this.db.exec(SCHEMA);
    this.db
      .prepare(
        "INSERT INTO meta(key, value) VALUES('schema_version', '2') " +
          "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      )
      .run();
  }

  close() {
    this.db.close();
  }

  // ---------------------------------------------------------------- items

  /**
   * @param {{id:number,name:string,target?:number|null,buyZone?:number|null,
   *          critical?:number|null,collectibleItemId?:string|null,
   *          imageUrl?:string|null,enabled?:boolean}} item
   */
  upsertItem(item) {
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO items (id, name, collectible_item_id, image_url, target, buy_zone, critical, enabled, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           collectible_item_id = COALESCE(excluded.collectible_item_id, items.collectible_item_id),
           image_url = COALESCE(excluded.image_url, items.image_url),
           target = COALESCE(excluded.target, items.target),
           buy_zone = COALESCE(excluded.buy_zone, items.buy_zone),
           critical = COALESCE(excluded.critical, items.critical),
           enabled = excluded.enabled,
           updated_at = excluded.updated_at`,
      )
      .run(
        item.id,
        item.name,
        item.collectibleItemId ?? null,
        item.imageUrl ?? null,
        item.target ?? null,
        item.buyZone ?? null,
        item.critical ?? null,
        item.enabled === false ? 0 : 1,
        now,
        now,
      );
    this.db.prepare("INSERT INTO item_stats (item_id) VALUES (?) ON CONFLICT DO NOTHING").run(item.id);
    return this.getItem(item.id);
  }

  /** @param {number} id @param {Record<string, any>} patch */
  updateItem(id, patch) {
    const columns = {
      name: "name",
      target: "target",
      buyZone: "buy_zone",
      critical: "critical",
      enabled: "enabled",
      imageUrl: "image_url",
      collectibleItemId: "collectible_item_id",
    };
    const sets = [];
    const values = [];
    for (const [key, column] of Object.entries(columns)) {
      if (!(key in patch)) continue;
      sets.push(`${column} = ?`);
      const value = patch[key];
      values.push(key === "enabled" ? (value ? 1 : 0) : value === "" ? null : value);
    }
    if (!sets.length) return this.getItem(id);
    sets.push("updated_at = ?");
    values.push(Date.now(), id);
    this.db.prepare(`UPDATE items SET ${sets.join(", ")} WHERE id = ?`).run(...values);
    return this.getItem(id);
  }

  /** @param {number} id */
  getItem(id) {
    const row = this.db.prepare("SELECT * FROM items WHERE id = ?").get(id);
    return row ? toItem(row) : null;
  }

  /** @param {{enabledOnly?: boolean}} [options] */
  listItems(options = {}) {
    const sql = options.enabledOnly
      ? "SELECT * FROM items WHERE enabled = 1 ORDER BY name"
      : "SELECT * FROM items ORDER BY name";
    return this.db.prepare(sql).all().map(toItem);
  }

  /** @param {number} id */
  deleteItem(id) {
    this.db.prepare("DELETE FROM listings WHERE item_id = ?").run(id);
    this.db.prepare("DELETE FROM listing_events WHERE item_id = ?").run(id);
    this.db.prepare("DELETE FROM alerts WHERE item_id = ?").run(id);
    this.db.prepare("DELETE FROM sales WHERE item_id = ?").run(id);
    this.db.prepare("DELETE FROM item_meta WHERE item_id = ?").run(id);
    const result = this.db.prepare("DELETE FROM items WHERE id = ?").run(id);
    return result.changes > 0;
  }

  // ------------------------------------------------------------ snapshots

  /**
   * Stores a snapshot and folds it into the item's running highs and lows.
   * @param {number} itemId
   * @param {{ts?:number, price:number|null, rap?:number|null,
   *          listingCount?:number|null, salesTotal?:number|null,
   *          source?:string, listings?:Array<any>}} snapshot
   */
  insertSnapshot(itemId, snapshot) {
    const ts = snapshot.ts ?? Date.now();
    const info = this.db
      .prepare(
        `INSERT INTO snapshots (item_id, ts, price, rap, listing_count, sales_total, source)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        itemId,
        ts,
        snapshot.price ?? null,
        snapshot.rap ?? null,
        snapshot.listingCount ?? null,
        snapshot.salesTotal ?? null,
        snapshot.source ?? null,
      );
    const snapshotId = Number(info.lastInsertRowid);
    if (snapshot.listings?.length) this.insertListings(itemId, snapshotId, ts, snapshot.listings);
    this.#foldStats(itemId, ts, snapshot.price ?? null);
    return { id: snapshotId, ts };
  }

  #foldStats(itemId, ts, price) {
    this.db.prepare("INSERT INTO item_stats (item_id) VALUES (?) ON CONFLICT DO NOTHING").run(itemId);
    const stats = this.getStats(itemId);
    const next = {
      lowest: stats.lowest,
      lowestAt: stats.lowestAt,
      previousLowest: stats.previousLowest,
      highest: stats.highest,
      highestAt: stats.highestAt,
      firstSeen: stats.firstSeen ?? ts,
      lastSeen: ts,
      samples: stats.samples + (price === null ? 0 : 1),
    };
    if (price !== null) {
      if (next.lowest === null || price < next.lowest) {
        next.previousLowest = next.lowest;
        next.lowest = price;
        next.lowestAt = ts;
      }
      if (next.highest === null || price > next.highest) {
        next.highest = price;
        next.highestAt = ts;
      }
    }
    this.db
      .prepare(
        `UPDATE item_stats SET lowest = ?, lowest_at = ?, previous_lowest = ?, highest = ?,
           highest_at = ?, first_seen = ?, last_seen = ?, samples = ? WHERE item_id = ?`,
      )
      .run(
        next.lowest,
        next.lowestAt,
        next.previousLowest,
        next.highest,
        next.highestAt,
        next.firstSeen,
        next.lastSeen,
        next.samples,
        itemId,
      );
  }

  insertListings(itemId, snapshotId, ts, listings) {
    const insert = this.db.prepare(
      `INSERT INTO listings (snapshot_id, item_id, ts, rank, price, listing_key, seller_id, seller_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    listings.forEach((listing, index) => {
      insert.run(
        snapshotId,
        itemId,
        ts,
        index + 1,
        listing.price,
        listing.key ?? null,
        listing.sellerId ?? null,
        listing.sellerName ?? null,
      );
    });
  }

  /** @param {number} itemId */
  latestSnapshot(itemId) {
    const row = this.db
      .prepare("SELECT * FROM snapshots WHERE item_id = ? ORDER BY ts DESC LIMIT 1")
      .get(itemId);
    return row ? toSnapshot(row) : null;
  }

  /** @param {number} itemId @param {number} sinceMs @param {number} [limit] */
  history(itemId, sinceMs, limit = 5000) {
    return this.db
      .prepare(
        `SELECT * FROM (
           SELECT * FROM snapshots WHERE item_id = ? AND ts >= ? ORDER BY ts DESC LIMIT ?
         ) ORDER BY ts ASC`,
      )
      .all(itemId, sinceMs, limit)
      .map(toSnapshot);
  }

  /** Aggregate over a window: min / max / average / sample count. */
  window(itemId, sinceMs, untilMs = Date.now()) {
    const row = this.db
      .prepare(
        `SELECT MIN(price) AS low, MAX(price) AS high, AVG(price) AS avg, COUNT(price) AS samples
         FROM snapshots WHERE item_id = ? AND ts >= ? AND ts <= ? AND price IS NOT NULL`,
      )
      .get(itemId, sinceMs, untilMs);
    return {
      low: row?.low ?? null,
      high: row?.high ?? null,
      average: row?.avg ?? null,
      samples: row?.samples ?? 0,
    };
  }

  /** The oldest snapshot inside a window - the reference point for rapid drops. */
  firstSnapshotSince(itemId, sinceMs) {
    const row = this.db
      .prepare(
        "SELECT * FROM snapshots WHERE item_id = ? AND ts >= ? AND price IS NOT NULL ORDER BY ts ASC LIMIT 1",
      )
      .get(itemId, sinceMs);
    return row ? toSnapshot(row) : null;
  }

  /** The cheapest listings from the most recent snapshot that had any. */
  latestListings(itemId, limit = 10) {
    const row = this.db
      .prepare("SELECT snapshot_id FROM listings WHERE item_id = ? ORDER BY ts DESC LIMIT 1")
      .get(itemId);
    if (!row) return [];
    return this.db
      .prepare("SELECT * FROM listings WHERE snapshot_id = ? ORDER BY rank ASC LIMIT ?")
      .all(row.snapshot_id, limit)
      .map((listing) => ({
        rank: listing.rank,
        price: listing.price,
        key: listing.listing_key,
        sellerId: listing.seller_id,
        sellerName: listing.seller_name,
        ts: listing.ts,
      }));
  }

  /**
   * Folds the current order book into listing_events and closes out listings
   * that are no longer there. Returns the ones that vanished this round.
   * @param {number} itemId @param {number} ts
   * @param {Array<{key?:string|null, price:number}>} listings
   */
  syncListings(itemId, ts, listings) {
    const keyed = listings.filter((listing) => listing.key);
    const open = this.db
      .prepare("SELECT * FROM listing_events WHERE item_id = ? AND vanished_at IS NULL")
      .all(itemId);
    const seen = new Set(keyed.map((listing) => `${listing.key}:${listing.price}`));

    for (const listing of keyed) {
      this.db
        .prepare(
          `INSERT INTO listing_events (item_id, listing_key, price, first_seen, last_seen)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(item_id, listing_key, price) DO UPDATE SET
             last_seen = excluded.last_seen,
             vanished_at = NULL,
             lifetime_ms = NULL`,
        )
        .run(itemId, listing.key, listing.price, ts, ts);
    }

    // Only close listings that were inside the depth we actually observed: a
    // listing can drop out of the top N because cheaper ones appeared, which is
    // not the same as being sold.
    const deepest = keyed.length ? Math.max(...keyed.map((listing) => listing.price)) : null;
    const vanished = [];
    for (const row of open) {
      if (seen.has(`${row.listing_key}:${row.price}`)) continue;
      if (deepest !== null && row.price > deepest) continue;
      const lifetime = ts - row.first_seen;
      this.db
        .prepare("UPDATE listing_events SET vanished_at = ?, lifetime_ms = ? WHERE id = ?")
        .run(ts, lifetime, row.id);
      vanished.push({
        listingKey: row.listing_key,
        price: row.price,
        firstSeen: row.first_seen,
        lastSeen: row.last_seen,
        vanishedAt: ts,
        lifetimeMs: lifetime,
      });
    }
    return vanished;
  }

  /** @param {number} itemId @param {number} sinceMs */
  vanishedListings(itemId, sinceMs) {
    return this.db
      .prepare(
        `SELECT * FROM listing_events WHERE item_id = ? AND vanished_at IS NOT NULL AND vanished_at >= ?
         ORDER BY vanished_at DESC`,
      )
      .all(itemId, sinceMs)
      .map((row) => ({
        listingKey: row.listing_key,
        price: row.price,
        firstSeen: row.first_seen,
        vanishedAt: row.vanished_at,
        lifetimeMs: row.lifetime_ms,
      }));
  }

  // --------------------------------------------------------------- sales

  /**
   * Store observed sales. Already-known sales are ignored, so the caller can
   * hand over the whole feed every round; only the new ones come back.
   * @param {number} itemId
   * @param {Array<{ts:number, price:number, oldRap?:number|null,
   *                newRap?:number|null, uaid?:string|number|null}>} sales
   * @param {string} [source]
   */
  insertSales(itemId, sales, source = "rolimons") {
    const insert = this.db.prepare(
      `INSERT OR IGNORE INTO sales (item_id, ts, price, old_rap, new_rap, uaid, source)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    const inserted = [];
    for (const sale of sales) {
      const result = insert.run(
        itemId,
        sale.ts,
        sale.price,
        sale.oldRap ?? null,
        sale.newRap ?? null,
        sale.uaid === null || sale.uaid === undefined ? null : String(sale.uaid),
        source,
      );
      if (result.changes > 0) inserted.push(sale);
    }
    return inserted;
  }

  /** @param {number} itemId @param {number} sinceMs */
  salesSince(itemId, sinceMs, limit = 200) {
    return this.db
      .prepare(`SELECT * FROM sales WHERE item_id = ? AND ts >= ? ORDER BY ts DESC LIMIT ?`)
      .all(itemId, sinceMs, limit)
      .map((row) => ({
        id: row.id,
        itemId: row.item_id,
        ts: row.ts,
        price: row.price,
        oldRap: row.old_rap,
        newRap: row.new_rap,
        uaid: row.uaid,
        source: row.source,
      }));
  }

  /** Aggregate of observed sales in a window. */
  salesWindow(itemId, sinceMs, untilMs = Date.now()) {
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS count, MIN(price) AS low, MAX(price) AS high, AVG(price) AS avg
         FROM sales WHERE item_id = ? AND ts >= ? AND ts <= ?`,
      )
      .get(itemId, sinceMs, untilMs);
    return {
      count: row?.count ?? 0,
      low: row?.low ?? null,
      high: row?.high ?? null,
      average: row?.avg ?? null,
    };
  }

  // ----------------------------------------------------------- item meta

  /**
   * @param {number} itemId
   * @param {{value?:number|null, defaultValue?:number|null, rap?:number|null,
   *          demand?:string|null, trend?:string|null, projected?:boolean,
   *          hyped?:boolean, rare?:boolean, acronym?:string|null}} meta
   */
  upsertItemMeta(itemId, meta, source = "rolimons") {
    this.db
      .prepare(
        `INSERT INTO item_meta (item_id, value, default_value, rap, demand, trend,
           projected, hyped, rare, acronym, source, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(item_id) DO UPDATE SET
           value = excluded.value,
           default_value = excluded.default_value,
           rap = excluded.rap,
           demand = excluded.demand,
           trend = excluded.trend,
           projected = excluded.projected,
           hyped = excluded.hyped,
           rare = excluded.rare,
           acronym = excluded.acronym,
           source = excluded.source,
           updated_at = excluded.updated_at`,
      )
      .run(
        itemId,
        meta.value ?? null,
        meta.defaultValue ?? null,
        meta.rap ?? null,
        meta.demand ?? null,
        meta.trend ?? null,
        meta.projected ? 1 : 0,
        meta.hyped ? 1 : 0,
        meta.rare ? 1 : 0,
        meta.acronym ?? null,
        source,
        Date.now(),
      );
    return this.getItemMeta(itemId);
  }

  /** @param {number} itemId */
  getItemMeta(itemId) {
    const row = this.db.prepare("SELECT * FROM item_meta WHERE item_id = ?").get(itemId);
    if (!row) return null;
    return {
      itemId: row.item_id,
      value: row.value,
      defaultValue: row.default_value,
      rap: row.rap,
      demand: row.demand,
      trend: row.trend,
      projected: row.projected === 1,
      hyped: row.hyped === 1,
      rare: row.rare === 1,
      acronym: row.acronym,
      source: row.source,
      updatedAt: row.updated_at,
    };
  }

  // -------------------------------------------------------------- stats

  /** @param {number} itemId */
  getStats(itemId) {
    const row = this.db.prepare("SELECT * FROM item_stats WHERE item_id = ?").get(itemId);
    if (!row) {
      return {
        itemId,
        lowest: null,
        lowestAt: null,
        previousLowest: null,
        highest: null,
        highestAt: null,
        firstSeen: null,
        lastSeen: null,
        samples: 0,
      };
    }
    return {
      itemId,
      lowest: row.lowest,
      lowestAt: row.lowest_at,
      previousLowest: row.previous_lowest,
      highest: row.highest,
      highestAt: row.highest_at,
      firstSeen: row.first_seen,
      lastSeen: row.last_seen,
      samples: row.samples,
    };
  }

  // -------------------------------------------------------------- alerts

  /** @param {any} alert */
  insertAlert(alert) {
    const ts = alert.ts ?? Date.now();
    const info = this.db
      .prepare(
        `INSERT INTO alerts (item_id, ts, level, type, price, reference_price, change_percent, title, message, payload)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        alert.itemId,
        ts,
        alert.level,
        alert.type,
        alert.price ?? null,
        alert.referencePrice ?? null,
        alert.changePercent ?? null,
        alert.title ?? null,
        alert.message ?? null,
        alert.payload ? JSON.stringify(alert.payload) : null,
      );
    return { ...alert, id: Number(info.lastInsertRowid), ts };
  }

  /** @param {number} itemId @param {string} type */
  lastAlert(itemId, type) {
    const row = this.db
      .prepare("SELECT * FROM alerts WHERE item_id = ? AND type = ? ORDER BY ts DESC LIMIT 1")
      .get(itemId, type);
    return row ? toAlert(row) : null;
  }

  /** @param {{itemId?:number, limit?:number, sinceMs?:number}} [options] */
  recentAlerts(options = {}) {
    const limit = options.limit ?? 50;
    const since = options.sinceMs ?? 0;
    const rows = options.itemId
      ? this.db
          .prepare("SELECT * FROM alerts WHERE item_id = ? AND ts >= ? ORDER BY ts DESC LIMIT ?")
          .all(options.itemId, since, limit)
      : this.db.prepare("SELECT * FROM alerts WHERE ts >= ? ORDER BY ts DESC LIMIT ?").all(since, limit);
    return rows.map(toAlert);
  }

  // ------------------------------------------------------- notifications

  recordNotification(alertId, channel, status, detail) {
    const insert = this.db.prepare(
      "INSERT INTO notifications (alert_id, ts, channel, status, detail) VALUES (?, ?, ?, ?, ?)",
    );
    try {
      insert.run(alertId ?? null, Date.now(), channel, status, detail ?? null);
    } catch {
      // The log of what we sent matters more than its link to an alert row
      // (the alert may have been pruned, or never stored at all).
      insert.run(null, Date.now(), channel, status, detail ?? null);
    }
  }

  /** How many notifications a channel sent successfully since a point in time. */
  countNotifications(channel, sinceMs, status = "sent") {
    const row = this.db
      .prepare("SELECT COUNT(*) AS count FROM notifications WHERE channel = ? AND ts >= ? AND status = ?")
      .get(channel, sinceMs, status);
    return row?.count ?? 0;
  }

  lastNotification(channel, status = "sent") {
    const row = this.db
      .prepare("SELECT * FROM notifications WHERE channel = ? AND status = ? ORDER BY ts DESC LIMIT 1")
      .get(channel, status);
    return row ? { ts: row.ts, channel: row.channel, status: row.status, detail: row.detail } : null;
  }

  /** @param {number} olderThanMs drop raw listing rows older than this */
  pruneListings(olderThanMs) {
    const result = this.db.prepare("DELETE FROM listings WHERE ts < ?").run(olderThanMs);
    return result.changes;
  }
}

function toItem(row) {
  return {
    id: row.id,
    name: row.name,
    collectibleItemId: row.collectible_item_id,
    imageUrl: row.image_url,
    target: row.target,
    buyZone: row.buy_zone,
    critical: row.critical,
    enabled: row.enabled === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toSnapshot(row) {
  return {
    id: row.id,
    itemId: row.item_id,
    ts: row.ts,
    price: row.price,
    rap: row.rap,
    listingCount: row.listing_count,
    salesTotal: row.sales_total,
    source: row.source,
  };
}

function toAlert(row) {
  return {
    id: row.id,
    itemId: row.item_id,
    ts: row.ts,
    level: row.level,
    type: row.type,
    price: row.price,
    referencePrice: row.reference_price,
    changePercent: row.change_percent,
    title: row.title,
    message: row.message,
    payload: row.payload ? JSON.parse(row.payload) : null,
  };
}
