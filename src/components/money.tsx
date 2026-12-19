import { currencySymbol, formatAmount } from "@/lib/leases/format";

/**
 * An amount on screen: the figure first in weight, the currency symbol
 * lighter (DESIGN-GUIDE.md, currency standard). The text is the same as
 * formatSar's, so copying, printing and screen readers get "15,000.00 ر.س".
 */
export function Money({ halalas, locale }: { halalas: number; locale: string }) {
  return <MoneyAmount amount={formatAmount(halalas)} locale={locale} />;
}

/** The same, for an amount already formatted (the counting figure). */
export function MoneyAmount({ amount, locale }: { amount: string; locale: string }) {
  const symbol = currencySymbol(locale);
  return locale === "ar" ? (
    <>
      {amount}
      <span className="currency"> {symbol}</span>
    </>
  ) : (
    <>
      <span className="currency">{symbol} </span>
      {amount}
    </>
  );
}
