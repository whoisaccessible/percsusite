/**
 * Notification dispatcher.
 *
 * Each channel declares a minimum level; an alert is delivered to every
 * enabled channel whose minimum it clears. Channels are independent: one
 * failing (no notify-send on a headless box, a webhook that is down) never
 * stops the others, and every attempt is written to the notifications table.
 */

import { levelRank } from "../config.js";
import { log } from "../logger.js";
import { createConsoleChannel } from "./console.js";
import { createDesktopChannel } from "./desktop.js";
import { createSoundChannel } from "./sound.js";
import { createWebhookChannel } from "./webhook.js";
import { createPushChannel } from "./push.js";
import { createPhoneChannel } from "./phone.js";

const FACTORIES = {
  console: createConsoleChannel,
  desktop: createDesktopChannel,
  sound: createSoundChannel,
  webhook: createWebhookChannel,
  push: createPushChannel,
  phone: createPhoneChannel,
};

/**
 * @param {{store:any, config:any, fetchImpl?: typeof fetch,
 *          channels?: Record<string, any>}} options
 */
export function createNotifier({ store, config, fetchImpl = fetch, channels = {} }) {
  const built = {};
  for (const [name, factory] of Object.entries(FACTORIES)) {
    built[name] = channels[name] ?? factory({ config, store, fetchImpl });
  }

  /** @param {string} name */
  function settingsFor(name) {
    return config.notifications[name] ?? { enabled: false, minLevel: "critical" };
  }

  /**
   * @param {any} alert @param {any} item
   * @returns {Promise<Array<{channel:string, status:string, detail:string|null}>>}
   */
  async function dispatch(alert, item) {
    const results = [];
    for (const [name, channel] of Object.entries(built)) {
      const settings = settingsFor(name);
      if (!settings.enabled) continue;
      if (levelRank(alert.level) < levelRank(settings.minLevel ?? "watch")) continue;
      try {
        const result = (await channel.send(alert, item)) ?? { status: "sent", detail: null };
        store.recordNotification(alert.id ?? null, name, result.status, result.detail ?? null);
        results.push({ channel: name, ...result });
        if (result.status === "failed") log.warn(`[${name}] ${result.detail}`);
      } catch (error) {
        store.recordNotification(alert.id ?? null, name, "failed", error.message);
        results.push({ channel: name, status: "failed", detail: error.message });
        log.warn(`[${name}] notification failed: ${error.message}`);
      }
    }
    return results;
  }

  return { dispatch, channels: built };
}
