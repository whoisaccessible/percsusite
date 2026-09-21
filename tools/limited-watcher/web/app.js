/**
 * Dashboard front end. No build step, no dependencies: the API returns JSON,
 * this file renders it and draws the chart as inline SVG.
 */

const state = { items: [], selectedId: null, range: "24h", alerts: [] };

const $ = (selector) => document.querySelector(selector);

const robux = (value) =>
  value === null || value === undefined ? "—" : `${Math.round(value).toLocaleString("en-US")} R$`;

const pct = (value) =>
  value === null || value === undefined ? "—" : `${value > 0 ? "+" : ""}${value.toFixed(1)}%`;

const shortRobux = (value) =>
  value >= 10000 ? `${(value / 1000).toFixed(0)}k` : `${(value / 1000).toFixed(1)}k`;

const humanDuration = (ms) => {
  if (ms === null || ms === undefined) return "—";
  const minutes = Math.round(ms / 60000);
  if (minutes < 1) return `${Math.round(ms / 1000)}s`;
  if (minutes < 90) return `${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours}h`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
};

const ago = (ts) => {
  if (!ts) return "never";
  const seconds = Math.round((Date.now() - ts) / 1000);
  if (seconds < 90) return `${seconds}s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 90) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours}h ago` : `${Math.round(hours / 24)}d ago`;
};

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    throw new Error(detail.error ?? `request failed (${response.status})`);
  }
  return response.json();
}

// ---------------------------------------------------------------- rendering

/** Rolimons flags, shown next to the item name. */
function metaTags(meta) {
  if (!meta) return "";
  const tags = [];
  if (meta.projected) tags.push('<span class="tag projected">projected</span>');
  if (meta.rare) tags.push('<span class="tag rare">rare</span>');
  if (meta.hyped) tags.push('<span class="tag hyped">hyped</span>');
  return tags.join("");
}

function renderItems() {
  const container = $("#items");
  if (!state.items.length) {
    container.innerHTML = '<p class="muted">Watchlist is empty. Add an item to start collecting.</p>';
    return;
  }
  container.innerHTML = state.items
    .map((item) => {
      const price = item.latest?.price ?? null;
      const zone = item.zone ?? "above";
      const selected = item.id === state.selectedId ? " selected" : "";
      return `
        <article class="item-card zone-${zone}${selected}" data-id="${item.id}">
          <h3>${escapeHtml(item.name)}${metaTags(item.meta)}</h3>
          <div class="price">${robux(price)} <small>${ago(item.latest?.ts)}</small></div>
          <div class="row"><span>RAP</span><span>${robux(item.latest?.rap)}</span></div>
          <div class="row"><span>Value</span><span>${robux(item.meta?.value)}</span></div>
          <div class="row"><span>Lowest observed</span><span>${robux(item.stats?.lowest)}</span></div>
          <div class="row"><span>24h high</span><span>${robux(item.window24h?.high)}</span></div>
          <div class="row"><span>Target</span><span>${robux(item.target)}</span></div>
          <div class="row"><span>Buy zone</span><span>${robux(item.buyZone)}</span></div>
          <div class="row"><span>Critical</span><span>${robux(item.critical)}</span></div>
          <div class="row"><span>Listings</span><span>${item.latest?.listingCount ?? "—"}</span></div>
          <div class="row"><span>Sold 24h</span><span>${item.sales24h?.count ?? 0}</span></div>
        </article>`;
    })
    .join("");
}

function renderAlerts() {
  const container = $("#alerts");
  if (!state.alerts.length) {
    container.innerHTML = '<p class="muted">No alerts recorded yet.</p>';
    return;
  }
  container.innerHTML = state.alerts
    .slice(0, 50)
    // No stray whitespace inside .alert: it renders with white-space: pre-wrap.
    .map(
      (alert) =>
        `<div class="alert level-${alert.level}"><time>${new Date(alert.ts).toLocaleString()}</time>` +
        `${escapeHtml(alert.message ?? alert.title ?? "")}</div>`,
    )
    .join("");
}

function renderStats(analytics) {
  const { item, latest, stats, window24h, changes, meta } = analytics;
  const rows = [
    ["Current", robux(latest?.price)],
    ["RAP", robux(latest?.rap)],
    ["Rolimons value", robux(meta?.value)],
    ["vs value", analytics.valueGap ? pct(analytics.valueGap.percent) : "—"],
    ["Demand", meta?.demand ?? "—"],
    ["Trend", meta?.trend ?? "—"],
    ["Lowest observed", robux(stats?.lowest)],
    ["Highest observed", robux(stats?.highest)],
    ["24h high", robux(window24h?.high)],
    ["24h low", robux(window24h?.low)],
    ["24h average", robux(window24h?.average)],
    ["Change 1h", changes["1h"] ? pct(changes["1h"].percent) : "—"],
    ["Change 24h", changes["24h"] ? pct(changes["24h"].percent) : "—"],
    ["Change 7d", changes["7d"] ? pct(changes["7d"].percent) : "—"],
    ["Target", robux(item.target)],
    ["Buy zone", robux(item.buyZone)],
    ["Critical", robux(item.critical)],
    ["Snapshots", String(stats?.samples ?? 0)],
  ];
  $("#detail-stats").innerHTML = rows
    .map(([label, value]) => `<div class="row"><span>${label}</span><span>${value}</span></div>`)
    .join("");
}

