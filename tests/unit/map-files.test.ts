import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { layers, namedFlavor } from "@protomaps/basemaps";
import { ownMapStyle } from "@/components/map/style";

vi.mock("server-only", () => ({}));
const { mapFilePath, mapSources } = await import("@/lib/map/files");

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "map-"));
  vi.stubEnv("MAP_DATA_DIR", dir);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

describe("map files", () => {
  it("draws the Kingdom map under the city map", async () => {
    await writeFile(path.join(dir, "cities.pmtiles"), "x");
    await writeFile(path.join(dir, "kingdom.pmtiles"), "x");
    await writeFile(path.join(dir, "riyadh.pmtiles"), "x");
    expect(await mapSources()).toEqual(["kingdom.pmtiles", "cities.pmtiles"]);
  });

  it("uses the older Riyadh file only when neither new file is there", async () => {
    expect(await mapSources()).toEqual([]);
    await writeFile(path.join(dir, "riyadh.pmtiles"), "x");
    expect(await mapSources()).toEqual(["riyadh.pmtiles"]);
    await writeFile(path.join(dir, "kingdom.pmtiles"), "x");
    expect(await mapSources()).toEqual(["kingdom.pmtiles"]);
  });

  it("serves only the known file names", () => {
    expect(mapFilePath("kingdom.pmtiles")).toBe(path.join(dir, "kingdom.pmtiles"));
    expect(mapFilePath("cities.pmtiles")).not.toBeNull();
    expect(mapFilePath("planet.pmtiles")).toBeNull();
    expect(mapFilePath("../kingdom.pmtiles")).toBeNull();
  });
});

describe("map style", () => {
  const style = (files: string[]) =>
    ownMapStyle({ origin: "https://x", files, locale: "ar", layers, flavor: namedFlavor("light") });

  it("gives each file its own source and unique layer ids, with one background", () => {
    const s = style(["kingdom.pmtiles", "cities.pmtiles"]);
    expect(Object.keys(s.sources)).toEqual(["protomaps", "protomaps-1"]);
    expect(s.sources["protomaps-1"]).toMatchObject({
      url: "pmtiles://https://x/api/map/cities.pmtiles",
    });
    const ids = s.layers.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(s.layers.filter((l) => l.type === "background")).toHaveLength(1);
    // The city layers come after (on top of) all the Kingdom layers.
    const lastKingdom = s.layers.findLastIndex((l) => "source" in l && l.source === "protomaps");
    const firstCity = s.layers.findIndex((l) => "source" in l && l.source === "protomaps-1");
    expect(firstCity).toBeGreaterThan(lastKingdom);
  });

  it("is the plain single-file style when there is one file", () => {
    const s = style(["riyadh.pmtiles"]);
    expect(s.layers).toEqual(layers("protomaps", namedFlavor("light"), { lang: "ar" }));
  });
});
