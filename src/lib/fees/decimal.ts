/**
 * Exact decimal arithmetic for fees, with BigInt instead of floating point.
 * Money ends as whole halalas, rounded once, halves up.
 */

export const CENTS = BigInt(100);
/** Rates are stored with four decimals: 7.5 percent is 75000. */
export const RATE_SCALE = BigInt(10_000);

/** "1234.5" to 123450 hundredths. Accepts the numeric(14,2) and (14,4) forms Prisma returns. */
export function scaled(value: string, scale: bigint): bigint {
  const digits = scale.toString().length - 1;
  const negative = value.startsWith("-");
  const [whole, rawFraction = ""] = (negative ? value.slice(1) : value).split(".");
  // numeric(14,4) values such as "5000.0000" carry zeros past the scale.
  const fraction = rawFraction.length > digits ? rawFraction.replace(/0+$/, "") : rawFraction;
  if (!/^\d+$/.test(whole) || !/^\d*$/.test(fraction) || fraction.length > digits) {
    throw new Error("Not a decimal with at most " + digits + " places");
  }
  const n = BigInt(whole) * scale + BigInt(fraction.padEnd(digits, "0") || "0");
  return negative ? -n : n;
}

/** a / b rounded to the nearest whole number, halves up. Both positive. */
export function divideRounded(a: bigint, b: bigint): bigint {
  return (a * BigInt(2) + b) / (BigInt(2) * b);
}

export function toNumber(n: bigint): number {
  if (n > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Amount too large");
  return Number(n);
}
