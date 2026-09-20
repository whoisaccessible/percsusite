/**
 * Alert engine.
 *
 * `evaluate()` is pure: it takes an observation plus the context the store
 * provides and returns alert candidates. `AlertEngine.run()` wraps it with the
 * database lookups, the cooldown/hysteresis rules and persistence.
 *
 * Alert types
 *   threshold     price entered one of the user's zones (target / buy / critical)
 *   record_low    price is below everything this tool has ever recorded itself
 *   percent_drop  price is N% below the high of a window (default 24h)
 *   rapid_drop    price fell N% inside a short window (default 20 min)
 *   smart         below the 24h average with several cheap listings stacked up
 *   price_move    ordinary movement, so the 🟢 watch feed is not empty
 */

import { formatAlert, formatHeadline } from "./format.js";

/** @param {number} from @param {number} to */
export function changePercent(from, to) {
  if (!from) return 0;
  return ((to - from) / from) * 100;
}

/**
 * @param {{
 *   item: any,
 *   snapshot: {ts:number, price:number, listingCount?:number|null},
 *   previous: {ts:number, price:number}|null,
 *   statsBefore: {lowest:number|null, samples:number},
 *   window24h: {low:number|null, high:number|null, average:number|null, samples:number},
 *   rapidReference: {ts:number, price:number}|null,
 *   listings?: Array<{price:number}>,
 *   config: any,
 * }} context
 */
export function evaluate(context) {
  const { item, snapshot, previous, statsBefore, window24h, rapidReference, config } = context;
  const settings = config.alerts;
  const price = snapshot.price;
  const candidates = [];

  // --- record low, from this tool's own history --------------------------
  const isRecordLow =
    statsBefore.lowest !== null &&
    price < statsBefore.lowest &&
    statsBefore.samples >= settings.minSamplesForRecordLow;

  if (isRecordLow) {
    candidates.push({
      type: "record_low",
      level: "critical",
      price,
      referencePrice: statsBefore.lowest,
      changePercent: changePercent(statsBefore.lowest, price),
      payload: { previousLow: statsBefore.lowest, samples: statsBefore.samples },
    });
  }

  // --- user thresholds ---------------------------------------------------
  const zones = [
    { zone: "critical", level: "critical", value: item.critical },
    { zone: "buy_zone", level: "buy_zone", value: item.buyZone },
    { zone: "target", level: "interesting", value: item.target },
  ];
  const hit = zones.find(
    (entry) => entry.value !== null && entry.value !== undefined && price <= entry.value,
  );
  if (hit) {
    candidates.push({
      type: "threshold",
      level: hit.level,
      price,
      referencePrice: hit.value,
      changePercent: changePercent(hit.value, price),
      payload: {
        zone: hit.zone,
        previousPrice: previous?.price ?? null,
        enteredZone: previous === null || previous.price > hit.value,
        isRecordLow,
      },
    });
  }

  // --- percentage drop from the window high ------------------------------
  const windowHours = settings.percentDropWindowHours;
  if (window24h.high && window24h.samples >= 3) {
    const drop = changePercent(window24h.high, price);
    if (drop <= -settings.percentDropThreshold) {
      const level = drop <= -settings.percentDropThreshold * 2 ? "buy_zone" : "interesting";
      candidates.push({
        type: "percent_drop",
        level,
        price,
        referencePrice: window24h.high,
        changePercent: drop,
        payload: { windowHours, isRecordLow },
      });
    }
  }

  // --- rapid drop --------------------------------------------------------
  if (rapidReference && rapidReference.price) {
    const drop = changePercent(rapidReference.price, price);
    const windowMs = snapshot.ts - rapidReference.ts;
    if (drop <= -settings.rapidDrop.percent && windowMs > 0) {
      candidates.push({
        type: "rapid_drop",
        level: drop <= -settings.rapidDrop.percent * 2 ? "critical" : "buy_zone",
        price,
        referencePrice: rapidReference.price,
        changePercent: drop,
        payload: { windowMs, windowMinutes: settings.rapidDrop.windowMinutes, isRecordLow },
      });
    }
  }

  // --- smart alert: cheap relative to the recent average, with depth -----
  const smart = settings.smart;
  if (smart?.enabled && window24h.average && window24h.samples >= 12) {
    const belowAverage = changePercent(window24h.average, price);
    const band = price * (1 + smart.listingBandPercent / 100);
    const cheapListings = (context.listings ?? []).filter((listing) => listing.price <= band).length;
    if (belowAverage <= -smart.belowAveragePercent && cheapListings >= smart.minCheapListings) {
      candidates.push({
        type: "smart",
        level: "interesting",
        price,
        referencePrice: Math.round(window24h.average),
        changePercent: belowAverage,
        message:
          `${item.name} is ${Math.abs(belowAverage).toFixed(1)}% below its ${windowHours}h average ` +
          `and currently has ${cheapListings} listings below ${Math.round(band).toLocaleString("en-US")} R$.`,
        payload: { cheapListings, band: Math.round(band), average: Math.round(window24h.average) },
      });
    }
  }

  // --- ordinary movement -------------------------------------------------
  if (previous && previous.price) {
    const move = changePercent(previous.price, price);
    if (Math.abs(move) >= (settings.movementPercent ?? 3) && !candidates.length) {
      candidates.push({
        type: "price_move",
        level: "watch",
        price,
        referencePrice: previous.price,
        changePercent: move,
        payload: { isRecordLow },
      });
    }
  }

  return candidates.map((candidate) => ({ ...candidate, itemId: item.id, ts: snapshot.ts }));
}

