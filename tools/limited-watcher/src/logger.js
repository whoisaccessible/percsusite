/**
 * Tiny leveled logger. No dependencies, writes to stderr so that stdout stays
 * usable for machine readable command output.
 */

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 };

let threshold = LEVELS[process.env.WATCHER_LOG_LEVEL ?? "info"] ?? LEVELS.info;

/** @param {keyof typeof LEVELS} level */
export function setLogLevel(level) {
  if (LEVELS[level] === undefined) throw new Error(`unknown log level: ${level}`);
  threshold = LEVELS[level];
}

function stamp() {
  return new Date().toISOString().replace("T", " ").slice(0, 19);
}

function write(level, args) {
  if (LEVELS[level] < threshold) return;
  const tag = level.toUpperCase().padEnd(5);
  process.stderr.write(`${stamp()} ${tag} ${args.map(fmt).join(" ")}\n`);
}

function fmt(value) {
  if (typeof value === "string") return value;
  if (value instanceof Error) return value.stack ?? value.message;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export const log = {
  debug: (...args) => write("debug", args),
  info: (...args) => write("info", args),
  warn: (...args) => write("warn", args),
  error: (...args) => write("error", args),
};
