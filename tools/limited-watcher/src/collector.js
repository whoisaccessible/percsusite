/**
 * Data collector: the loop that turns the price source into snapshots,
 * snapshots into alerts, and alerts into notifications.
 *
 *   source -> store -> alert engine -> notifier
 *
 * When Rolimons is enabled it is folded in once per round (one request covers
 * every item): community value, demand, trend and the projected/hyped/rare
 * flags, plus observed sales recovered from the public activity feed.
 *
 * It polls. It never buys, lists or trades anything.
 */

import { EventEmitter } from "node:events";
import { AlertEngine } from "./alerts/engine.js";
import { log } from "./logger.js";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class Collector extends EventEmitter {
  /**
   * @param {{store:import("./db.js").Store, config:any, source:any,
   *          notifier:any, rolimons?:any}} options
   */
  constructor({ store, config, source, notifier, rolimons }) {
    super();
    this.store = store;
    this.config = config;
    this.source = source;
    this.notifier = notifier;
    this.rolimons = rolimons ?? null;
    this.engine = new AlertEngine({ store, config });
    this.timer = null;
    this.running = false;
    this.lastRun = null;
    this.lastError = null;
  }

  /**
   * Community data and observed sales for a whole round. One Rolimons request
   * covers every item, so this is done once per round, not once per item.
   * @param {Array<any>} items
   */
  async fetchEnrichment(items) {
    if (!this.rolimons || this.config.rolimons?.enabled === false) return null;
    const ids = items.map((item) => item.id);
    const [details, sales] = await Promise.all([
      this.rolimons.itemDetails().catch((error) => {
        log.warn(`rolimons details unavailable: ${error.message}`);
        return new Map();
      }),
      this.config.rolimons?.trackSales === false
        ? Promise.resolve([])
        : this.rolimons.recentSales({ itemIds: ids }).catch((error) => {
            log.warn(`rolimons activity unavailable: ${error.message}`);
            return [];
          }),
    ]);
    const salesByItem = new Map();
    for (const sale of sales) {
      if (!salesByItem.has(sale.itemId)) salesByItem.set(sale.itemId, []);
      salesByItem.get(sale.itemId).push(sale);
    }
    return { details, salesByItem };
  }

  /**
   * One observation of one item, all the way through to notifications.
   * @param {any} item
   * @param {{details: Map<number, any>, salesByItem: Map<number, any[]>}|null} [enrichment]
   */
  async collectItem(item, enrichment) {
    const context = enrichment === undefined ? await this.fetchEnrichment([item]) : enrichment;
    const statsBefore = this.store.getStats(item.id);
    const previous = this.store.latestSnapshot(item.id);

    const observation = await this.source.snapshot({
      id: item.id,
      name: item.name,
      collectibleItemId: item.collectibleItemId,
      listingDepth: this.config.poll.listingDepth,
    });

    const stored = this.store.insertSnapshot(item.id, observation);
    const snapshot = { ...observation, ...stored };

    if (observation.listings?.length) {
      const vanished = this.store.syncListings(item.id, stored.ts, observation.listings);
      if (vanished.length) this.emit("listings-vanished", { item, vanished });
    }
    // Backfill metadata we did not have when the item was added by id.
    const patch = {};
    if (observation.name && observation.name !== item.name && /^item-\d+$/.test(item.name)) {
      patch.name = observation.name;
    }
    if (observation.collectibleItemId && !item.collectibleItemId) {
      patch.collectibleItemId = observation.collectibleItemId;
    }
    if (Object.keys(patch).length) {
      Object.assign(item, this.store.updateItem(item.id, patch));
    }

    // Rolimons enrichment: community value first, then any sales we had not
    // recorded before - those are what the sale-in-zone rule reacts to.
    let meta = null;
    let newSales = [];
    const detail = context?.details?.get(item.id) ?? null;
    if (detail) {
      meta = this.store.upsertItemMeta(item.id, detail);
      if (detail.name && /^item-\d+$/.test(item.name)) {
        Object.assign(item, this.store.updateItem(item.id, { name: detail.name }));
      }
    }
    const observedSales = context?.salesByItem?.get(item.id) ?? [];
    if (observedSales.length) {
      newSales = this.store.insertSales(item.id, observedSales);
      if (newSales.length) this.emit("sales", { item, sales: newSales });
    }

    this.emit("snapshot", { item, snapshot });

    const alerts = this.engine.run({ item, snapshot, statsBefore, previous, meta, newSales });
    for (const alert of alerts) {
      const deliveries = await this.notifier.dispatch(alert, item);
      this.emit("alert", { item, alert, deliveries });
    }
    return { snapshot, alerts };
  }

  /** One round over the whole watchlist. */
  async collectAll() {
    const items = this.store.listItems({ enabledOnly: true });
    if (!items.length) {
      log.warn("watchlist is empty - add an item with `watcher add`");
      return [];
    }
    const enrichment = await this.fetchEnrichment(items);
    const results = [];
    for (const [index, item] of items.entries()) {
      try {
        const result = await this.collectItem(item, enrichment);
        results.push({ item, ...result });
        log.info(
          `${item.name}: ${result.snapshot.price} R$` +
            (result.alerts.length ? ` (${result.alerts.length} alert(s))` : ""),
        );
      } catch (error) {
        this.lastError = { itemId: item.id, message: error.message, ts: Date.now() };
        log.error(`collection failed for ${item.name}: ${error.message}`);
        this.emit("error-item", { item, error });
      }
      if (index < items.length - 1) await sleep(this.config.poll.spacingMs ?? 1000);
    }
    this.lastRun = Date.now();
    this.emit("round", { results, ts: this.lastRun });
    return results;
  }

  /** Poll forever, with a little jitter so requests are not clockwork. */
  start() {
    if (this.running) return;
    this.running = true;
    const loop = async () => {
      if (!this.running) return;
      try {
        await this.collectAll();
      } catch (error) {
        log.error(`collection round failed: ${error.message}`);
      }
      if (!this.running) return;
      const jitter = Math.random() * (this.config.poll.jitterSeconds ?? 0) * 1000;
      this.timer = setTimeout(loop, this.config.poll.intervalSeconds * 1000 + jitter);
      this.timer.unref?.();
    };
    void loop();
  }

  stop() {
    this.running = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}
