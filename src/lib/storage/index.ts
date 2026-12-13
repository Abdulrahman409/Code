import { createHash } from "node:crypto";
import { mkdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Where uploaded files live. The app only talks to this interface, so the
 * local folder used now can be swapped for OCI Object Storage later without
 * touching the upload or download code.
 *
 * Keys look like org/<organizationId>/assets/<assetId>/<attachmentId>.<ext>.
 * They are made by the app, never taken from the user.
 */
export interface FileStorage {
  put(key: string, bytes: Buffer): Promise<void>;
  get(key: string): Promise<Buffer | null>;
  remove(key: string): Promise<void>;
}

const KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*(\/[A-Za-z0-9][A-Za-z0-9._-]*)*$/;

/** Local folder driver. STORAGE_DIR defaults to ./storage. */
export class LocalStorage implements FileStorage {
  constructor(private readonly root: string) {}

  private pathFor(key: string) {
    if (!KEY_PATTERN.test(key) || key.includes("..")) throw new Error("Invalid storage key");
    const full = path.resolve(this.root, key);
    if (!full.startsWith(path.resolve(this.root) + path.sep))
      throw new Error("Invalid storage key");
    return full;
  }

  async put(key: string, bytes: Buffer) {
    const full = this.pathFor(key);
    await mkdir(path.dirname(full), { recursive: true });
    // Write to a temporary name first so a half-written file is never served.
    const partial = `${full}.partial`;
    await writeFile(partial, bytes, { flag: "wx" });
    await rename(partial, full);
  }

  async get(key: string) {
    const full = this.pathFor(key);
    try {
      return await readFile(full);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw err;
    }
  }

  async remove(key: string) {
    const full = this.pathFor(key);
    if (await stat(full).catch(() => null)) await unlink(full);
  }
}

let instance: FileStorage | null = null;

export function getStorage(): FileStorage {
  instance ??= new LocalStorage(path.resolve(process.env.STORAGE_DIR || "./storage"));
  return instance;
}

export function sha256(bytes: Buffer) {
  return createHash("sha256").update(bytes).digest("hex");
}
