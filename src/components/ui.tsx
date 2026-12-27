import type { ReactNode } from "react";

/**
 * Shared page parts, so every screen has the same header, panels and status
 * pills. Styles live in globals.css (page-title, card, badge, btn).
 */

export function PageHeader({
  title,
  lead,
  actions,
}: {
  title: ReactNode;
  lead?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-4">
      <div className="flex flex-col gap-1">
        <h1 className="page-title">{title}</h1>
        {lead && <p className="page-lead">{lead}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** A panel with an optional title bar. Tables placed directly inside run edge to edge. */
export function Panel({
  title,
  lead,
  actions,
  children,
  testId,
  flush = false,
}: {
  title?: ReactNode;
  lead?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  testId?: string;
  /** No inner padding: for tables. */
  flush?: boolean;
}) {
  return (
    <section data-testid={testId} className="card overflow-hidden">
      {(title || actions) && (
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-3">
          <div>
            {title && <h2 className="card-title">{title}</h2>}
            {lead && <p className="mt-0.5 text-xs text-gray-600">{lead}</p>}
          </div>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={flush ? "overflow-x-auto" : "p-5"}>{children}</div>
    </section>
  );
}

const REVIEW_TONE = {
  APPROVED: "badge-success",
  PENDING: "badge-warning",
  RETURNED: "badge-danger",
  DRAFT: "badge-neutral",
} as const;

/** The review status of an asset as a coloured pill. */
export function ReviewBadge({ status, label }: { status: string; label: string }) {
  const tone = REVIEW_TONE[status as keyof typeof REVIEW_TONE] ?? "badge-neutral";
  return <span className={`badge ${tone}`}>{label}</span>;
}

export function Badge({
  tone = "neutral",
  children,
  testId,
}: {
  tone?: "success" | "warning" | "danger" | "neutral" | "info";
  children: ReactNode;
  testId?: string;
}) {
  return (
    <span data-testid={testId} className={`badge badge-${tone}`}>
      {children}
    </span>
  );
}

/** One summary figure. */
export function Stat({
  label,
  value,
  testId,
  note,
}: {
  label: ReactNode;
  value: ReactNode;
  testId?: string;
  note?: ReactNode;
}) {
  return (
    <div className="card stat-card p-5">
      <p className="stat-label">{label}</p>
      <p className="stat-value" data-testid={testId}>
        {value}
      </p>
      {note && <p className="mt-1 text-xs text-gray-500">{note}</p>}
    </div>
  );
}

/**
 * A plot of land on a plan: an outline split into parcels, one of them pegged.
 * Used where a page has nothing to list yet, or could not be read.
 */
export function PlotMark({ className = "size-10" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinejoin="round"
      aria-hidden
      className={`shrink-0 text-brand-300 ${className}`}
    >
      <path d="M4.75 9.75h30.5v20.5H4.75z" />
      <path d="M4.75 20h30.5M15 9.75V20M25.5 20v10.25" />
      <path d="M15 9.75h10.5V20H15z" fill="var(--color-brand-50)" />
      <path d="M2 9.75h2.75M9.75 7V9.75M35.25 30.25H38M30.25 33v-2.75" strokeLinecap="square" />
    </svg>
  );
}
