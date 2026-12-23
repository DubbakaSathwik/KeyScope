import type { components } from "./api-types";

export type ProviderCall = components["schemas"]["ProviderCall"];

/** One press of a button, as shown in the Error panel. Never holds the key or access code. */
export interface LogEntry {
  id: number;
  time: string;
  path: string;
  status: number | null;
  code: "ok" | "cancelled" | string;
  message: string;
  ms: number;
  calls: ProviderCall[];
}

export const LOG_SIZE = 20;

export const isFailure = (entry: LogEntry) => entry.code !== "ok" && entry.code !== "cancelled";

const seconds = (ms: number) => `${(ms / 1000).toFixed(2)} s`;
const mark = (sign: string, text: string) =>
  text
    .split("\n")
    .map((line) => `  ${sign} ${line}`)
    .join("\n");

function describe(entry: LogEntry): string {
  const lines = [
    `[${entry.time}] ${isFailure(entry) ? "ERROR" : entry.code.toUpperCase()}  POST ${entry.path}`,
    `  Keyscope replied: ${entry.status ?? "nothing"}${isFailure(entry) ? ` ${entry.code}` : ""} in ${seconds(entry.ms)}`,
  ];
  if (entry.message) lines.push(`  ${entry.message}`);
  entry.calls.forEach((call, index) => {
    lines.push(
      "",
      `  Step ${index + 1} of ${entry.calls.length}`,
      `  $ ${call.method} ${call.url}`,
    );
    lines.push(`  Provider replied: ${call.status ?? "nothing"} in ${seconds(call.elapsed_ms)}`);
    if (call.reply) lines.push(mark("<", call.reply));
    if (call.sent) lines.push("  Sent:", mark(">", call.sent));
  });
  return lines.join("\n");
}

/** Newest first, as plain text for the screen and for copying. */
export const logText = (log: LogEntry[]) => log.map(describe).join("\n\n");
