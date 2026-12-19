import "server-only";
import { stat } from "node:fs/promises";
import path from "node:path";

/**
 * The self-hosted map lives in MAP_DATA_DIR (default ./mapdata), filled once by
 * scripts/fetch-map.sh. Only these paths can be served from it.
 *
 * kingdom.pmtiles is a light map of all of Saudi Arabia (no street detail);
 * cities.pmtiles has street detail for the chosen cities. riyadh.pmtiles is
 * the older Riyadh-only file, still used when the two newer ones are missing.
 */
export const MAP_FILES = ["kingdom.pmtiles", "cities.pmtiles"] as const;
const LEGACY_FILE = "riyadh.pmtiles";
const ALLOWED = [
  /^(kingdom|cities|riyadh)\.pmtiles$/,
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

async function present(name: string) {
  const file = mapFilePath(name);
  return Boolean(file && (await stat(file).catch(() => null))?.isFile());
}

/**
 * The map files to draw, bottom first: the Kingdom map under the city map.
 * Empty when no map is installed.
 */
export async function mapSources(): Promise<string[]> {
  const found: string[] = [];
  for (const name of MAP_FILES) if (await present(name)) found.push(name);
  if (found.length === 0 && (await present(LEGACY_FILE))) found.push(LEGACY_FILE);
  return found;
}
