import { Store } from "../src/db.js";
import { loadConfig } from "../src/config.js";

/** A config that touches nothing external: every channel starts off. */
export function testConfig(overrides = {}) {
  const off = {
    console: { enabled: false },
    desktop: { enabled: false },
    sound: { enabled: false },
    webhook: { enabled: false },
    push: { enabled: false },
    phone: { enabled: false },
  };
  return loadConfig({
    configPath: "/nonexistent/config.json",
    overrides: {
      dataDir: "/tmp/limited-watcher-test",
      ...overrides,
      notifications: { ...off, ...(overrides.notifications ?? {}) },
    },
  });
}

export function memoryStore() {
  return new Store(":memory:");
}

/** Records every request instead of performing it. */
export function fakeFetch(handler) {
  const calls = [];
  const impl = async (url, init = {}) => {
    calls.push({ url: String(url), ...init });
    const result = (await handler?.(String(url), init)) ?? {};
    return {
      ok: result.ok ?? true,
      status: result.status ?? 200,
      json: async () => result.body ?? {},
      text: async () => JSON.stringify(result.body ?? {}),
    };
  };
  impl.calls = calls;
  return impl;
}

/** Fill a store with a price series. */
export function seed(store, itemId, prices, { start = 0, stepMs = 600_000 } = {}) {
  prices.forEach((price, index) => {
    store.insertSnapshot(itemId, { ts: start + index * stepMs, price, rap: price - 300 });
  });
}
