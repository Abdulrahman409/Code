// Copies MapLibre's background worker into public/vendor so the browser loads
// it from our own server. Runs before every build and dev start.
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const pkgDir = path.dirname(require.resolve("maplibre-gl/package.json"));
const { version } = JSON.parse(readFileSync(path.join(pkgDir, "package.json"), "utf8"));
const outDir = path.resolve("public/vendor");
mkdirSync(outDir, { recursive: true });
for (const f of readdirSync(outDir)) {
  if (f.startsWith("maplibre-gl-worker")) rmSync(path.join(outDir, f));
}
copyFileSync(
  path.join(pkgDir, "dist/maplibre-gl-worker.mjs"),
  path.join(outDir, `maplibre-gl-worker-${version}.mjs`),
);
console.log(`maplibre worker ${version} copied to public/vendor`);
