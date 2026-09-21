# Roblox Limited Price Watcher

A monitoring and alerting tool for Roblox Limited prices. You put an item on a
watchlist with your own price zones, it collects prices around the clock, keeps
its own history in SQLite, and tells you — on the desktop, on your phone, or by
actually calling you — when the price moves into a zone you care about.

> **Monitoring only.** This tool never buys, lists, trades or automates anything
> on Roblox, and it contains nothing that tries to work around Roblox' systems.
> It reads public price endpoints, stores what it sees, and raises alerts. You
> get the alert; you decide and you buy manually.

```
   Roblox price endpoints      Rolimons (values + sale feed)
                       │        │
                       ▼        ▼
                 Data collector            (src/collector.js)
                       │
                       ▼
                  Price store              (src/db.js, SQLite)
                       │
              ┌────────┴────────┐
              ▼                 ▼
         Alert engine       Analytics      (src/alerts, src/analytics.js)
              │                 │
              ▼                 ▼
        Notifications      Dashboard       (src/notify, web/)
              │
     ┌────────┼─────────┬──────────┐
     ▼        ▼         ▼          ▼
  desktop   sound   push/webhook  PHONE CALL
```

## Requirements

Node.js 22.5 or newer (it uses the built-in `node:sqlite`). No npm install, no
dependencies.

## Quick start

```bash
cd tools/limited-watcher

# Try it with synthetic data first - nothing is fetched from Roblox.
node bin/watcher.js demo --days 14
node bin/watcher.js start --no-collect      # dashboard on http://127.0.0.1:8787

# Then go live:
rm -rf data                                  # drop the synthetic history
cp config.example.json config.json           # edit to taste
node bin/watcher.js add 1365767 --name "8-Bit Tabby Cat" \
  --target 7300 --buy-zone 7000 --critical 6500
node bin/watcher.js start
```

`start` runs the collector *and* the dashboard. `--no-server` gives you the
collector alone, `--no-collect` the dashboard alone.

## The zones

Per item you set three numbers. They map to the notification levels:

| Zone | Meaning | Level |
| --- | --- | --- |
| *(above everything)* | ordinary movement | 🟢 watch |
| `target` | watch price — getting interesting | 🟡 interesting |
| `buyZone` | your buy zone | 🟠 buy zone |
| `critical` | very low / act now | 🔴 critical |

```
🟡 8-Bit Tabby Cat
Price: 7,280 R$
Target: 7,300 R$

Price entered watch zone.
```

```
🚨 NEW RECORD LOW

8-Bit Tabby Cat
6,950 R$

Previous low: 7,000 R$
New low: 6,950 R$
```

## Rolimons

Rolimons fills the two gaps the Roblox endpoints leave: what the community
thinks an item is worth, and what copies actually sold for. It is enrichment,
never the price source — Rolimons does not publish the current cheapest
listing, so the lowest-listing price always comes from Roblox.

| What | Endpoint | Notes |
| --- | --- | --- |
| value, demand, trend, projected/hyped/rare | `www.rolimons.com/itemapi/itemdetails` | one request covers every limited; documented at 1 request/minute and cached server side, so the watcher refreshes every 5 minutes (`itemDetailsIntervalSeconds`, minimum 60) |
| observed sales | `www.rolimons.com/api/activity` | the public sale feed, polled once a round |

RAP is the mean of an item's last 10 sales, so a sale's price can be recovered
from how RAP moved: `price = 10 × (newRap − oldRap) + oldRap`. Both RAP values
are rounded before publication, so a recovered price is good to about ±5 R$ —
enough to see what the item is trading at, not an exact receipt.

That gives you, **without a Roblox cookie**:

- **Recent sales** per item, stored in the `sales` table and shown on the
  dashboard and in `watcher report`.
- **Sales-based market velocity** — sales per hour, median sale price, and how
  many sales landed inside your buy zone — alongside the listing-based velocity
  that does need a cookie.
- **Two extra alerts**: `value_gap` (price ≥10% below the community value) and
  `sale_in_zone` (a copy just sold at or below your buy zone — the market is
  trading where you want to buy, even if no listing is left).
- **Projected warnings.** Every alert for an item Rolimons flags as projected
  carries a line saying so, and `value_gap` skips projected items entirely:
  their value is exactly the part that is unreliable.
- **Name lookup** — `watcher search "tabby"` resolves an asset id from the
  Rolimons item list, no Roblox catalog request needed.

Values, demand and trend are community-maintained third-party opinions, not
market facts. Record lows stay based on prices this tool observed itself —
that is the point of collecting your own history. Turn the whole layer off with
`rolimons.enabled: false` or `WATCHER_ROLIMONS=0`; only the two read-only
endpoints above are used, never the trade-ad ones.

## Alert types

