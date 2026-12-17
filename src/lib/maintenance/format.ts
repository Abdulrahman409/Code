/** Times on maintenance screens, in Riyadh (UTC+3 all year), with Western digits. */

const RIYADH_MS = 3 * 60 * 60 * 1000;

/** "2026-12-17 09:30", kept left-to-right inside Arabic text. */
export function riyadhDateTime(date: Date | null): string {
  if (!date) return "—";
  const text = new Date(date.getTime() + RIYADH_MS).toISOString().slice(0, 16).replace("T", " ");
  return `⁦${text}⁩`;
}

/** The value a datetime-local field takes: "2026-12-17T09:30". */
export function riyadhInputValue(date: Date): string {
  return new Date(date.getTime() + RIYADH_MS).toISOString().slice(0, 16);
}

/** Badge colour for each step. */
export const STATUS_TONE = {
  RECEIVED: "warning",
  ACCEPTED: "info",
  WAITING_APPROVAL: "warning",
  SENT: "info",
  VISITED: "info",
  DONE: "success",
  CANCELLED: "neutral",
} as const;
