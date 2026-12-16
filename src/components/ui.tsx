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
  compact = false,
}: {
  label: ReactNode;
  value: ReactNode;
  testId?: string;
  note?: ReactNode;
  /** Less padding and a smaller figure, for pages that must fit one screen. */
  compact?: boolean;
}) {
  return (
    <div className={compact ? "card px-4 py-3" : "card p-5"}>
      <p className="stat-label">{label}</p>
      <p className={compact ? "stat-value stat-value-compact" : "stat-value"} data-testid={testId}>
        {value}
      </p>
      {note && <p className="mt-1 text-xs text-gray-500">{note}</p>}
    </div>
  );
}
