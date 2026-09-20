/**
 * Push notifications to a phone, via ntfy (self-hostable, no account) or
 * Pushover. This is the "notification on your phone" layer; actual phone
 * calls live in notify/phone.js.
 */

import { formatHeadline } from "../alerts/format.js";

const NTFY_PRIORITY = { watch: "low", interesting: "default", buy_zone: "high", critical: "urgent" };
const PUSHOVER_PRIORITY = { watch: -1, interesting: 0, buy_zone: 1, critical: 1 };

/** @param {{config:any, fetchImpl?: typeof fetch}} options */
export function createPushChannel({ config, fetchImpl = fetch }) {
  const settings = config.notifications.push;

  async function ntfy(alert, item) {
    const { server, topic, token } = settings.ntfy;
    if (!topic) return { status: "skipped", detail: "no ntfy topic" };
    const headers = {
      Title: formatHeadline(alert, item),
      Priority: NTFY_PRIORITY[alert.level] ?? "default",
      Tags: alert.type === "record_low" ? "rotating_light" : "chart_with_downwards_trend",
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetchImpl(`${server.replace(/\/$/, "")}/${topic}`, {
      method: "POST",
      headers,
      body: alert.message ?? "",
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error(`ntfy responded ${response.status}`);
    return { status: "sent", detail: "ntfy" };
  }

  async function pushover(alert, item) {
    const { token, user } = settings.pushover;
    if (!token || !user) return { status: "skipped", detail: "pushover not configured" };
    const body = new URLSearchParams({
      token,
      user,
      title: formatHeadline(alert, item),
      message: alert.message ?? "",
      priority: String(PUSHOVER_PRIORITY[alert.level] ?? 0),
    });
    const response = await fetchImpl("https://api.pushover.net/1/messages.json", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error(`pushover responded ${response.status}`);
    return { status: "sent", detail: "pushover" };
  }

  return {
    name: "push",
    async send(alert, item) {
      return settings.provider === "pushover" ? pushover(alert, item) : ntfy(alert, item);
    },
  };
}
