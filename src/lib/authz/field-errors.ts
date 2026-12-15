import type { z } from "zod";

/** First issue per field, as a message key such as "required" or "invalid". */
export function zodFieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "_form");
    if (!out[key]) out[key] = issue.message.startsWith("err.") ? issue.message.slice(4) : "invalid";
  }
  return out;
}
