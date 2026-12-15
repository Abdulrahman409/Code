/**
 * Optional AI reading of deeds and leases (fixed decision 2). Off unless the
 * asset's owner has given consent. Each reading suggests field values with a
 * confidence from 0 to 1; a person always checks them before they are saved.
 */

export type ReadKind = "DEED" | "LEASE";

/** Deed fields that map to asset fields the reviewer can correct. */
export const DEED_FIELDS = ["deedNumber", "district", "areaSqm"] as const;

/** Lease fields that map to the lease form (src/lib/leases/schemas.ts). */
export const LEASE_FIELDS = [
  "tenantName",
  "startDate",
  "endDate",
  "annualRent",
  "paymentFrequency",
  "ejarContractNumber",
] as const;

export const FIELDS_BY_KIND = { DEED: DEED_FIELDS, LEASE: LEASE_FIELDS } as const;

/** File types the Claude API can read. HEIC is not one of them. */
export const READABLE_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
] as const;
export type ReadableType = (typeof READABLE_TYPES)[number];

export type FieldReading = { value: string | null; confidence: number };
export type FieldReadings = Record<string, FieldReading>;

export type ReaderInput = { kind: ReadKind; mediaType: ReadableType; data: Buffer; model: string };

/** `fields` is null when the call failed or the answer could not be used. */
export type ReaderResult = {
  fields: FieldReadings | null;
  inputTokens: number | null;
  outputTokens: number | null;
};

/** Anything that can read a document. The real one calls Claude; tests use a stand-in. */
export interface DocumentReader {
  read(input: ReaderInput): Promise<ReaderResult>;
}

/** One file read. Stored in Submission.suggestedValues. */
export type Reading = {
  attachmentId: string;
  kind: ReadKind;
  /** Models used, in order: the main model, then the fallback if it ran. */
  models: string[];
  fields: FieldReadings;
  /** Fields still below the threshold after the fallback: highlighted on screen. */
  lowConfidence: string[];
};

export type Suggestions = { threshold: number; readings: Reading[] };
