import Link from "next/link";

/**
 * Bars per month, from zero, drawn with plain elements so the server sends
 * finished markup (no chart library, nothing from outside). Months run with
 * the reading direction, so the latest month sits at the end of the line.
 * Each month links to its page; a rebuilt month is starred under its bar.
 */

export type ChartMonth = {
  month: string;
  /** Short name under the bar. */
  label: string;
  /** Full name for the hover text and screen readers. */
  long: string;
  href: string;
  rebuilt: boolean;
};

export type ChartSeries = { key: string; label: string; className: string };

export function MonthChart(props: {
  testId: string;
  months: ChartMonth[];
  series: ChartSeries[];
  /** values[month][series], never negative. */
  values: number[][];
  stacked?: boolean;
  /** Fixed top of the scale, such as 100 for percentages. */
  max?: number;
  axis: string;
  format: (value: number) => string;
  rebuiltLabel: string;
}) {
  const totals = props.values.map((v) =>
    props.stacked ? v.reduce((a, b) => a + b, 0) : Math.max(0, ...v),
  );
  const top = props.max ?? Math.max(0, ...totals);
  const height = (v: number) => (top === 0 ? 0 : (Math.max(0, v) / top) * 100);
  const describe = (i: number) =>
    `${props.months[i].long}${props.months[i].rebuilt ? ` (${props.rebuiltLabel})` : ""}: ` +
    props.series.map((s, j) => `${s.label} ${props.format(props.values[i][j])}`).join("، ");

  return (
    <div className="flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-600">
        <span>
          {props.axis}
          {top > 0 && <> · {props.format(top)}</>}
        </span>
        <span className="flex flex-wrap gap-3">
          {props.series.map((s) => (
            <span key={s.key} className="inline-flex items-center gap-1">
              <span className={`size-2.5 rounded-sm ${s.className}`} />
              {s.label}
            </span>
          ))}
        </span>
      </div>
      <ol
        className="mt-2 flex h-36 items-end gap-1 border-b border-gray-300"
        data-testid={props.testId}
      >
        {props.months.map((m, i) => (
          <li key={m.month} className="h-full flex-1" data-month={m.month}>
            <Link
              href={m.href}
              title={describe(i)}
              className="flex h-full items-end justify-center gap-px rounded-t-sm hover:bg-brand-50"
            >
              <span className="sr-only">{describe(i)}</span>
              {props.stacked ? (
                <span aria-hidden className="flex h-full w-2/3 max-w-6 flex-col-reverse">
                  {props.series.map((s, j) => (
                    <span
                      key={s.key}
                      className={`w-full first:rounded-b-none last:rounded-t-sm ${s.className}`}
                      style={{ height: `${height(props.values[i][j])}%` }}
                    />
                  ))}
                </span>
              ) : (
                props.series.map((s, j) => (
                  <span
                    key={s.key}
                    aria-hidden
                    className={`max-w-4 flex-1 rounded-t-sm ${s.className}`}
                    style={{ height: `${height(props.values[i][j])}%` }}
                  />
                ))
              )}
            </Link>
          </li>
        ))}
      </ol>
      <ol className="mt-1 flex gap-1 text-center text-[0.65rem] text-gray-500" aria-hidden>
        {props.months.map((m) => (
          <li key={m.month} className="flex-1 whitespace-nowrap">
            {m.label}
            {m.rebuilt && "*"}
          </li>
        ))}
      </ol>
    </div>
  );
}