const LEVEL_ORDER = ["watch", "interesting", "buy_zone", "critical"];

export class AlertEngine {
  /** @param {{store: import("../db.js").Store, config: any}} options */
  constructor({ store, config }) {
    this.store = store;
    this.config = config;
  }

  /**
   * Evaluate one fresh snapshot and persist the alerts that survive dedupe.
   * `statsBefore` must be read before the snapshot is inserted.
   * @param {{item:any, snapshot:any, statsBefore:any, previous:any}} context
   */
  run({ item, snapshot, statsBefore, previous }) {
    const settings = this.config.alerts;
    const now = snapshot.ts;
    const windowMs = settings.percentDropWindowHours * 3600_000;
    const window24h = this.store.window(item.id, now - windowMs, now);
    const rapidReference = this.store.firstSnapshotSince(
      item.id,
      now - settings.rapidDrop.windowMinutes * 60_000,
    );

    const candidates = evaluate({
      item,
      snapshot,
      previous,
      statsBefore,
      window24h,
      rapidReference: rapidReference && rapidReference.ts < now ? rapidReference : null,
      listings: snapshot.listings ?? [],
      config: this.config,
    });

    const kept = [];
    for (const candidate of candidates) {
      if (!this.#shouldFire(candidate)) continue;
      const stored = this.store.insertAlert({
        ...candidate,
        title: formatHeadline(candidate, item),
        message: formatAlert(candidate, item),
      });
      kept.push(stored);
    }
    // Loudest first: a record low should reach the phone before the 🟢 feed.
    kept.sort((a, b) => LEVEL_ORDER.indexOf(b.level) - LEVEL_ORDER.indexOf(a.level));
    return kept;
  }

  /**
   * Cooldown plus hysteresis: repeat the same alert only when the situation
   * actually got better (a lower price) or enough time has passed.
   */
  #shouldFire(candidate) {
    const previousAlert = this.store.lastAlert(candidate.itemId, candidate.type);
    if (!previousAlert) return true;

    const cooldownMinutes = this.config.alerts.cooldownMinutes[candidate.level] ?? 30;
    const elapsed = candidate.ts - previousAlert.ts;
    if (elapsed >= cooldownMinutes * 60_000) return true;

    // A record low is news every time, as long as it is a new low.
    if (candidate.type === "record_low") {
      return previousAlert.price === null || candidate.price < previousAlert.price;
    }
    // Zone entry after leaving the zone is news even inside the cooldown.
    if (candidate.type === "threshold" && candidate.payload?.enteredZone) {
      return previousAlert.payload?.zone !== candidate.payload.zone;
    }
    // Otherwise only escalate: meaningfully cheaper than what we last shouted about.
    if (previousAlert.price === null) return true;
    return candidate.price <= previousAlert.price * 0.995;
  }
}
