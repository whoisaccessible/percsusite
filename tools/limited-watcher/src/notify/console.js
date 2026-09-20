/** The terminal feed. Always on by default - it is the cheapest channel. */

import { LEVEL_EMOJI } from "../alerts/format.js";

/** @param {{config:any}} options */
export function createConsoleChannel({ config } = {}) {
  return {
    name: "console",
    async send(alert, item) {
      const stamp = new Date(alert.ts).toISOString().replace("T", " ").slice(0, 19);
      const bar = "-".repeat(46);
      const body = (alert.message ?? "")
        .split("\n")
        .map((line) => `  ${line}`)
        .join("\n");
      process.stdout.write(
        `\n${bar}\n${LEVEL_EMOJI[alert.level] ?? ""} ${alert.level.toUpperCase()}  ${stamp}\n${body}\n${bar}\n`,
      );
      return { status: "sent", detail: null };
    },
  };
}
