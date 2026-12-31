"use client";

import NumberFlow from "@number-flow/react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { currencySymbol, formatAmount } from "@/lib/leases/format";
import { MoneyAmount } from "@/components/money";

/** Where the last figure seen on each page is kept, for this browser tab only. */
export const FLOW_PREFIX = "flow:";

const TIMING = { duration: 200, easing: "ease-out" } as const;

/**
 * A headline figure. It stands still when a page opens. When the same figure
 * comes back with a different value (a filter was changed, a payment was
 * recorded), its digits roll from the old value to the new one in 200 ms.
 *
 * The true value is always in the page (screen readers, printing, copying
 * and tests read it); only a visual copy rolls. Nothing rolls in print or
 * when the device asks for less motion.
 */
export function FlowFigure({
  value,
  kind = "int",
  locale,
  testId,
}: {
  value: number;
  kind?: "int" | "sar";
  locale: string;
  testId: string;
}) {
  const pathname = usePathname();
  const key = `${FLOW_PREFIX}${pathname}:${testId}`;
  const [rolling, setRolling] = useState<number | null>(null);
  // Stays set after a roll, so it can be told afterwards that one happened.
  const [rolled, setRolled] = useState(false);
  const frames = useRef<number[]>([]);

  useEffect(() => {
    let before: number | null = null;
    try {
      const kept = window.sessionStorage.getItem(key);
      before = kept === null ? null : Number(kept);
      window.sessionStorage.setItem(key, String(value));
    } catch {
      // Storage is closed (private mode): the figure simply stands still.
    }
    const still =
      before === null ||
      !Number.isFinite(before) ||
      before === value ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      window.matchMedia("print").matches;
    if (still) return;
    const from = before as number;
    frames.current = [
      requestAnimationFrame(() => {
        setRolling(from);
        setRolled(true);
        frames.current.push(requestAnimationFrame(() => setRolling(value)));
      }),
    ];
    // The roll ends by itself; this is the net if its end is never reported.
    const done = window.setTimeout(() => setRolling(null), 600);
    return () => {
      frames.current.forEach(cancelAnimationFrame);
      window.clearTimeout(done);
    };
  }, [key, value]);

  const exact =
    kind === "sar" ? (
      <MoneyAmount amount={formatAmount(value)} locale={locale} />
    ) : (
      value.toLocaleString("en-US")
    );
  const symbol = currencySymbol(locale);
  const digits = rolling !== null && (
    <NumberFlow
      value={kind === "sar" ? rolling / 100 : rolling}
      locales="en-US"
      format={kind === "sar" ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : undefined}
      transformTiming={TIMING}
      spinTiming={TIMING}
      opacityTiming={TIMING}
      onAnimationsFinish={() => setRolling(null)}
    />
  );
  return (
    <span className="relative inline-block" dir="ltr" data-rolled={rolled || undefined}>
      <span
        data-testid={testId}
        className={rolling !== null ? "opacity-0 print:opacity-100" : undefined}
      >
        {exact}
      </span>
      {digits && (
        <span
          aria-hidden
          data-testid={`${testId}-rolling`}
          className="absolute inset-0 text-right whitespace-nowrap print:hidden"
        >
          {kind !== "sar" ? (
            digits
          ) : locale === "ar" ? (
            <>
              {digits}
              <span className="currency"> {symbol}</span>
            </>
          ) : (
            <>
              <span className="currency">{symbol} </span>
              {digits}
            </>
          )}
        </span>
      )}
    </span>
  );
}
