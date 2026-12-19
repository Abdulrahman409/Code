/** The reports that can be downloaded as Excel, one per report page. */
export const REPORT_KEYS = [
  "dashboard",
  "scorecards",
  "fees",
  "classification",
  "leases",
  "census",
  "net-income",
  "compare",
  "scenarios",
  "short-term",
] as const;

export type ReportKey = (typeof REPORT_KEYS)[number];

export function isReportKey(value: string): value is ReportKey {
  return (REPORT_KEYS as readonly string[]).includes(value);
}
