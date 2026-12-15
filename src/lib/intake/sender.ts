"use client";

import { deleteEntry, listEntries, saveEntry, type OutboxEntry } from "./outbox";

/**
 * Sends the outbox to the server, one entry at a time, oldest first.
 *
 * - Accepted (201, or 200 for an entry that already arrived): marked sent and
 *   its files are dropped from the phone.
 * - Refused with field errors (400): kept as "needs fixing" with the reasons.
 * - Refused for scope or role (403): kept as "refused".
 * - Signed out (401), server or network trouble: left waiting for the next try.
 */

let running = false;

/** Keep the last few sent entries on the list as a receipt; drop older ones. */
const KEEP_SENT = 20;

async function sendOne(entry: OutboxEntry): Promise<OutboxEntry> {
  const form = new FormData();
  form.append(
    "entry",
    JSON.stringify({
      clientRequestId: entry.id,
      assetId: entry.assetId,
      newAsset: entry.newAsset,
      values: entry.values,
    }),
  );
  for (const f of entry.files) {
    form.append("kind", f.kind);
    form.append("file", f.blob, f.name);
  }
  const tried = { ...entry, attempts: entry.attempts + 1, lastTriedAt: new Date().toISOString() };
  let res: Response;
  try {
    res = await fetch("/api/intake", { method: "POST", body: form, credentials: "same-origin" });
  } catch {
    return { ...tried, status: "waiting" };
  }
  if (res.status === 200 || res.status === 201) {
    return {
      ...tried,
      status: "sent",
      sentAt: new Date().toISOString(),
      files: [],
      errors: undefined,
    };
  }
  if (res.status === 400) {
    const body = (await res.json().catch(() => ({}))) as { fieldErrors?: Record<string, string> };
    return { ...tried, status: "needsFix", errors: body.fieldErrors ?? { _form: "invalid" } };
  }
  if (res.status === 403 && !res.redirected) return { ...tried, status: "refused" };
  return { ...tried, status: "waiting" };
}

/**
 * Tries every waiting entry of this user. Returns how many were sent. Calls
 * `onChange` after each entry so the list on screen stays current.
 */
export async function sendWaiting(userId: string, onChange?: () => void): Promise<number> {
  if (running) return 0;
  running = true;
  let sent = 0;
  try {
    const entries = (await listEntries(userId)).reverse();
    for (const entry of entries) {
      if (entry.status !== "waiting" && entry.status !== "sending") continue;
      await saveEntry({ ...entry, status: "sending" });
      onChange?.();
      const result = await sendOne(entry);
      await saveEntry(result);
      onChange?.();
      if (result.status === "sent") sent += 1;
      // A network failure means the rest would fail too; try again later.
      if (result.status === "waiting") break;
    }
    const done = (await listEntries(userId)).filter((e) => e.status === "sent");
    for (const old of done.slice(KEEP_SENT)) {
      await deleteEntry(old.id);
    }
  } finally {
    running = false;
  }
  return sent;
}
