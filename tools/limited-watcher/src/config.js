/**
 * Configuration loading.
 *
 * Layering, lowest priority first:
 *   1. the defaults in this file
 *   2. config.json (or the file given with --config / WATCHER_CONFIG)
 *   3. environment variables, for secrets that should not live in a JSON file
 *
 * The watchlist itself lives in SQLite, not in the config file: it is edited
 * from the dashboard and the CLI at runtime. `watchlist` in the config file is
 * only used to seed the database on first start.
 */

import { readFileSync, existsSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Notification levels, ordered from least to most urgent. */
export const LEVELS = /** @type {const} */ (["watch", "interesting", "buy_zone", "critical"]);

/** @param {string} level */
export function levelRank(level) {
  const rank = LEVELS.indexOf(/** @type {any} */ (level));
  return rank === -1 ? 0 : rank;
}

export const DEFAULTS = {
  dataDir: "./data",
  poll: {
    /** Seconds between collection rounds. Roblox' public API is rate limited,
     *  60s per item is friendly and plenty for manual trading. */
    intervalSeconds: 60,
    /** Random extra delay per round so requests are not perfectly periodic. */
    jitterSeconds: 10,
    /** How many of the cheapest listings to store per snapshot. */
    listingDepth: 10,
    /** Delay between items inside one round, to spread the load. */
    spacingMs: 1500,
  },
  source: {
    /** "roblox" for the live API, "simulator" for offline development. */
    type: "roblox",
    timeoutMs: 15000,
    userAgent: "limited-watcher/0.1 (personal price monitor)",
    /** .ROBLOSECURITY cookie. Only needed for the reseller listing endpoint.
     *  Prefer the ROBLOSECURITY env var over writing it into config.json. */
    cookie: null,
    retries: 2,
  },
  /** Rolimons: community values plus the public sale feed. Read only. */
  rolimons: {
    enabled: true,
    /** Community values per limited (one request covers every item). */
    itemDetailsUrl: "https://www.rolimons.com/itemapi/itemdetails",
    /** The public sale activity feed, used to recover real sale prices. */
    activityUrl: "https://www.rolimons.com/api/activity",
    /** Rolimons documents 1 request/minute for item details and caches the
     *  response, so refreshing values every 5 minutes is plenty. */
    itemDetailsIntervalSeconds: 300,
    activityIntervalSeconds: 60,
    timeoutMs: 15000,
    /** Store observed sales for recent-sales and sales-based velocity. */
    trackSales: true,
  },
  server: {
    enabled: true,
    host: "127.0.0.1",
    port: 8787,
    /** When set, every request must carry ?token= or X-Watcher-Token. */
    token: null,
  },
  alerts: {
    /** Minimum number of snapshots before record-low alerts are trusted. */
    minSamplesForRecordLow: 20,
    /** Percentage-drop alert: drop from the high of this window. */
    percentDropWindowHours: 24,
    percentDropThreshold: 10,
    /** Rapid-drop alert: a drop of `percent` within `windowMinutes`. */
    rapidDrop: { windowMinutes: 20, percent: 5 },
    /** Smart alert: price this far below the 24h average, with at least
     *  `minCheapListings` listings within `listingBandPercent` of the low. */
    smart: { enabled: true, belowAveragePercent: 5, minCheapListings: 3, listingBandPercent: 1.5 },
    /** Price this far below the Rolimons community value. Projected items
     *  are skipped by default: their value is exactly what is unreliable. */
    valueGap: { enabled: true, percent: 10, ignoreProjected: true },
    /** Someone else's copy sold at or below your buy zone: the market is
     *  trading where you want to buy, even if no listing is left. */
    saleInZone: { enabled: true },
    /** Per level: minutes before the same alert type may fire again. */
    cooldownMinutes: { watch: 120, interesting: 60, buy_zone: 30, critical: 10 },
  },
  notifications: {
    console: { enabled: true, minLevel: "watch" },
    desktop: { enabled: true, minLevel: "interesting" },
    sound: { enabled: false, minLevel: "buy_zone", command: null },
    webhook: {
      enabled: false,
      minLevel: "buy_zone",
      url: null,
      /** "json" | "discord" | "slack" */
      format: "json",
      headers: {},
    },
    push: {
      enabled: false,
      minLevel: "buy_zone",
      /** "ntfy" | "pushover" */
      provider: "ntfy",
      ntfy: { server: "https://ntfy.sh", topic: null, token: null },
      pushover: { token: null, user: null },
    },
    /** Phone calls are a separate layer on purpose: they wake you up, so they
     *  have their own guardrails and are off by default. */
    phone: {
      enabled: false,
      minLevel: "critical",
      /** "twilio" | "custom" */
      provider: "twilio",
      /** Build and log the request without placing the call. */
      dryRun: false,
      twilio: {
        accountSid: null,
        authToken: null,
        from: null,
        to: null,
        voice: "Polly.Joanna",
        language: "en-US",
        /** Optional: if set, Twilio fetches TwiML from this URL instead of
         *  receiving inline TwiML from the watcher. */
        twimlUrl: null,
        /** Optional status callback URL for call results. */
        statusCallback: null,
        /** Seconds Twilio rings before giving up. */
        timeout: 30,
      },
      custom: {
        url: null,
        method: "POST",
        headers: {},
        /** Placeholders: {{message}} {{item}} {{price}} {{level}} {{to}} */
        bodyTemplate: '{"to":"{{to}}","message":"{{message}}"}',
        to: null,
      },
      /** How many times the spoken message is repeated in one call. */
      repeatMessage: 2,
      /** Guardrails so a noisy market cannot phone you 40 times. */
      maxCallsPerDay: 6,
      minMinutesBetweenCalls: 15,
      quietHours: { enabled: false, start: 1, end: 7 },
      /** Fire even during quiet hours when the drop is at least this large. */
      quietHoursOverridePercent: 15,
    },
  },
  /** Only used to seed an empty database. */
  watchlist: [],
};

/** @param {any} base @param {any} patch */
function merge(base, patch) {
  if (patch === null || patch === undefined) return base;
  if (Array.isArray(base) || Array.isArray(patch)) return patch;
  if (typeof base !== "object" || typeof patch !== "object") return patch;
  const out = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    out[key] = key in base ? merge(base[key], value) : value;
  }
  return out;
}

