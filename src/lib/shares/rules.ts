import { InputError } from "@/lib/authz/types";

/**
 * Co-owned properties (decided 19 December 2026; docs/PROGRESS.md).
 *
 * A deed may divide a property into parts ("3 of 8"). The property keeps one
 * lead owner (Asset.ownerId), who carries consent, classification rules,
 * intake and import. When a property is co-owned, every holder, the lead
 * owner included, has a row with their parts, and the parts add up to the
 * total exactly. No rows means the lead owner holds the whole property.
 */

export type ShareRow = { ownerId: string; parts: number };
export type Shares = { total: number; rows: ShareRow[] };

/** Enough for any deed seen so far; keeps a typing slip from storing nonsense. */
export const MAX_TOTAL = 1_000_000;
export const MAX_HOLDERS = 50;

const WHOLE = /^\d{1,7}$/;

function wholeNumber(raw: string | undefined): number | null {
  const v = (raw ?? "").trim();
  return WHOLE.test(v) ? Number(v) : null;
}

/**
 * Reads the co-owners form: `total`, then `owner_<i>` and `parts_<i>` for each
 * row. An empty total means the lead owner holds the whole property. Rows left
 * fully empty are skipped. Throws InputError keyed by the form's field names.
 */
export function parseShares(
  values: Record<string, string | undefined>,
  leadOwnerId: string,
): Shares | null {
  const totalRaw = (values.total ?? "").trim();
  if (totalRaw === "") return null;

  const errors: Record<string, string> = {};
  const total = wholeNumber(totalRaw);
  if (total === null || total < 2 || total > MAX_TOTAL) errors.total = "shareTotal";

  const indexes = Object.keys(values)
    .map((k) => /^(?:owner|parts)_(\d{1,3})$/.exec(k)?.[1])
    .filter((v): v is string => v !== undefined)
    .map(Number);
  const rows: ShareRow[] = [];
  const seen = new Set<string>();
  for (const i of [...new Set(indexes)].sort((a, b) => a - b)) {
    const ownerId = (values[`owner_${i}`] ?? "").trim();
    const partsRaw = (values[`parts_${i}`] ?? "").trim();
    if (ownerId === "" && partsRaw === "") continue;
    if (ownerId === "") {
      errors[`owner_${i}`] = "required";
      continue;
    }
    if (seen.has(ownerId)) {
      errors[`owner_${i}`] = "duplicate";
      continue;
    }
    seen.add(ownerId);
    const parts = wholeNumber(partsRaw);
    if (parts === null || parts < 1) {
      errors[`parts_${i}`] = "shareParts";
      continue;
    }
    rows.push({ ownerId, parts });
  }
  if (Object.keys(errors).length > 0) throw new InputError(errors);

  checkShares({ total: total!, rows }, leadOwnerId);
  return { total: total!, rows };
}

/** The rules every saved set of shares meets. Throws InputError with a form-level key. */
export function checkShares(shares: Shares, leadOwnerId: string) {
  const { total, rows } = shares;
  if (rows.length > MAX_HOLDERS) throw new InputError({ _form: "tooManyHolders" });
  if (!rows.some((r) => r.ownerId === leadOwnerId)) {
    throw new InputError({ _form: "sharesLeadMissing" });
  }
  if (rows.length < 2) throw new InputError({ _form: "sharesNeedTwo" });
  const sum = rows.reduce((s, r) => s + r.parts, 0);
  if (sum !== total) throw new InputError({ _form: "sharesSumMismatch" });
}

/** A holder's share as a percentage, for display only (money uses the parts). */
export function sharePercent(parts: number, total: number): number {
  return (parts * 100) / total;
}
