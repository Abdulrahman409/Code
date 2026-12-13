import "server-only";
import { stat } from "node:fs/promises";
import path from "node:path";

/**
 * The self-hosted map lives in MAP_DATA_DIR (default ./mapdata), filled once by
 * scripts/fetch-map.sh. Only these paths can be served from it.
 */
export const MAP_FILE = "riyadh.pmtiles";
const ALLOWED = [
  /^riyadh\.pmtiles$/,
  /^fonts\/Noto Sans (Regular|Medium|Italic)\/\d{1,5}-\d{1,5}\.pbf$/,
  /^sprites\/light(@2x)?\.(json|png)$/,
];

export function mapDataDir() {
  return path.resolve(process.env.MAP_DATA_DIR || "./mapdata");
}

/** Absolute path for an allowed relative path, or null. */
export function mapFilePath(relative: string) {
  if (!ALLOWED.some((re) => re.test(relative))) return null;
  const root = mapDataDir();
  const full = path.resolve(root, relative);
  return full.startsWith(root + path.sep) ? full : null;
}

export async function mapAvailable() {
  const file = mapFilePath(MAP_FILE);
  return Boolean(file && (await stat(file).catch(() => null))?.isFile());
}
