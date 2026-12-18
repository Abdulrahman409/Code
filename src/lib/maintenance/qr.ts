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

/** The QR code as an SVG string, drawn on our server (nothing external). */
export function qrSvg(url: string) {
  return QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
}
