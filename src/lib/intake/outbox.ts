"use client";

/**
 * The phone's own storage for the intake form (NFR-06), in IndexedDB:
 *
 * - "outbox": entries waiting to be sent, with their files, until the server
 *   confirms them. Each entry keeps its request id, so sending it twice never
 *   makes two entries on the server.
 * - "context": the last list of assets and owners from the server, so the
 *   form works with no network.
 *
 * Entries are tagged with the user who made them; a phone shared by two
 * agents only shows and sends each one's own entries.
 */

import type { AssetTypeName } from "@/lib/register/constants";

export type EntryStatus = "waiting" | "sending" | "sent" | "needsFix" | "refused";

export type OutboxFile = { kind: string; name: string; type: string; blob: Blob };

export type OutboxEntry = {
  id: string;
  userId: string;
  createdAt: string;
  assetId: string | null;
  newAsset: { ownerId: string; type: AssetTypeName } | null;
  /** What the outbox list shows: the asset code. */
  label: string;
  values: Record<string, string>;
  files: OutboxFile[];
  status: EntryStatus;
  /** Field errors from the server, as message keys, when status is "needsFix". */
  errors?: Record<string, string>;
  attempts: number;
  lastTriedAt?: string;
  sentAt?: string;
  /** Sent, and it only added files to an approved asset: nothing went to review. */
  attachedOnly?: boolean;
};

export type IntakeContext = {
  userId: string;
  fetchedAt: string;
  assets: {
    id: string;
    code: string;
    type: AssetTypeName;
    reviewStatus: string;
    ownerId: string;
    values: Record<string, string>;
  }[];
  owners: { id: string; name: string }[];
  /** Per city id (item 13). */
  priorityCategories: Record<string, number[]>;
};

const DB_NAME = "portfolio-intake";
const VERSION = 1;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("outbox")) {
        db.createObjectStore("outbox", { keyPath: "id" }).createIndex("userId", "userId");
      }
      if (!db.objectStoreNames.contains("context")) {
        db.createObjectStore("context", { keyPath: "userId" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(
  store: "outbox" | "context",
  mode: IDBTransactionMode,
  work: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(store, mode);
      const req = work(tx.objectStore(store));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function saveEntry(entry: OutboxEntry) {
  await run("outbox", "readwrite", (s) => s.put(entry));
}

export async function getEntry(id: string) {
  return run<OutboxEntry | undefined>("outbox", "readonly", (s) => s.get(id));
}

export async function deleteEntry(id: string) {
  await run("outbox", "readwrite", (s) => s.delete(id));
}

/** The user's entries, newest first. */
export async function listEntries(userId: string): Promise<OutboxEntry[]> {
  const all = await run<OutboxEntry[]>("outbox", "readonly", (s) =>
    s.index("userId").getAll(userId),
  );
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function saveContext(context: IntakeContext) {
  await run("context", "readwrite", (s) => s.put(context));
}

export async function loadContext(userId: string) {
  return run<IntakeContext | undefined>("context", "readonly", (s) => s.get(userId));
}

/**
 * On sign-out: forget the saved asset lists and the cached form page.
 * Unsent entries stay, so nothing typed in the field is lost; they are sent
 * when the same user signs in again.
 */
export async function forgetIntakeCache() {
  if (typeof indexedDB !== "undefined") {
    await run("context", "readwrite", (s) => s.clear()).catch(() => undefined);
  }
  if (typeof caches !== "undefined") {
    for (const name of await caches.keys()) {
      if (name.startsWith("intake-")) await caches.delete(name);
    }
  }
}