| Type | Fires when |
| --- | --- |
| `threshold` | the price enters one of your zones |
| `record_low` | the price is below anything **this tool** has recorded (needs `minSamplesForRecordLow` observations first, so a fresh database cannot cry wolf) |
| `percent_drop` | the price is ≥ 10% (configurable) below the 24h high |
| `rapid_drop` | the price fell ≥ 5% inside 20 minutes — `⚠️ RAPID DROP -8.9% in 14 minutes` |
| `smart` | the price is below the 24h average *and* several cheap listings are stacked up: *"8-Bit is 6.8% below its 24h average and currently has 3 listings below 7,100 R$"* |
| `value_gap` | the price is ≥10% below the Rolimons community value (projected items excluded) |
| `sale_in_zone` | an observed sale happened at or below your buy zone |
| `price_move` | ordinary movement, so the 🟢 feed is not empty |

Record lows are deliberately based on **your own collected history**, not on a
third-party number: the tool only calls something a record low if it watched it
happen.

Repeats are held back by a per-level cooldown, with two exceptions: a zone you
re-enter after leaving it, and a price materially lower than the one you were
last alerted about. So a price hovering at the edge of your buy zone does not
phone you every minute.

## Phone calls

Calls are their own notification layer, on top of desktop/sound/push/webhook,
because they wake you up. Two providers:

**Twilio** (Programmable Voice). The watcher posts inline TwiML, so you do not
need a public callback URL:

```bash
export TWILIO_ACCOUNT_SID=ACxxxxxxxx
export TWILIO_AUTH_TOKEN=xxxxxxxx
export TWILIO_FROM=+15550001111      # a number you own in Twilio
export ALERT_PHONE_TO=+4790000000    # your phone
export WATCHER_PHONE_ENABLED=1

node bin/watcher.js test-call        # rings you once, says a test sentence
```

**Custom** — any HTTP endpoint (a self-hosted gateway, another voice provider,
a phone running Tasker):

```json
"phone": {
  "enabled": true,
  "provider": "custom",
  "custom": {
    "url": "https://my-gateway.example/call",
    "method": "POST",
    "headers": { "X-Api-Key": "..." },
    "bodyTemplate": "{\"to\":\"{{to}}\",\"say\":\"{{message}}\"}",
    "to": "+4790000000"
  }
}
```

Guardrails, all configurable, all enforced before a call is placed:

- `minLevel` — 🔴 critical only, by default
- `minMinutesBetweenCalls` — default 15
- `maxCallsPerDay` — default 6
- `quietHours` — silent 01:00–07:00 unless the move is bigger than
  `quietHoursOverridePercent` (default 15%)
- `dryRun` — build and log the request without placing the call

The spoken message carries no emoji and no "R$": *"Price alert. 8-Bit Tabby Cat
just hit a new record low of 6,950 robux. The previous low was 7,000 robux."*

## Other channels

| Channel | Notes |
| --- | --- |
| `console` | always useful, on by default |
| `desktop` | `notify-send` / `osascript` / PowerShell balloon; a missing tool is logged, never fatal |
| `sound` | platform default, or your own `command` |
| `webhook` | `json`, `discord` or `slack` payloads |
| `push` | ntfy (self-hostable, no account) or Pushover — this is the "notification on my phone" layer |
| `phone` | see above |

Each channel has its own `minLevel`, so the terminal can see everything while
the phone only rings for 🔴.

## Dashboard

`http://127.0.0.1:8787` — watchlist cards with current price, RAP, Rolimons
value, observed low, 24h high, sales in the last day and your zones; a price chart with 1h / 6h / 24h / 7d / 30d ranges and
your zone lines drawn in; hour-of-day analysis; price distribution; market
velocity; the cheapest listings; recent sales; and a live alert feed
(server-sent events). Projected, rare and hyped items are badged.
Thresholds are editable inline, and items can be added or removed there.

It binds to localhost. If you expose it, set `server.token` (or `WATCHER_TOKEN`)
and every request will need `?token=` or an `X-Watcher-Token` header.

## Is it really cheaper during the day?

That hypothesis is tested, not assumed. `watcher report <id>` and the dashboard
both show:

```
  Average price by hour
  00:00     8,015 R$    1.05%  ████████████████████████
  ...
  14:00     7,848 R$   -1.06%  ▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁

  No significant time-of-day effect in the data so far: the 2.11% spread
  between hours is within what random daily movement produces
  (p = 0.1309, 672 samples over 8 days).
```

How it works: each day is detrended by its own median (so a week-long slide
cannot masquerade as "nights are expensive"), the residuals are grouped by hour,
and the spread between the cheapest and dearest hour is compared against a
**circular-shift permutation test** — each day's hour labels are rotated by a
random offset, which destroys the time-of-day alignment while preserving the
autocorrelation a price series always has. A plain shuffle would ignore that and
declare significance far too easily.

Below ~120 samples across 4 days it answers `insufficient_data` instead of
guessing. Verdicts are `insufficient_data`, `no_pattern` or `pattern_detected`.

Two other views, same spirit — description, not advice:

