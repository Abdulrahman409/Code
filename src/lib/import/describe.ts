import type { RowIssue, RowResult } from "./plan";

type Translate = (key: string, values?: Record<string, string>) => string;

/** One issue as a sentence: "Field: message". Personal data is never added beyond the cell value. */
export function describeIssue(t: Translate, issue: RowIssue): string {
  const message = issue.message.startsWith("err.")
    ? t(`form.errors.${issue.message.slice(4)}`)
    : t(`import.errors.${issue.message}`, { value: issue.value ?? "" });
  return issue.field ? `${t(`import.fields.${issue.field}`)}: ${message}` : message;
}

export function describeRow(t: Translate, row: RowResult): string {
  return row.issues.map((i) => describeIssue(t, i)).join(" / ");
}