function envOverrides(config) {
  const env = process.env;
  const phone = config.notifications.phone;
  if (env.ROBLOSECURITY) config.source.cookie = env.ROBLOSECURITY;
  if (env.WATCHER_ROLIMONS === "0") config.rolimons.enabled = false;
  if (env.WATCHER_PORT) config.server.port = Number(env.WATCHER_PORT);
  if (env.WATCHER_TOKEN) config.server.token = env.WATCHER_TOKEN;
  if (env.WATCHER_WEBHOOK_URL) {
    config.notifications.webhook.url = env.WATCHER_WEBHOOK_URL;
    config.notifications.webhook.enabled = true;
  }
  if (env.NTFY_TOPIC) {
    config.notifications.push.ntfy.topic = env.NTFY_TOPIC;
    config.notifications.push.enabled = true;
  }
  if (env.PUSHOVER_TOKEN) config.notifications.push.pushover.token = env.PUSHOVER_TOKEN;
  if (env.PUSHOVER_USER) config.notifications.push.pushover.user = env.PUSHOVER_USER;
  if (env.TWILIO_ACCOUNT_SID) phone.twilio.accountSid = env.TWILIO_ACCOUNT_SID;
  if (env.TWILIO_AUTH_TOKEN) phone.twilio.authToken = env.TWILIO_AUTH_TOKEN;
  if (env.TWILIO_FROM) phone.twilio.from = env.TWILIO_FROM;
  if (env.ALERT_PHONE_TO) {
    phone.twilio.to = env.ALERT_PHONE_TO;
    phone.custom.to = env.ALERT_PHONE_TO;
  }
  if (env.WATCHER_PHONE_ENABLED === "1") phone.enabled = true;
  return config;
}

/**
 * Problems that should stop the process, and problems that are only worth a
 * warning, are reported separately so that a half-configured notification
 * channel never takes the collector down.
 * @param {any} config
 */
export function validateConfig(config) {
  const errors = [];
  const warnings = [];
  if (!(config.poll.intervalSeconds >= 10)) {
    errors.push("poll.intervalSeconds must be at least 10 (be kind to the API)");
  }
  if (!LEVELS.includes(config.notifications.phone.minLevel)) {
    errors.push(`notifications.phone.minLevel must be one of ${LEVELS.join(", ")}`);
  }
  for (const [name, channel] of Object.entries(config.notifications)) {
    if (channel.minLevel && !LEVELS.includes(channel.minLevel)) {
      errors.push(`notifications.${name}.minLevel must be one of ${LEVELS.join(", ")}`);
    }
  }
  const phone = config.notifications.phone;
  if (phone.enabled && phone.provider === "twilio") {
    const { accountSid, authToken, from, to } = phone.twilio;
    if (!accountSid || !authToken || !from || !to) {
      warnings.push(
        "phone alerts are enabled but Twilio is not fully configured " +
          "(need accountSid, authToken, from, to) - calls will be skipped",
      );
    }
  }
  if (phone.enabled && phone.provider === "custom" && !phone.custom.url) {
    warnings.push("phone provider 'custom' has no url - calls will be skipped");
  }
  if (config.notifications.webhook.enabled && !config.notifications.webhook.url) {
    warnings.push("webhook notifications are enabled but no url is set");
  }
  if (config.source.type === "roblox" && !config.source.cookie) {
    warnings.push(
      "no Roblox cookie set: reseller listings are unavailable, the collector " +
        "falls back to catalog/resale endpoints (lowest price and RAP only)" +
        (config.rolimons.enabled ? "; Rolimons still supplies values and observed sales" : ""),
    );
  }
  if (config.rolimons.enabled && config.rolimons.itemDetailsIntervalSeconds < 60) {
    errors.push("rolimons.itemDetailsIntervalSeconds must be at least 60 (their documented limit)");
  }
  return { errors, warnings };
}

/**
 * @param {{ configPath?: string|null, overrides?: any }} [options]
 */
export function loadConfig(options = {}) {
  const configPath = options.configPath ?? process.env.WATCHER_CONFIG ?? join(ROOT, "config.json");
  let fileConfig = {};
  let loadedFrom = null;
  if (existsSync(configPath)) {
    try {
      fileConfig = JSON.parse(readFileSync(configPath, "utf8"));
      loadedFrom = configPath;
    } catch (error) {
      throw new Error(`could not parse ${configPath}: ${error.message}`);
    }
  }
  let config = merge(DEFAULTS, fileConfig);
  if (options.overrides) config = merge(config, options.overrides);
  config = envOverrides(config);
  config.configPath = loadedFrom;
  config.dataDir = isAbsolute(config.dataDir) ? config.dataDir : resolve(ROOT, config.dataDir);
  config.dbPath = join(config.dataDir, "prices.db");
  return config;
}
