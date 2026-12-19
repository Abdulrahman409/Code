import { headers } from "next/headers";
import QRCode from "qrcode";

/**
 * The tenant link's full address, built from the address the staff member is
 * using now (localhost, the office server or the demo tunnel), so the code
 * printed from a machine points back to that same machine.
 */
export async function tenantLinkUrl(token: string) {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}/m/${token}`;
}

/**
 * The QR code as an SVG string, drawn on our server (nothing external). Error
 * correction H still reads with a scratch or a bit of tape across it. The
 * printed sheet passes margin 0 and draws its own 4 mm quiet zone.
 */
export function qrSvg(url: string, margin = 1) {
  return QRCode.toString(url, { type: "svg", margin, errorCorrectionLevel: "H" });
}

/** Paper sizes for the QR sheet; A5 unless the address asks for A4. */
export type SheetSize = "a5" | "a4";
export function sheetSize(value: string | string[] | undefined): SheetSize {
  return value === "a4" ? "a4" : "a5";
}
