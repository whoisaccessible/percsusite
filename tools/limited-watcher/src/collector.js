/**
 * Data collector: the loop that turns the price source into snapshots,
 * snapshots into alerts, and alerts into notifications.
 *
 *   source -> store -> alert engine -> notifier
 *
 * It polls. It never buys, lists or trades anything.
 */

import { EventEmitter } from "node:events";
import { AlertEngine } from "./alerts/engine.js";
import { log } from "./logger.js";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class Collector extends EventEmitter {
  /**
   * @param {{store:import("./db.js").Store, config:any, source:any, notifier:any}} options
   */
  constructor({ store, config, source, notifier }) {
    super();
    this.store = store;
    this.config = config;
    this.source = source;
    this.notifier = notifier;
    this.engine = new AlertEngine({ store, config });
    this.timer = null;
    this.running = false;
    this.lastRun = null;
    this.lastError = null;
  }

  /** One observation of one item, all the way through to notifications. */
  async collectItem(item) {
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

    this.emit("snapshot", { item, snapshot });

    const alerts = this.engine.run({ item, snapshot, statsBefore, previous });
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
    const results = [];
    for (const [index, item] of items.entries()) {
      try {
        const result = await this.collectItem(item);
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
