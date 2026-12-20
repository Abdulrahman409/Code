/**
 * A database error as it may be written to the server log.
 *
 * The database library's own messages quote the query, and with it the
 * values of the form being saved (a tenant's name, a phone number). Those
 * must never reach a log, so the error that leaves an action or a route
 * keeps only its kind, its code, the table and where in our code it happened.
 * Any other error (a redirect, a not-found, our own errors) passes unchanged.
 */
export function withoutValues(err: unknown): unknown {
  if (!(err instanceof Error) || !err.name.startsWith("PrismaClient")) return err;
  const { code, meta } = err as { code?: unknown; meta?: { modelName?: unknown } };
  const parts = [
    err.name,
    typeof code === "string" ? code : null,
    typeof meta?.modelName === "string" ? `on ${meta.modelName}` : null,
  ].filter(Boolean);
  const safe = new Error(parts.join(" "));
  safe.name = "DatabaseError";
  const frames = (err.stack ?? "").split("\n").filter((line) => /^\s+at /.test(line));
  safe.stack = [`${safe.name}: ${safe.message}`, ...frames].join("\n");
  return safe;
}
