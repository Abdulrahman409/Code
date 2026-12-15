"use client";

/**
 * Makes large phone photos smaller before they wait in the outbox, so they
 * send faster on a weak network. Longest side at most 2400 pixels, which
 * keeps a deed readable. PDFs, HEIC and small images are kept as they are.
 */
const MAX_SIDE = 2400;
const SHRINKABLE = ["image/jpeg", "image/png", "image/webp"];

export async function shrinkImage(file: File): Promise<{ blob: Blob; name: string; type: string }> {
  const keep = { blob: file as Blob, name: file.name, type: file.type };
  if (!SHRINKABLE.includes(file.type) || typeof createImageBitmap === "undefined") return keep;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 1.5 * 1024 * 1024) return keep;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    if (!blob || blob.size >= file.size) return keep;
    return { blob, name: file.name.replace(/\.[^.]+$/, "") + ".jpg", type: "image/jpeg" };
  } catch {
    return keep;
  }
}
