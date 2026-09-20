import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildTwiml,
  escapeXml,
  shouldCall,
  renderTemplate,
  createPhoneChannel,
} from "../src/notify/phone.js";
import { memoryStore, testConfig, fakeFetch } from "./helpers.js";

function phoneConfig(overrides = {}) {
  return testConfig({
    notifications: {
      phone: {
        enabled: true,
        minLevel: "critical",
        provider: "twilio",
        maxCallsPerDay: 3,
        minMinutesBetweenCalls: 15,
        quietHours: { enabled: false, start: 1, end: 7 },
        quietHoursOverridePercent: 15,
        repeatMessage: 2,
        twilio: {
          accountSid: "AC123",
          authToken: "secret",
          from: "+15550001111",
          to: "+15550002222",
          voice: "Polly.Joanna",
          language: "en-US",
          timeout: 30,
        },
        ...overrides,
      },
    },
  });
}

const criticalAlert = {
  id: 1,
  itemId: 1365767,
  ts: Date.now(),
  level: "critical",
  type: "record_low",
  price: 6950,
  referencePrice: 7000,
  changePercent: -0.7,
  payload: {},
};
const item = { id: 1365767, name: "8-Bit Tabby Cat" };

test("TwiML escapes the message and repeats it", () => {
  const twiml = buildTwiml('Price < 7000 & "cheap"', { repeat: 2 });
  assert.match(twiml, /<Response>/);
  assert.equal((twiml.match(/<Say /g) ?? []).length, 2);
  assert.match(twiml, /Price &lt; 7000 &amp; &quot;cheap&quot;/);
  assert.equal(escapeXml("<a>"), "&lt;a&gt;");
});

test("TwiML repeat count is clamped", () => {
  assert.equal((buildTwiml("x", { repeat: 99 }).match(/<Say /g) ?? []).length, 5);
  assert.equal((buildTwiml("x", { repeat: 0 }).match(/<Say /g) ?? []).length, 1);
});

test("calls are gated by level, gap, daily cap and quiet hours", () => {
  const config = phoneConfig();
  const now = Date.parse("2026-09-20T12:00:00Z");

  assert.equal(shouldCall({ config, alert: criticalAlert, now, callsToday: 0, lastCallTs: null }).ok, true);

  assert.match(
    shouldCall({
      config,
      alert: { ...criticalAlert, level: "buy_zone" },
      now,
      callsToday: 0,
      lastCallTs: null,
    }).reason,
    /below critical/,
  );
  assert.match(
    shouldCall({ config, alert: criticalAlert, now, callsToday: 3, lastCallTs: null }).reason,
    /daily cap/,
  );
  assert.match(
    shouldCall({ config, alert: criticalAlert, now, callsToday: 0, lastCallTs: now - 60_000 }).reason,
    /too recent/,
  );

  const disabled = phoneConfig({ enabled: false });
  assert.equal(
    shouldCall({ config: disabled, alert: criticalAlert, now, callsToday: 0, lastCallTs: null }).ok,
    false,
  );
});

test("quiet hours hold calls back unless the drop is big enough", () => {
  const config = phoneConfig({ quietHours: { enabled: true, start: 1, end: 7 } });
  // 03:00 local time, whatever the machine's zone is.
  const night = new Date();
  night.setHours(3, 0, 0, 0);
  const now = night.getTime();

  const held = shouldCall({ config, alert: criticalAlert, now, callsToday: 0, lastCallTs: null });
  assert.equal(held.ok, false);
  assert.match(held.reason, /quiet hours/);

  const huge = { ...criticalAlert, changePercent: -22 };
  assert.equal(shouldCall({ config, alert: huge, now, callsToday: 0, lastCallTs: null }).ok, true);
});

test("a Twilio call posts inline TwiML with basic auth", async () => {
  const store = memoryStore();
  const fetchImpl = fakeFetch(() => ({ body: { sid: "CA999", status: "queued" } }));
  const channel = createPhoneChannel({ config: phoneConfig(), store, fetchImpl });

  const result = await channel.send(criticalAlert, item);
  assert.equal(result.status, "sent");

  const [call] = fetchImpl.calls;
  assert.equal(call.url, "https://api.twilio.com/2010-04-01/Accounts/AC123/Calls.json");
  assert.equal(call.method, "POST");
  assert.equal(call.headers.Authorization, `Basic ${Buffer.from("AC123:secret").toString("base64")}`);

  const params = new URLSearchParams(call.body);
  assert.equal(params.get("To"), "+15550002222");
  assert.equal(params.get("From"), "+15550001111");
  assert.match(params.get("Twiml"), /new record low of 6,950 robux/);
  assert.equal(params.get("Timeout"), "30");
});

test("dry run builds the request but places no call", async () => {
  const store = memoryStore();
  const fetchImpl = fakeFetch();
  const channel = createPhoneChannel({ config: phoneConfig({ dryRun: true }), store, fetchImpl });
  const result = await channel.send(criticalAlert, item);
  assert.equal(result.status, "sent");
  assert.match(result.detail, /dry-run/);
  assert.equal(fetchImpl.calls.length, 0);
});

test("an unconfigured provider is skipped, not an error", async () => {
  const store = memoryStore();
  const config = phoneConfig({ twilio: { accountSid: null, authToken: null, from: null, to: null } });
  const channel = createPhoneChannel({ config, store, fetchImpl: fakeFetch() });
  const result = await channel.send(criticalAlert, item);
  assert.equal(result.status, "skipped");
  assert.match(result.detail, /not configured/);
});

test("the custom provider fills its body template", async () => {
  const store = memoryStore();
  const fetchImpl = fakeFetch();
  const config = phoneConfig({
    provider: "custom",
    custom: {
      url: "https://gateway.example/call",
      method: "POST",
      headers: { "X-Key": "abc" },
      bodyTemplate: '{"to":"{{to}}","say":"{{message}}","item":"{{item}}"}',
      to: "+4790000000",
    },
  });
  const channel = createPhoneChannel({ config, store, fetchImpl });
  const result = await channel.send(criticalAlert, item);

  assert.equal(result.status, "sent");
  const [call] = fetchImpl.calls;
  assert.equal(call.url, "https://gateway.example/call");
  assert.equal(call.headers["X-Key"], "abc");
  const body = JSON.parse(call.body);
  assert.equal(body.to, "+4790000000");
  assert.equal(body.item, "8-Bit Tabby Cat");
  assert.match(body.say, /record low/);
  assert.equal(renderTemplate("{{a}}-{{missing}}", { a: 1 }), "1-");
});

test("the guardrails read from the notification log", async () => {
  const store = memoryStore();
  const fetchImpl = fakeFetch(() => ({ body: { sid: "CA1", status: "queued" } }));
  const channel = createPhoneChannel({ config: phoneConfig(), store, fetchImpl });

  const first = await channel.send(criticalAlert, item);
  assert.equal(first.status, "sent");
  store.recordNotification(null, "phone", "sent", first.detail);

  const second = await channel.send(criticalAlert, item);
  assert.equal(second.status, "skipped");
  assert.match(second.detail, /too recent/);
  assert.equal(fetchImpl.calls.length, 1);
});
