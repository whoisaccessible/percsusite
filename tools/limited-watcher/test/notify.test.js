import { test } from "node:test";
import assert from "node:assert/strict";
import { createNotifier } from "../src/notify/index.js";
import { buildWebhookBody, createWebhookChannel } from "../src/notify/webhook.js";
import { createPushChannel } from "../src/notify/push.js";
import { memoryStore, testConfig, fakeFetch } from "./helpers.js";

const item = { id: 1365767, name: "8-Bit Tabby Cat" };
const alert = (level) => ({
  id: null,
  itemId: item.id,
  ts: Date.now(),
  level,
  type: "threshold",
  price: 6950,
  referencePrice: 7000,
  changePercent: -0.7,
  title: "test",
  message: "line one\nline two",
  payload: { zone: "buy_zone" },
});

test("a channel only sees alerts at or above its minimum level", async () => {
  const store = memoryStore();
  const seen = [];
  const config = testConfig({
    notifications: { webhook: { enabled: true, minLevel: "buy_zone", url: "https://example.test/hook" } },
  });
  const notifier = createNotifier({
    store,
    config,
    channels: {
      webhook: {
        name: "webhook",
        send: async (a) => {
          seen.push(a.level);
          return { status: "sent" };
        },
      },
    },
  });

  await notifier.dispatch(alert("interesting"), item);
  await notifier.dispatch(alert("buy_zone"), item);
  await notifier.dispatch(alert("critical"), item);
  assert.deepEqual(seen, ["buy_zone", "critical"]);
});

test("one failing channel does not stop the others, and both are logged", async () => {
  const store = memoryStore();
  const config = testConfig({
    notifications: {
      desktop: { enabled: true, minLevel: "watch" },
      webhook: { enabled: true, minLevel: "watch", url: "https://example.test/hook" },
    },
  });
  const notifier = createNotifier({
    store,
    config,
    channels: {
      desktop: {
        name: "desktop",
        send: async () => {
          throw new Error("no notify-send here");
        },
      },
      webhook: { name: "webhook", send: async () => ({ status: "sent", detail: "200" }) },
    },
  });

  const results = await notifier.dispatch(alert("critical"), item);
  assert.deepEqual(
    results.map((r) => [r.channel, r.status]),
    [
      ["desktop", "failed"],
      ["webhook", "sent"],
    ],
  );
  assert.equal(store.countNotifications("webhook", 0, "sent"), 1);
  assert.equal(store.countNotifications("desktop", 0, "failed"), 1);
});

test("webhook bodies are shaped per target", () => {
  const json = buildWebhookBody(alert("critical"), item, "json");
  assert.equal(json.item.name, "8-Bit Tabby Cat");
  assert.equal(json.level, "critical");

  const discord = buildWebhookBody(alert("critical"), item, "discord");
  assert.equal(discord.embeds[0].color, 0xef4444);
  assert.match(discord.embeds[0].title, /8-Bit Tabby Cat - 6,950 R\$/);

  const slack = buildWebhookBody(alert("buy_zone"), item, "slack");
  assert.match(slack.text, /```line one/);
});

test("the webhook channel posts JSON and reports a bad status", async () => {
  const config = testConfig({
    notifications: {
      webhook: { enabled: true, minLevel: "watch", url: "https://example.test/hook", format: "json" },
    },
  });
  const ok = fakeFetch(() => ({ status: 204 }));
  assert.equal(
    (await createWebhookChannel({ config, fetchImpl: ok }).send(alert("critical"), item)).status,
    "sent",
  );
  assert.equal(JSON.parse(ok.calls[0].body).price, 6950);

  const bad = fakeFetch(() => ({ ok: false, status: 500 }));
  await assert.rejects(
    () => createWebhookChannel({ config, fetchImpl: bad }).send(alert("critical"), item),
    /webhook responded 500/,
  );
});

test("push maps levels to ntfy priorities", async () => {
  const config = testConfig({
    notifications: {
      push: {
        enabled: true,
        minLevel: "watch",
        provider: "ntfy",
        ntfy: { server: "https://ntfy.sh", topic: "limiteds" },
      },
    },
  });
  const fetchImpl = fakeFetch();
  const channel = createPushChannel({ config, fetchImpl });

  await channel.send(alert("critical"), item);
  await channel.send(alert("watch"), item);
  assert.equal(fetchImpl.calls[0].url, "https://ntfy.sh/limiteds");
  assert.equal(fetchImpl.calls[0].headers.Priority, "urgent");
  assert.equal(fetchImpl.calls[1].headers.Priority, "low");
});
