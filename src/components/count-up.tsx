"use client";

import { useEffect, useRef, useState } from "react";
import { formatAmount } from "@/lib/leases/format";
import { MoneyAmount } from "@/components/money";

/**
 * A figure that counts up from zero when the page opens.
 *
 * The true value is always in the page (screen readers, printing, copying
 * and tests read it); only a visual copy counts. It does not count in print
 * or when the device asks for less motion.
 */
export function CountUp({
  value,
  kind = "int",
  locale,
  testId,
  durationMs = 900,
}: {
  value: number;
  kind?: "int" | "sar";
  locale: string;
  testId?: string;
  durationMs?: number;
}) {
  const format = (v: number) =>
    kind === "sar" ? (
      <MoneyAmount amount={formatAmount(Math.round(v))} locale={locale} />
    ) : (
      Math.round(v).toLocaleString("en-US")
    );
  const [shown, setShown] = useState<number | null>(null);
  const frame = useRef(0);

  useEffect(() => {
    const still =
      value === 0 ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      window.matchMedia("print").matches;
    if (still) return;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(t < 1 ? value * eased : null);
      if (t < 1) frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame.current);
  }, [value, durationMs]);

  const counting = shown !== null;
  return (
    <span className="relative inline-block" dir="ltr">
      <span data-testid={testId} className={counting ? "opacity-0 print:opacity-100" : undefined}>
        {format(value)}
      </span>
      {counting && (
        <span aria-hidden className="absolute inset-0 text-right whitespace-nowrap print:hidden">
          {format(shown)}
        </span>
      )}
    </span>
  );
}
