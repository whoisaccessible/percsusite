/** Alert text rendering: the shapes the notifications, CLI and dashboard use. */

export const LEVEL_EMOJI = {
  watch: "🟢",
  interesting: "🟡",
  buy_zone: "🟠",
  critical: "🔴",
};

export const LEVEL_LABEL = {
  watch: "Watch",
  interesting: "Interesting",
  buy_zone: "Buy zone",
  critical: "Critical",
};

/** @param {number|null|undefined} value */
export function robux(value) {
  if (value === null || value === undefined) return "-";
  return `${Math.round(value).toLocaleString("en-US")} R$`;
}

/** @param {number|null|undefined} percent */
export function percent(value) {
  if (value === null || value === undefined) return "-";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(1)}%`;
}

/** @param {number} ms */
export function duration(ms) {
  const minutes = Math.round(ms / 60000);
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours < 24) return rest ? `${hours}h ${rest}m` : `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d ${hours % 24}h`;
}

/**
 * The multi-line body used by desktop, console and webhook notifications.
 * @param {any} alert @param {any} item
 */
export function formatAlert(alert, item) {
  const emoji = LEVEL_EMOJI[alert.level] ?? "";
  const name = item?.name ?? `item ${alert.itemId}`;
  const lines = [];

  switch (alert.type) {
    case "record_low":
      lines.push("🚨 NEW RECORD LOW", "", name, robux(alert.price), "");
      lines.push(`Previous low: ${robux(alert.referencePrice)}`);
      lines.push(`New low: ${robux(alert.price)}`);
      break;

    case "rapid_drop":
      lines.push(
        `⚠️ RAPID DROP`,
        `${percent(alert.changePercent)} in ${duration(alert.payload?.windowMs ?? 0)}`,
      );
      lines.push("", name, `Current: ${robux(alert.price)}`, `Was: ${robux(alert.referencePrice)}`);
      break;

    case "percent_drop":
      lines.push(`${emoji} ${name}`, "PRICE DROP", "");
      lines.push(`Current: ${robux(alert.price)}`);
      lines.push(`${alert.payload?.windowHours ?? 24}h high: ${robux(alert.referencePrice)}`);
      lines.push(`Drop: ${percent(alert.changePercent)}`);
      break;

    case "threshold": {
      const zone = alert.payload?.zone;
      if (zone === "critical" || zone === "buy_zone") {
        lines.push(`${emoji} ${name}`, "PRICE ALERT", "");
        lines.push(`Current: ${robux(alert.price)}`);
        lines.push(`Target: ${robux(alert.referencePrice)}`);
        if (alert.changePercent !== null && alert.changePercent !== undefined) {
          lines.push(`Drop: ${percent(alert.changePercent)}`);
        }
        lines.push("", zone === "critical" ? "Critical zone reached." : "Buy zone reached.");
      } else {
        lines.push(
          `${emoji} ${name}`,
          `Price: ${robux(alert.price)}`,
          `Target: ${robux(alert.referencePrice)}`,
        );
        lines.push("", "Price entered watch zone.");
      }
      break;
    }

    case "smart":
    case "value_gap":
    case "sale_in_zone":
      lines.push(`${emoji} ${name}`, "", alert.message ?? "");
      if (alert.type === "value_gap") {
        lines.push("", `Current: ${robux(alert.price)}`, `Rolimons value: ${robux(alert.referencePrice)}`);
      }
      break;

    default:
      lines.push(`${emoji} ${name}`, `Price: ${robux(alert.price)}`);
      if (alert.message) lines.push("", alert.message);
  }

  if (alert.payload?.isRecordLow && alert.type !== "record_low") {
    lines.push("", "New recorded low.");
  }
  if (alert.payload?.projected) {
    lines.push("", "⚠️ Rolimons flags this item as projected - treat its value with suspicion.");
  }
  return lines.join("\n").trim();
}

/** One-line summary: notification titles, push subjects, CLI feed. */
export function formatHeadline(alert, item) {
  const emoji = LEVEL_EMOJI[alert.level] ?? "";
  const name = item?.name ?? `item ${alert.itemId}`;
  switch (alert.type) {
    case "record_low":
      return `🚨 ${name} - new record low ${robux(alert.price)}`;
    case "rapid_drop":
      return `⚠️ ${name} ${percent(alert.changePercent)} in ${duration(alert.payload?.windowMs ?? 0)}`;
    case "percent_drop":
      return `${emoji} ${name} ${percent(alert.changePercent)} from ${alert.payload?.windowHours ?? 24}h high`;
    case "value_gap":
      return `${emoji} ${name} ${percent(alert.changePercent)} vs Rolimons value ${robux(alert.referencePrice)}`;
    case "sale_in_zone":
      return `${emoji} ${name} sold at ${robux(alert.price)} - inside your zone`;
    default:
      return `${emoji} ${name} ${robux(alert.price)}`;
  }
}

/**
 * What a phone call says out loud. No emoji, no "R$", spelled out so it is
 * understandable at 2am through a phone speaker.
 * @param {any} alert @param {any} item
 */
export function formatSpoken(alert, item) {
  const name = item?.name ?? `item ${alert.itemId}`;
  const price = Math.round(alert.price ?? 0).toLocaleString("en-US");
  switch (alert.type) {
    case "record_low":
      return (
        `Price alert. ${name} just hit a new record low of ${price} robux. ` +
        `The previous low was ${Math.round(alert.referencePrice ?? 0).toLocaleString("en-US")} robux.`
      );
    case "rapid_drop":
      return (
        `Price alert. ${name} dropped ${Math.abs(alert.changePercent ?? 0).toFixed(1)} percent ` +
        `in ${duration(alert.payload?.windowMs ?? 0)}, down to ${price} robux.`
      );
    case "percent_drop":
      return (
        `Price alert. ${name} is ${Math.abs(alert.changePercent ?? 0).toFixed(1)} percent below its ` +
        `${alert.payload?.windowHours ?? 24} hour high, currently ${price} robux.`
      );
    case "threshold":
      return (
        `Price alert. ${name} reached your ${(alert.payload?.zone ?? "target").replace("_", " ")} ` +
        `at ${price} robux.`
      );
    case "value_gap":
      return (
        `Price alert. ${name} is ${Math.abs(alert.changePercent ?? 0).toFixed(1)} percent below its ` +
        `Rolimons value, currently ${price} robux.`
      );
    case "sale_in_zone":
      return `Price alert. A copy of ${name} just sold at ${price} robux, inside your buy zone.`;
    default:
      return `Price alert. ${name} is now ${price} robux.`;
  }
}
