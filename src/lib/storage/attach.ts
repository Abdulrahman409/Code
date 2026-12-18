import { randomUUID } from "node:crypto";
import { InputError, type UserContext } from "@/lib/authz/types";
import type { ScopedDb } from "@/lib/db/scoped";
import { getStorage, sha256 } from "./index";
import { detectFileType, maxUploadBytes } from "./file-type";

/**
 * Shared helpers for files sent with a form (maintenance photos and invoices,
 * compliance documents). Files are checked from their content before anything
 * is saved, stored through getStorage() and recorded as an attachment through
 * the scoped client, which checks every link.
 */

export const files = (form: FormData, name: string) =>
  form.getAll(name).filter((f): f is File => f instanceof File && f.size > 0);

/** Checks files before anything is saved, so a bad file saves nothing. */
export async function checkFiles(list: File[], field: string, imagesOnly: boolean) {
  for (const file of list) {
    if (file.size > maxUploadBytes()) throw new InputError({ [field]: "fileTooLarge" });
    const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    const type = detectFileType(head);
    if (!type || (imagesOnly && !type.image)) {
      throw new InputError({ [field]: imagesOnly ? "photoType" : "fileType" });
    }
  }
}

export type AttachLink = {
  assetId: string;
  maintenanceRequestId?: string;
  expenseId?: string;
  complianceDocumentId?: string;
};

export async function storeFile(
  db: ScopedDb,
  // userId is empty for a tenant's link: the photo then has no uploader.
  user: Pick<UserContext, "userId" | "organizationId">,
  link: AttachLink,
  file: File,
  kind: "MAINTENANCE_PHOTO" | "INVOICE" | "COMPLIANCE",
  baseName: string,
) {
  const bytes = Buffer.from(await file.arrayBuffer());
  const type = detectFileType(bytes);
  if (!type) throw new InputError({ _form: "fileType" });
  const key = `org/${user.organizationId}/assets/${link.assetId}/${randomUUID()}.${type.ext}`;
  const storage = getStorage();
  await storage.put(key, bytes);
  try {
    await db.attachment.create({
      data: {
        ...link,
        kind,
        storageKey: key,
        fileName: `${baseName}.${type.ext}`,
        mimeType: type.mime,
        sizeBytes: bytes.length,
        checksumSha256: sha256(bytes),
        uploadedById: user.userId || null,
      } as never,
    });
  } catch (err) {
    await storage.remove(key);
    throw err;
  }
}