function renderChart(snapshots, item) {
  const container = $("#chart");
  const points = snapshots.filter((snapshot) => typeof snapshot.price === "number");
  if (points.length < 2) {
    container.innerHTML = '<p class="muted">Not enough snapshots in this range yet.</p>';
    return;
  }
  const width = Math.max(320, container.clientWidth || 640);
  const height = 260;
  const pad = { top: 14, right: 58, bottom: 22, left: 10 };

  const thresholds = [item.target, item.buyZone, item.critical].filter((value) => typeof value === "number");
  const prices = points.map((point) => point.price);
  const min = Math.min(...prices, ...thresholds);
  const max = Math.max(...prices, ...thresholds);
  const span = max - min || 1;
  const t0 = points[0].ts;
  const t1 = points[points.length - 1].ts;
  const scaleX = (ts) => pad.left + ((ts - t0) / (t1 - t0 || 1)) * (width - pad.left - pad.right);
  const scaleY = (price) => pad.top + (1 - (price - min) / span) * (height - pad.top - pad.bottom);

  const line = points
    .map(
      (point, index) =>
        `${index ? "L" : "M"}${scaleX(point.ts).toFixed(1)} ${scaleY(point.price).toFixed(1)}`,
    )
    .join(" ");
  const area = `${line} L${scaleX(t1).toFixed(1)} ${height - pad.bottom} L${scaleX(t0).toFixed(1)} ${height - pad.bottom} Z`;

  // Zone labels sit inside the plot so they cannot collide with the price axis.
  const zoneLine = (value, color, label) =>
    typeof value === "number"
      ? `<line x1="${pad.left}" x2="${width - pad.right}" y1="${scaleY(value)}" y2="${scaleY(value)}"
            stroke="${color}" stroke-dasharray="4 4" stroke-width="1" opacity="0.8" />
         <text x="${pad.left + 4}" y="${scaleY(value) - 4}" fill="${color}" font-size="10">${label} ${Math.round(value).toLocaleString("en-US")}</text>`
      : "";

  const ticks = 4;
  const gridLines = Array.from({ length: ticks + 1 }, (_unused, index) => {
    const price = min + (span * index) / ticks;
    const y = scaleY(price);
    return `<line x1="${pad.left}" x2="${width - pad.right}" y1="${y}" y2="${y}" stroke="#1d2731" stroke-width="1" />
            <text x="${width - pad.right + 6}" y="${y + 4}" fill="#5c7185" font-size="10">${Math.round(price).toLocaleString("en-US")}</text>`;
  }).join("");

  const last = points[points.length - 1];
  const lowest = points.reduce((best, point) => (point.price < best.price ? point : best), points[0]);

  container.innerHTML = `
    <svg viewBox="0 0 ${width} ${height}" width="100%" height="${height}" role="img" aria-label="price chart">
      <defs>
        <linearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#4ea1ff" stop-opacity="0.35" />
          <stop offset="100%" stop-color="#4ea1ff" stop-opacity="0" />
        </linearGradient>
      </defs>
      ${gridLines}
      <path d="${area}" fill="url(#fill)" />
      <path d="${line}" fill="none" stroke="#4ea1ff" stroke-width="1.6" />
      ${zoneLine(item.target, "#eab308", "target")}
      ${zoneLine(item.buyZone, "#f97316", "buy")}
      ${zoneLine(item.critical, "#ef4444", "critical")}
      <circle cx="${scaleX(lowest.ts)}" cy="${scaleY(lowest.price)}" r="3" fill="#22c55e" />
      <circle cx="${scaleX(last.ts)}" cy="${scaleY(last.price)}" r="3.5" fill="#dbe7f3" />
      <text x="${pad.left}" y="${height - 6}" fill="#5c7185" font-size="10">${new Date(t0).toLocaleString()}</text>
      <text x="${width - pad.right}" y="${height - 6}" fill="#5c7185" font-size="10" text-anchor="end">${new Date(t1).toLocaleString()}</text>
    </svg>`;
}

