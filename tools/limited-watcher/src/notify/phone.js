/**
 * Phone call notification layer.
 *
 * This is deliberately its own layer, separate from desktop/push/webhook: a
 * call rings you out of bed, so it has its own guardrails (minimum level,
 * minimum gap between calls, a daily cap and quiet hours) and it is off until
 * you turn it on.
 *
 * Providers:
 *   twilio  - Twilio Programmable Voice. The watcher posts inline TwiML, so
 *             no public callback URL is needed.
 *   custom  - any HTTP endpoint (a self-hosted gateway, Vonage, a phone on
 *             Tasker, ...) via a configurable URL, method, headers and body
 *             template.
 *
 * The call only ever reads a message out loud. It cannot buy anything.
 */

import { levelRank } from "../config.js";
import { formatSpoken } from "../alerts/format.js";
import { log } from "../logger.js";

const DAY_MS = 24 * 60 * 60 * 1000;

/** @param {string} value */
export function escapeXml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * @param {string} message
 * @param {{voice?:string, language?:string, repeat?:number}} [options]
 */
export function buildTwiml(message, options = {}) {
  const voice = options.voice ?? "Polly.Joanna";
  const language = options.language ?? "en-US";
  const repeat = Math.max(1, Math.min(5, options.repeat ?? 2));
  const say = `<Say voice="${escapeXml(voice)}" language="${escapeXml(language)}">${escapeXml(message)}</Say>`;
  const body = Array.from({ length: repeat }, () => say).join('<Pause length="1"/>');
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Pause length="1"/>${body}</Response>`;
}

/**
 * Pure guardrail check, so the rules are testable without placing calls.
 * @param {{config:any, alert:any, now?:number, callsToday:number, lastCallTs:number|null}} input
 * @returns {{ok:boolean, reason:string|null}}
 */
export function shouldCall({ config, alert, now = Date.now(), callsToday, lastCallTs }) {
  const phone = config.notifications.phone;
  if (!phone.enabled) return { ok: false, reason: "phone alerts disabled" };
  if (levelRank(alert.level) < levelRank(phone.minLevel)) {
    return { ok: false, reason: `level ${alert.level} below ${phone.minLevel}` };
  }
  if (callsToday >= phone.maxCallsPerDay) {
    return { ok: false, reason: `daily cap reached (${phone.maxCallsPerDay})` };
  }
  if (lastCallTs !== null && now - lastCallTs < phone.minMinutesBetweenCalls * 60_000) {
    const minutes = Math.ceil((phone.minMinutesBetweenCalls * 60_000 - (now - lastCallTs)) / 60_000);
    return { ok: false, reason: `last call was too recent (${minutes} min to go)` };
  }
  if (phone.quietHours?.enabled) {
    const hour = new Date(now).getHours();
    const { start, end } = phone.quietHours;
    const inQuiet = start < end ? hour >= start && hour < end : hour >= start || hour < end;
    const magnitude = Math.abs(alert.changePercent ?? 0);
    if (inQuiet && magnitude < (phone.quietHoursOverridePercent ?? Infinity)) {
      return { ok: false, reason: `quiet hours (${start}:00-${end}:00)` };
    }
  }
  return { ok: true, reason: null };
}

/** @param {string} template @param {Record<string,string>} values */
export function renderTemplate(template, values) {
  return template.replace(/\{\{(\w+)\}\}/g, (_match, key) => String(values[key] ?? ""));
}

/**
 * @param {{config:any, store:any, fetchImpl?: typeof fetch}} options
 */
export function createPhoneChannel({ config, store, fetchImpl = fetch }) {
  const phone = config.notifications.phone;

  function configured() {
    if (phone.provider === "twilio") {
      const { accountSid, authToken, from, to } = phone.twilio;
      return Boolean(accountSid && authToken && from && to);
    }
    if (phone.provider === "custom") return Boolean(phone.custom.url && phone.custom.to);
    return false;
  }

  async function placeTwilioCall(message) {
    const { accountSid, authToken, from, to, voice, language, twimlUrl, statusCallback, timeout } =
      phone.twilio;
    const params = new URLSearchParams({ To: to, From: from });
    if (twimlUrl) {
      params.set("Url", twimlUrl);
    } else {
      params.set("Twiml", buildTwiml(message, { voice, language, repeat: phone.repeatMessage }));
    }
    if (statusCallback) params.set("StatusCallback", statusCallback);
    if (timeout) params.set("Timeout", String(timeout));

    const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Calls.json`;
    if (phone.dryRun) {
      log.info(`[phone] dry run, would POST ${url}: ${params.toString()}`);
      return { sid: "dry-run", status: "dry-run" };
    }
    const response = await fetchImpl(url, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: params.toString(),
      signal: AbortSignal.timeout(20000),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(`twilio ${response.status}: ${payload.message ?? "call failed"}`);
    }
    return { sid: payload.sid ?? null, status: payload.status ?? "queued" };
  }

  async function placeCustomCall(message, alert, item) {
    const custom = phone.custom;
    const body = renderTemplate(custom.bodyTemplate ?? "", {
      message,
      item: item?.name ?? String(alert.itemId),
      price: String(alert.price ?? ""),
      level: alert.level,
      to: custom.to ?? "",
    });
    const url = renderTemplate(custom.url, { message: encodeURIComponent(message), to: custom.to ?? "" });
    if (phone.dryRun) {
      log.info(`[phone] dry run, would ${custom.method} ${url}: ${body}`);
      return { status: "dry-run" };
    }
    const response = await fetchImpl(url, {
      method: custom.method ?? "POST",
      headers: { "Content-Type": "application/json", ...(custom.headers ?? {}) },
      body: custom.method === "GET" ? undefined : body,
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw new Error(`custom provider responded ${response.status}`);
    return { status: String(response.status) };
  }

  return {
    name: "phone",
    /** @param {any} alert @param {any} item */
    async send(alert, item) {
      const now = Date.now();
      const verdict = shouldCall({
        config,
        alert,
        now,
        callsToday: store.countNotifications("phone", now - DAY_MS),
        lastCallTs: store.lastNotification("phone")?.ts ?? null,
      });
      if (!verdict.ok) return { status: "skipped", detail: verdict.reason };
      if (!configured()) return { status: "skipped", detail: "phone provider not configured" };

      const message = formatSpoken(alert, item);
      const result =
        phone.provider === "twilio"
          ? await placeTwilioCall(message)
          : await placeCustomCall(message, alert, item);
      return { status: "sent", detail: JSON.stringify({ provider: phone.provider, ...result }) };
    },
    /** Used by `watcher test-call`. */
    async test(message = "This is a test call from your Roblox limited watcher. Everything works.") {
      if (!configured()) throw new Error("phone provider is not configured");
      return phone.provider === "twilio"
        ? placeTwilioCall(message)
        : placeCustomCall(message, { level: "critical", price: 0, itemId: 0 }, { name: "test" });
    },
    configured,
  };
}
