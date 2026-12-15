/**
 * Money as whole halalas (1 SAR = 100 halalas), never as floating point.
 * The database keeps numeric(14,2); these helpers convert at the edges.
 */

/** "60000.00", "60000.5" or "60000" to halalas. Throws on anything else. */
export function toHalalas(value: string | { toString(): string }): number {
  const text = String(value).trim();
  const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(text);
  if (!m) throw new Error("Not a money amount");
  const halalas = Number(m[2]) * 100 + Number((m[3] ?? "").padEnd(2, "0"));
  return m[1] === "-" ? -halalas : halalas;
}

/** Halalas to "60000.00". */
export function fromHalalas(halalas: number): string {
  const sign = halalas < 0 ? "-" : "";
  const abs = Math.abs(halalas);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}
