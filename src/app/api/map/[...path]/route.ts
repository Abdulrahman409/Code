import { open, stat } from "node:fs/promises";
import { protectedRoute } from "@/lib/authz/guard";
import { mapFilePath } from "@/lib/map/files";

const TYPES: Record<string, string> = {
  pmtiles: "application/octet-stream",
  pbf: "application/x-protobuf",
  json: "application/json",
  png: "image/png",
};

/**
 * GET /api/map/<file>: map tiles, label fonts and icons from our own server,
 * for signed-in users who may read assets. The tile file is read in slices
 * (HTTP range requests), so the browser never downloads all of it.
 */
const MAX_REPLY_BYTES = 16 * 1024 * 1024;

export const GET = protectedRoute<{ path: string[] }>(
  "map.get",
  "asset:read",
  async ({ params, request }) => {
    // A font request may name several fonts ("A,B"); we serve the first.
    const parts = params.path.map((p) => decodeURIComponent(p));
    if (parts[0] === "fonts" && parts[1]) parts[1] = parts[1].split(",")[0].trim();
    const relative = parts.join("/");
    const file = mapFilePath(relative);
    const info = file ? await stat(file).catch(() => null) : null;

    if (!file || !info?.isFile()) {
      // A font range the font does not cover: an empty glyph set is valid.
      if (relative.startsWith("fonts/") && relative.endsWith(".pbf") && file) {
        return new Response(new Uint8Array(0), {
          headers: { "Content-Type": TYPES.pbf, "Cache-Control": "private, max-age=86400" },
        });
      }
      return new Response("Not found", { status: 404 });
    }

    const size = info.size;
    const etag = `"${size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}"`;
    const headers: Record<string, string> = {
      "Content-Type": TYPES[relative.split(".").pop()!] ?? "application/octet-stream",
      "Accept-Ranges": "bytes",
      ETag: etag,
      "Cache-Control": "private, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    };

    let start = 0;
    let end = size - 1;
    const range = request.headers.get("range");
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
      if (!m || (m[1] === "" && m[2] === "")) {
        return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
      }
      if (m[1] === "") {
        start = Math.max(0, size - Number(m[2])); // last N bytes
      } else {
        start = Number(m[1]);
        if (m[2] !== "") end = Math.min(Number(m[2]), size - 1);
      }
      if (start > end || start >= size) {
        return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
      }
      headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
    }

    // One reply never holds more than this in memory. The map reads the tile
    // file in small ranges; a request for the whole of a large file is refused,
    // and an over-long range gets a shorter one, which the Range rules allow.
    if (end - start + 1 > MAX_REPLY_BYTES) {
      if (!range) {
        return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
      }
      end = start + MAX_REPLY_BYTES - 1;
      headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
    }

    const length = end - start + 1;
    const buffer = Buffer.alloc(length);
    const handle = await open(file, "r");
    try {
      await handle.read(buffer, 0, length, start);
    } finally {
      await handle.close();
    }
    headers["Content-Length"] = String(length);
    return new Response(new Uint8Array(buffer), { status: range ? 206 : 200, headers });
  },
);
