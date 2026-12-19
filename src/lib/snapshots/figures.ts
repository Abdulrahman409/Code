import { collectedBy } from "@/lib/leases/arrears";
import type { DateText } from "@/lib/leases/dates";

/**
 * Money figures of one month per property (after-pilot item 10). All amounts
 * are integer halalas.
 *
 * - Rent due: instalments due in the month.
 * - Rent collected: what was collected on those instalments by the month's
 *   last day, never more than was due on each (as the overview chart counts).
 * - Income in the month: rent collected with a collection date in the month,
 *   whatever month it was due in (as the net income page counts).
 * - Expenses in the month: expenses dated in the month.
 * - Short-term rentals (item 11): revenue after commission for the month's
 *   nights is added to income in the month by the caller, as the net income
 *   page adds it.
 */

export type MonthPayment = {
  assetId: string;
  dueDate: DateText;
  amountDue: number;
  amountCollected: number;
  collectionDate: DateText | null;
};

export type MonthExpense = { assetId: string; date: DateText; amount: number };

export type MonthMoney = {
  rentDue: number;
  rentCollected: number;
  incomeInMonth: number;
  expensesInMonth: number;
};

export const NO_MONEY: MonthMoney = {
  rentDue: 0,
  rentCollected: 0,
  incomeInMonth: 0,
  expensesInMonth: 0,
};

const inMonth = (day: DateText, start: DateText, end: DateText) => day >= start && day <= end;

export function monthMoney(
  payments: MonthPayment[],
  expenses: MonthExpense[],
  start: DateText,
  end: DateText,
): Map<string, MonthMoney> {
  const out = new Map<string, MonthMoney>();
  const row = (assetId: string) => {
    let r = out.get(assetId);
    if (!r) {
      r = { ...NO_MONEY };
      out.set(assetId, r);
    }
    return r;
  };
  for (const p of payments) {
    if (inMonth(p.dueDate, start, end)) {
      const r = row(p.assetId);
      r.rentDue += p.amountDue;
      r.rentCollected += Math.min(
        collectedBy(p.amountCollected, p.collectionDate, end),
        p.amountDue,
      );
    }
    if (p.collectionDate && inMonth(p.collectionDate, start, end)) {
      row(p.assetId).incomeInMonth += p.amountCollected;
    }
  }
  for (const e of expenses) {
    if (inMonth(e.date, start, end)) row(e.assetId).expensesInMonth += e.amount;
  }
  return out;
}
