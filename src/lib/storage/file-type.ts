/**
 * Recognises an uploaded file from its first bytes, not from its name or the
 * type the browser claims. Only the formats below are accepted.
 */
export type AcceptedType = { mime: string; ext: string; image: boolean };

export const ACCEPTED_TYPES = {
  pdf: { mime: "application/pdf", ext: "pdf", image: false },
  jpeg: { mime: "image/jpeg", ext: "jpg", image: true },
  png: { mime: "image/png", ext: "png", image: true },
  webp: { mime: "image/webp", ext: "webp", image: true },
  heic: { mime: "image/heic", ext: "heic", image: false }, // most browsers cannot show HEIC inline
} satisfies Record<string, AcceptedType>;

const ascii = (bytes: Uint8Array, start: number, end: number) =>
  String.fromCharCode(...bytes.subarray(start, end));

export function detectFileType(bytes: Uint8Array): AcceptedType | null {
  if (bytes.length < 12) return null;
  if (ascii(bytes, 0, 5) === "%PDF-") return ACCEPTED_TYPES.pdf;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return ACCEPTED_TYPES.jpeg;
  if ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => bytes[i] === b)) {
    return ACCEPTED_TYPES.png;
  }
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP") return ACCEPTED_TYPES.webp;
  if (ascii(bytes, 4, 8) === "ftyp") {
    const brand = ascii(bytes, 8, 12);
    if (["heic", "heix", "heim", "heis", "mif1", "msf1"].includes(brand))
      return ACCEPTED_TYPES.heic;
  }
  return null;
}

/** Upload size limit in bytes, from ATTACHMENT_MAX_MB (default 15). */
export function maxUploadBytes() {
  const mb = Number(process.env.ATTACHMENT_MAX_MB || 15);
  return (Number.isFinite(mb) && mb > 0 ? mb : 15) * 1024 * 1024;
}