- **Price distribution** — how often the price has been in each band.
- **Market velocity** — how long listings survive before they disappear, and how
  fast the cheap ones go. Needs order book access (see below).

## Roblox access

| Data | Endpoint | Auth |
| --- | --- | --- |
| RAP, sales | `economy.roblox.com/v1/assets/{id}/resale-data` | no |
| name, lowest price | `catalog.roblox.com/v1/catalog/items/details` | no |
| individual listings | `economy.roblox.com/v1/assets/{id}/resellers` | `.ROBLOSECURITY` cookie |
| listings (new limiteds) | `apis.roblox.com/marketplace-sales/v1/item/{collectibleItemId}/resellers` | cookie |

Without a cookie everything still works — you get the catalog's lowest price and
RAP, just not the order book, so listing counts and market velocity stay empty.
With a cookie, set it in the `ROBLOSECURITY` environment variable rather than in
`config.json`, and remember that it is a full session token for your account:
keep it out of git, and revoke it by logging out if it leaks.

Be polite with the poll interval. 60s per item is plenty for manual trading;
the minimum accepted is 10s, and requests are spaced and jittered.

## CLI

```
watcher start                       collect on a schedule and serve the dashboard
watcher collect --once              one round, then exit
watcher add <assetId> [--name ...] [--target N] [--buy-zone N] [--critical N]
watcher search <keyword>            resolve a name to an asset id
watcher list                        the watchlist with current and lowest prices
watcher set <assetId> [--target N ...]
watcher remove <assetId>
watcher report <assetId> [--range 7d]
watcher alerts [--limit N]
watcher test-notify [--level critical]
watcher test-call                   place a test phone call
watcher demo [--days N] [--intraday 0.008]
watcher config                      effective configuration, secrets redacted
```

`demo` writes synthetic data (`--intraday 0` produces data with no time-of-day
effect, `--intraday 0.02` produces a clear one — useful for seeing both verdicts
of the hypothesis test). Delete `data/prices.db` before going live so synthetic
prices never end up in your real record lows.

## HTTP API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/state` | watchlist, latest snapshots, stats, recent alerts, phone status |
| GET | `/api/items/{id}/history?range=24h` | raw snapshots |
| GET | `/api/items/{id}/analytics?range=7d` | stats, hourly test, distribution, velocity, community value, sales |
| GET | `/api/items/{id}/sales?range=7d` | observed sales |
| GET | `/api/alerts?limit=50` | alert log |
| POST | `/api/items` | add an item |
| PATCH | `/api/items/{id}` | change thresholds / name / enabled |
| DELETE | `/api/items/{id}` | remove an item and its history |
| POST | `/api/collect` | force a collection round now |
| POST | `/api/test-notification` | send a fake alert through the channels |
| GET | `/api/events` | server-sent events: `snapshot`, `alert` |

## Data model

```
items          id, name, target, buy_zone, critical, enabled
snapshots      item_id, ts, price, rap, listing_count, sales_total, source
listings       snapshot_id, item_id, ts, rank, price, listing_key, seller
listing_events listing_key, price, first_seen, vanished_at, lifetime_ms
item_stats     lowest, lowest_at, previous_lowest, highest, highest_at, samples
sales          item_id, ts, price, old_rap, new_rap, uaid, source
item_meta      value, default_value, rap, demand, trend, projected, hyped, rare
alerts         item_id, ts, level, type, price, reference_price, message
notifications  alert_id, ts, channel, status, detail
```

Everything is local, in `data/prices.db`. Nothing leaves your machine except the
notifications you configure.

## Environment variables

| Variable | Effect |
| --- | --- |
| `ROBLOSECURITY` | Roblox cookie for order book access |
| `WATCHER_CONFIG` | config file path |
| `WATCHER_PORT`, `WATCHER_TOKEN` | dashboard port / access token |
| `WATCHER_WEBHOOK_URL` | enables the webhook channel |
| `NTFY_TOPIC` | enables ntfy push |
| `PUSHOVER_TOKEN`, `PUSHOVER_USER` | Pushover credentials |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` | Twilio credentials |
| `ALERT_PHONE_TO` | the number to call |
| `WATCHER_PHONE_ENABLED=1` | turns the phone layer on |
| `WATCHER_ROLIMONS=0` | turns the Rolimons layer off |
| `WATCHER_LOG_LEVEL` | `debug` / `info` / `warn` / `error` / `silent` |

## Tests

```bash
npm test        # node --test, 76 tests, no network
```

The suite covers the store, the alert rules and their cooldowns, the message
formats, the intraday hypothesis test (including that it reports "no pattern"
on pattern-free data), the Roblox and Rolimons sources against recorded API
shapes (array layouts, the RAP→price formula, caching and rate-limit
fallbacks), every notification channel, the phone guardrails and the HTTP API.

## Philosophy

Don't chase the price. Let the price come to you — keep the Robux liquid, let
the tool watch, and buy manually when it tells you the market came to your
number.
