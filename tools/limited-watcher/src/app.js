/** Wiring: config -> store -> source -> notifier -> collector -> server. */

import { Store } from "./db.js";
import { loadConfig, validateConfig } from "./config.js";
import { createRobloxSource } from "./sources/roblox.js";
import { createSimulatorSource } from "./sources/simulator.js";
import { createRolimonsSource } from "./sources/rolimons.js";
import { createNotifier } from "./notify/index.js";
import { Collector } from "./collector.js";
import { createDashboardServer } from "./server.js";
import { log } from "./logger.js";

/** @param {{configPath?:string|null, overrides?:any, fetchImpl?: typeof fetch}} [options] */
export function createRuntime(options = {}) {
  const config = loadConfig(options);
  const { errors, warnings } = validateConfig(config);
  for (const warning of warnings) log.warn(warning);
  if (errors.length) {
    throw new Error(`invalid configuration:\n  - ${errors.join("\n  - ")}`);
  }

  const store = new Store(config.dbPath);
  seedWatchlist(store, config);

  const source =
    config.source.type === "simulator"
      ? createSimulatorSource({ config })
      : createRobloxSource({ config, fetchImpl: options.fetchImpl ?? fetch });

  // Rolimons is an enrichment layer, never the price source: it knows values
  // and completed sales, not the current cheapest listing.
  const rolimons =
    config.rolimons?.enabled && config.source.type !== "simulator"
      ? createRolimonsSource({ config, fetchImpl: options.fetchImpl ?? fetch })
      : null;

  const notifier = createNotifier({ store, config, fetchImpl: options.fetchImpl ?? fetch });
  const collector = new Collector({ store, config, source, notifier, rolimons });

  return {
    config,
    store,
    source,
    rolimons,
    notifier,
    collector,
    createServer: () => createDashboardServer({ store, config, collector, notifier }),
    close() {
      collector.stop();
      store.close();
    },
  };
}

/** config.watchlist only seeds an empty database; after that the DB wins. */
function seedWatchlist(store, config) {
  if (!config.watchlist?.length) return;
  if (store.listItems().length) return;
  for (const entry of config.watchlist) {
    if (!entry.id || !entry.name) {
      log.warn(`skipping watchlist entry without id/name: ${JSON.stringify(entry)}`);
      continue;
    }
    store.upsertItem({
      id: Number(entry.id),
      name: entry.name,
      target: entry.target ?? null,
      buyZone: entry.buyZone ?? entry.buy_zone ?? null,
      critical: entry.critical ?? null,
    });
    log.info(`seeded watchlist item ${entry.name} (${entry.id})`);
  }
}
