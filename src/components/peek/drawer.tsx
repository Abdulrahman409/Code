"use client";

import { motion, useReducedMotion } from "motion/react";
import { useLocale } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";

/**
 * The 520 px slide-over from the inline-end edge (left in Arabic, right in
 * English). It is a route: the back button, Esc, the close button and a
 * click outside all go back, so the list behind keeps its filters and its
 * scroll position.
 */
export function Drawer({
  label,
  closeLabel,
  children,
}: {
  label: string;
  closeLabel: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const panel = useRef<HTMLElement>(null);
  // The panel slides in from the inline-end edge: the left in Arabic.
  const from = useLocale() === "ar" ? "-100%" : "100%";
  const reduce = useReducedMotion();
  const opening = { duration: 0.18, ease: "easeOut" } as const;

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") router.back();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      before?.focus?.();
    };
  }, [router]);

  return (
    <div className="fixed inset-0 z-50" data-testid="drawer">
      <motion.div
        initial={reduce ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={opening}
        className="absolute inset-0 bg-gray-900/30"
        onClick={() => router.back()}
        data-testid="drawer-backdrop"
        aria-hidden
      />
      <motion.aside
        initial={reduce ? false : { x: from }}
        animate={{ x: 0 }}
        transition={opening}
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className="absolute inset-y-0 end-0 flex w-[520px] max-w-full flex-col rounded-s-lg bg-white shadow-raised outline-none"
      >
        <div className="flex justify-end border-b border-gray-200 px-4 py-2">
          <button
            type="button"
            onClick={() => router.back()}
            className="btn btn-secondary px-2.5 py-1"
            aria-label={closeLabel}
            data-testid="drawer-close"
          >
            ✕
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
      </motion.aside>
    </div>
  );
}
