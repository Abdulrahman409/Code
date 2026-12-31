"use client";

import { useAnimate, useReducedMotion } from "motion/react";
import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";

/** Where the last filter used on each page is kept, for this browser tab only. */
export const FILTER_PREFIX = "filter:";

/**
 * The results of a filtered page. When the page comes back with a different
 * filter, the results settle into place in 160 ms, so it is plain that the
 * list changed. They stand still on a first visit, on the same filter, in
 * print and when the device asks for less motion.
 */
export function FilterReveal({ filter, children }: { filter: string; children: ReactNode }) {
  const pathname = usePathname();
  const [scope, animate] = useAnimate<HTMLDivElement>();
  const reduce = useReducedMotion();

  useEffect(() => {
    const key = `${FILTER_PREFIX}${pathname}`;
    let before: string | null = null;
    try {
      before = window.sessionStorage.getItem(key);
      window.sessionStorage.setItem(key, filter);
    } catch {
      return;
    }
    if (before === null || before === filter || reduce) return;
    if (window.matchMedia("print").matches) return;
    const results: HTMLDivElement = scope.current;
    results.setAttribute("data-revealed", filter || "all");
    animate(results, { opacity: [0.35, 1], y: [6, 0] }, { duration: 0.16, ease: "easeOut" });
  }, [pathname, filter, reduce, scope, animate]);

  return (
    <div ref={scope} data-testid="filter-results" className="flex flex-col gap-4">
      {children}
    </div>
  );
}