function renderHourly(hourly) {
  $("#hourly-verdict").className = `verdict ${hourly.verdict}`;
  $("#hourly-verdict").textContent = hourly.summary;
  const hours = hourly.hours.filter((hour) => hour.samples > 0);
  if (!hours.length) {
    $("#hourly").innerHTML = '<p class="muted">No hourly data yet.</p>';
    return;
  }
  const deviations = hours.map((hour) => hour.deviationPercent);
  const extreme = Math.max(...deviations.map(Math.abs)) || 1;
  const cheap = new Set(hourly.cheapestHours ?? []);
  const dear = new Set(hourly.dearestHours ?? []);
  $("#hourly").innerHTML = `<div class="bars">${hours
    .map((hour) => {
      const width = (Math.abs(hour.deviationPercent) / extreme) * 100;
      const cls = cheap.has(hour.hour) ? "cheap" : dear.has(hour.hour) ? "dear" : "";
      return `<div class="bar-row">
          <span>${String(hour.hour).padStart(2, "0")}:00</span>
          <span class="bar-track"><span class="bar ${cls}" style="width:${Math.max(width, 2)}%"></span></span>
          <span>${robux(hour.averagePrice)}</span>
        </div>`;
    })
    .join("")}</div>`;
}

function renderDistribution(distribution) {
  if (!distribution.buckets.length) {
    $("#distribution").innerHTML = '<p class="muted">No data yet.</p>';
    return;
  }
  const max = Math.max(...distribution.buckets.map((bucket) => bucket.count)) || 1;
  $("#distribution").innerHTML = `<div class="bars">${distribution.buckets
    .map(
      (bucket) => `<div class="bar-row">
        <span>${shortRobux(bucket.from)}</span>
        <span class="bar-track"><span class="bar" style="width:${(bucket.count / max) * 100}%"></span></span>
        <span>${(bucket.share * 100).toFixed(1)}%</span>
      </div>`,
    )
    .join("")}</div>`;
}

function renderVelocity(velocity, saleVelocity) {
  const sales = saleVelocity?.["24h"];
  const sales7d = saleVelocity?.["7d"];
  const salesRows = sales
    ? `<div class="row"><span>Sales seen (24h)</span><span>${sales.count}</span></div>
       <div class="row"><span>Sales per hour (24h)</span><span>${sales.perHour}</span></div>
       <div class="row"><span>Median sale (24h)</span><span>${robux(sales.medianPrice)}</span></div>
       <div class="row"><span>Sold in your zone (7d)</span><span>${sales7d?.inZone ?? 0} of ${sales7d?.count ?? 0}</span></div>`
    : "";
  if (!velocity.observed) {
    $("#velocity").innerHTML =
      salesRows +
      '<p class="muted">Listing lifetimes need a Roblox cookie; the sale numbers above come from Rolimons.</p>';
    return;
  }
  $("#velocity").innerHTML = `
    ${salesRows}
    <div class="row"><span>Listings gone (7d)</span><span>${velocity.observed}</span></div>
    <div class="row"><span>Median time on market</span><span>${humanDuration(velocity.medianLifetimeMs)}</span></div>
    <div class="row"><span>Fastest</span><span>${humanDuration(velocity.fastestMs)}</span></div>
    <div class="row"><span>Disappearing per hour</span><span>${velocity.perHour}</span></div>
    <div class="row"><span>At or below ${robux(velocity.cheapReference)}</span><span>${humanDuration(velocity.cheapMedianMs)}</span></div>`;
}

function renderListings(listings) {
  if (!listings.length) {
    $("#listings").innerHTML = '<p class="muted">No listing data (needs a Roblox cookie).</p>';
    return;
  }
  $("#listings").innerHTML = `<table>
    <thead><tr><th>#</th><th>Price</th><th>Seller</th></tr></thead>
    <tbody>${listings
      .map(
        (listing) =>
          `<tr><td>${listing.rank}</td><td>${robux(listing.price)}</td><td>${escapeHtml(listing.sellerName ?? "—")}</td></tr>`,
      )
      .join("")}</tbody></table>`;
}

