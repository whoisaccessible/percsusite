/** Audible alert. Configure `notifications.sound.command` to override. */

import { exec } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(exec);

function defaultCommand() {
  if (process.platform === "darwin") return "afplay /System/Library/Sounds/Sosumi.aiff";
  if (process.platform === "win32") return "powershell -c [console]::beep(880,400)";
  return "paplay /usr/share/sounds/freedesktop/stereo/message.oga || printf '\\a'";
}

/** @param {{config:any}} options */
export function createSoundChannel({ config }) {
  const command = config.notifications.sound.command || defaultCommand();
  return {
    name: "sound",
    async send() {
      try {
        await run(command, { timeout: 10000 });
        return { status: "sent", detail: command };
      } catch (error) {
        process.stdout.write("\u0007");
        return { status: "failed", detail: error.message };
      }
    },
  };
}
