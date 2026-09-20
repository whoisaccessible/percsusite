/** Webhook notifications: raw JSON, Discord or Slack. */

import { LEVEL_EMOJI, robux } from "../alerts/format.js";

const COLORS = { watch: 0x22c55e, interesting: 0xeab308, buy_zone: 0xf97316, critical: 0xef4444 };

/** @param {any} alert @param {any} item @param {string} format */
export function buildWebhookBody(alert, item, format) {
  const name = item?.name ?? `item ${alert.itemId}`;
  const headline = `${LEVEL_EMOJI[alert.level] ?? ""} ${name} - ${robux(alert.price)}`;
  if (format === "discord") {
    return {
      content: alert.level === "critical" ? headline : undefined,
      embeds: [
        {
          title: headline,
          description: alert.message ?? "",
          color: COLORS[alert.level] ?? COLORS.watch,
          timestamp: new Date(alert.ts).toISOString(),
          footer: { text: `limited-watcher - ${alert.type}` },
        },
      ],
    };
  }
  if (format === "slack") {
    return { text: `${headline}\n\`\`\`${alert.message ?? ""}\`\`\`` };
  }
  return {
    item: { id: alert.itemId, name },
    level: alert.level,
    type: alert.type,
    price: alert.price,
    referencePrice: alert.referencePrice,
    changePercent: alert.changePercent,
    message: alert.message,
    ts: alert.ts,
  };
}

/** @param {{config:any, fetchImpl?: typeof fetch}} options */
export function createWebhookChannel({ config, fetchImpl = fetch }) {
  const settings = config.notifications.webhook;
  return {
    name: "webhook",
    async send(alert, item) {
      if (!settings.url) return { status: "skipped", detail: "no webhook url" };
      const response = await fetchImpl(settings.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(settings.headers ?? {}) },
        body: JSON.stringify(buildWebhookBody(alert, item, settings.format ?? "json")),
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error(`webhook responded ${response.status}`);
      return { status: "sent", detail: String(response.status) };
    },
  };
}
