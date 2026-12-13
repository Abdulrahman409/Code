/**
 * Turns database rows into the text values the forms start with.
 * Decimals and dates become plain strings; nothing is rounded.
 */
type Row = Record<string, unknown> | null | undefined;

function text(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "boolean") return value ? "yes" : "no";
  return String(value);
}

export function toFormValues(...rows: Row[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const row of rows) {
    if (!row) continue;
    for (const [key, value] of Object.entries(row)) out[key] = text(value);
  }
  return out;
}
