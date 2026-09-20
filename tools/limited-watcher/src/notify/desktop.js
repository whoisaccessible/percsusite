/** Desktop notifications, using whatever the platform already provides. */

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { LEVEL_EMOJI } from "../alerts/format.js";

const run = promisify(execFile);

/** @param {string} level */
function urgency(level) {
  return level === "critical" ? "critical" : level === "buy_zone" ? "normal" : "low";
}

/**
 * @param {string} title @param {string} body @param {string} level
 */
export async function notifyDesktop(title, body, level) {
  if (process.platform === "darwin") {
    const script =
      `display notification ${JSON.stringify(body)} with title ${JSON.stringify(title)}` +
      (level === "critical" ? ' sound name "Sosumi"' : "");
    await run("osascript", ["-e", script]);
    return "osascript";
  }
  if (process.platform === "win32") {
    const script = `
      [reflection.assembly]::loadwithpartialname('System.Windows.Forms') | Out-Null
      [reflection.assembly]::loadwithpartialname('System.Drawing') | Out-Null
      $icon = New-Object System.Windows.Forms.NotifyIcon
      $icon.Icon = [System.Drawing.SystemIcons]::Information
      $icon.BalloonTipTitle = ${JSON.stringify(title)}
      $icon.BalloonTipText = ${JSON.stringify(body)}
      $icon.Visible = $true
      $icon.ShowBalloonTip(10000)
      Start-Sleep -Seconds 6
      $icon.Dispose()`;
    await run("powershell", ["-NoProfile", "-NonInteractive", "-Command", script]);
    return "powershell";
  }
  await run("notify-send", ["-u", urgency(level), "-a", "Limited Watcher", title, body]);
  return "notify-send";
}

/** @param {{config:any}} options */
export function createDesktopChannel({ config }) {
  return {
    name: "desktop",
    async send(alert, item) {
      const title = `${LEVEL_EMOJI[alert.level] ?? ""} ${item?.name ?? `item ${alert.itemId}`}`.trim();
      try {
        const via = await notifyDesktop(title, alert.message ?? "", alert.level);
        return { status: "sent", detail: via };
      } catch (error) {
        // A headless box or a missing notify-send should never kill the run.
        return { status: "failed", detail: `desktop notification unavailable: ${error.message}` };
      }
    },
  };
}