function renderSales(sales, zone) {
  if (!sales?.length) {
    $("#sales").innerHTML =
      '<p class="muted">No sales recorded yet. They appear once Rolimons reports a sale for this item.</p>';
    return;
  }
  $("#sales").innerHTML = `<table>
    <thead><tr><th>When</th><th>Price</th><th>RAP</th></tr></thead>
    <tbody>${sales
      .slice(0, 12)
      .map(
        (sale) =>
          `<tr><td>${ago(sale.ts)}</td><td${
            zone && sale.price <= zone ? ' style="color:var(--buy)"' : ""
          }>${robux(sale.price)}</td><td>${robux(sale.oldRap)} → ${robux(sale.newRap)}</td></tr>`,
      )
      .join("")}</tbody></table>`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

// ------------------------------------------------------------------ loading

async function loadState() {
  const data = await api("/api/state");
  state.items = data.items;
  state.alerts = data.alerts;
  renderItems();
  renderAlerts();
  $("#status").textContent =
    `source: ${data.poll.source}${data.rolimons?.enabled ? " + rolimons" : ""} · ` +
    `every ${data.poll.intervalSeconds}s · ${data.items.length} item(s)`;
  $("#phone-status").textContent = data.phone.enabled
    ? `📞 phone alerts on (${data.phone.provider}, ≥ ${data.phone.minLevel}) · ${data.phone.callsToday}/${data.phone.maxCallsPerDay} calls today`
    : "📞 phone alerts off";
  if (state.selectedId === null && state.items.length) selectItem(state.items[0].id);
}

async function loadDetail() {
  if (state.selectedId === null) return;
  const [analytics, history] = await Promise.all([
    api(
      `/api/items/${state.selectedId}/analytics?range=${state.range}&offsetMinutes=${-new Date().getTimezoneOffset()}`,
    ),
    api(`/api/items/${state.selectedId}/history?range=${state.range}`),
  ]);
  $("#detail-panel").hidden = false;
  $("#detail-title").innerHTML = `${escapeHtml(analytics.item.name)}${metaTags(analytics.meta)}`;
  renderStats(analytics);
  renderChart(history.snapshots, analytics.item);
  renderHourly(analytics.hourly);
  renderDistribution(analytics.distribution);
  renderVelocity(analytics.velocity, analytics.saleVelocity);
  renderListings(analytics.listings);
  renderSales(analytics.sales, analytics.item.buyZone ?? analytics.item.target ?? null);
  // form.elements, not form.target: a form's `target` property is its HTML
  // target attribute, not the input named "target".
  const fields = $("#threshold-form").elements;
  fields.namedItem("target").value = analytics.item.target ?? "";
  fields.namedItem("buyZone").value = analytics.item.buyZone ?? "";
  fields.namedItem("critical").value = analytics.item.critical ?? "";
}

function selectItem(id) {
  state.selectedId = id;
  renderItems();
  void loadDetail();
}

// ------------------------------------------------------------------- events

$("#items").addEventListener("click", (event) => {
  const card = event.target.closest(".item-card");
  if (card) selectItem(Number(card.dataset.id));
});

$("#ranges").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-range]");
  if (!button) return;
  state.range = button.dataset.range;
  for (const other of $("#ranges").querySelectorAll("button")) other.classList.remove("active");
  button.classList.add("active");
  void loadDetail();
});

$("#toggle-add").addEventListener("click", () => {
  const form = $("#add-form");
  form.hidden = !form.hidden;
});

$("#add-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.target));
  const toNumber = (value) => (value === "" || value === undefined ? null : Number(value));
  try {
    await api("/api/items", {
      method: "POST",
      body: {
        id: Number(data.id),
        name: data.name,
        target: toNumber(data.target),
        buyZone: toNumber(data.buyZone),
        critical: toNumber(data.critical),
      },
    });
    event.target.reset();
    $("#add-form").hidden = true;
    await loadState();
  } catch (error) {
    alert(error.message);
  }
});

$("#threshold-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.target));
  const toNumber = (value) => (value === "" ? null : Number(value));
  await api(`/api/items/${state.selectedId}`, {
    method: "PATCH",
    body: {
      target: toNumber(data.target),
      buyZone: toNumber(data.buyZone),
      critical: toNumber(data.critical),
    },
  });
  await loadState();
  await loadDetail();
});

$("#remove-item").addEventListener("click", async () => {
  if (!confirm("Remove this item from the watchlist? Its price history is deleted too.")) return;
  await api(`/api/items/${state.selectedId}`, { method: "DELETE" });
  state.selectedId = null;
  $("#detail-panel").hidden = true;
  await loadState();
});

$("#collect").addEventListener("click", async () => {
  const button = $("#collect");
  button.disabled = true;
  button.textContent = "Collecting…";
  try {
    await api("/api/collect", { method: "POST" });
    await loadState();
    await loadDetail();
  } catch (error) {
    alert(error.message);
  } finally {
    button.disabled = false;
    button.textContent = "Collect now";
  }
});

const events = new EventSource("/api/events");
events.addEventListener("snapshot", () => void loadState());
events.addEventListener("alert", (event) => {
  const payload = JSON.parse(event.data);
  state.alerts.unshift(payload.alert);
  renderAlerts();
  if (payload.alert.level === "critical" && "Notification" in window) {
    if (Notification.permission === "granted") {
      new Notification(payload.alert.title ?? "Price alert", { body: payload.alert.message ?? "" });
    } else if (Notification.permission !== "denied") {
      void Notification.requestPermission();
    }
  }
});

void loadState();
setInterval(() => void loadState(), 60000);
window.addEventListener("resize", () => void loadDetail());
