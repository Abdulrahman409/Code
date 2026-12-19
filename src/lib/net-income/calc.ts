/**
 * Net income and net yield per asset (after-pilot item 2, decided 17 December 2026).
 *
 * - Period: the last 12 months, after the same day a year ago up to today.
 * - Rent collected: what was collected on rent instalments whose collection
 *   date falls in the period.
 * - Short-term rentals (item 11): revenue after platform commission for the
 *   nights in the period, shared by nights as on the short-term page.
 * - Net income = rent collected + short-term revenue after commission -
 *   expenses dated in the period.
 * - Net yield on market value = net income / market value, and on purchase
 *   price = net income / purchase price when it is recorded. Shown side by side.
 * - A missing value gives no yield, never a yield on zero.
 * - Portfolio yields use only the assets that have that value, so an asset
 *   without a value does not pull the yield up or down.
 *
 * All amounts are integer halalas. Yields are percentages with two decimals,
 * computed in basis points and rounded half away from zero.
 */

export type NetIncomeInput = {
  assetId: string;
  code: string;
  type: string;
  ownerName: string;
  /** The viewer's parts of a co-owned property; its amounts are this share. */
  share?: { parts: number; total: number } | null;
  valueHalalas: number | null;
  purchaseHalalas: number | null;
};

export type NetIncomeRow = NetIncomeInput & {
  collectedHalalas: number;
  /** Short-term revenue after commission. */
  shortTermHalalas: number;
  expensesHalalas: number;
  netHalalas: number;
  /** Percent with two decimals, such as 6.25, or null without a value. */
  yieldOnValue: number | null;
  yieldOnCost: number | null;
};

/** net / base as a percent with two decimals; null when there is no base. */
export function yieldPercent(netHalalas: number, baseHalalas: number | null): number | null {
  if (baseHalalas === null || baseHalalas <= 0) return null;
  const bp = (Math.abs(netHalalas) * 10000) / baseHalalas;
  const rounded = Math.round(bp);
  return (Math.sign(netHalalas) * rounded) / 100 || 0;
}

function sumBy(items: { assetId: string; halalas: number }[]) {
  const out = new Map<string, number>();
  for (const i of items) out.set(i.assetId, (out.get(i.assetId) ?? 0) + i.halalas);
  return out;
}

export function netIncome(
  assets: NetIncomeInput[],
  collections: { assetId: string; halalas: number }[],
  expenses: { assetId: string; halalas: number }[],
  shortTerm: { assetId: string; halalas: number }[] = [],
) {
  const collected = sumBy(collections);
  const spent = sumBy(expenses);
  const nightly = sumBy(shortTerm);
  const rows: NetIncomeRow[] = assets.map((a) => {
    const collectedHalalas = collected.get(a.assetId) ?? 0;
    const expensesHalalas = spent.get(a.assetId) ?? 0;
    const shortTermHalalas = nightly.get(a.assetId) ?? 0;
    const netHalalas = collectedHalalas + shortTermHalalas - expensesHalalas;
    return {
      ...a,
      collectedHalalas,
      shortTermHalalas,
      expensesHalalas,
      netHalalas,
      yieldOnValue: yieldPercent(netHalalas, a.valueHalalas),
      yieldOnCost: yieldPercent(netHalalas, a.purchaseHalalas),
    };
  });

  let collectedHalalas = 0;
  let shortTermHalalas = 0;
  let expensesHalalas = 0;
  let valueHalalas = 0;
  let netWithValue = 0;
  let purchaseHalalas = 0;
  let netWithCost = 0;
  let missingValue = 0;
  let missingCost = 0;
  for (const r of rows) {
    collectedHalalas += r.collectedHalalas;
    shortTermHalalas += r.shortTermHalalas;
    expensesHalalas += r.expensesHalalas;
    if (r.valueHalalas === null) missingValue += 1;
    else {
      valueHalalas += r.valueHalalas;
      netWithValue += r.netHalalas;
    }
    if (r.purchaseHalalas === null) missingCost += 1;
    else {
      purchaseHalalas += r.purchaseHalalas;
      netWithCost += r.netHalalas;
    }
  }
  return {
    rows,
    totals: {
      collectedHalalas,
      shortTermHalalas,
      expensesHalalas,
      netHalalas: collectedHalalas + shortTermHalalas - expensesHalalas,
      valueHalalas,
      purchaseHalalas,
      yieldOnValue: yieldPercent(netWithValue, valueHalalas === 0 ? null : valueHalalas),
      yieldOnCost: yieldPercent(netWithCost, purchaseHalalas === 0 ? null : purchaseHalalas),
      missingValue,
      missingCost,
    },
  };
}
