import type { StyleSpecification } from "maplibre-gl";

type LayersFn = typeof import("@protomaps/basemaps").layers;
type Flavor = Parameters<LayersFn>[1];

/**
 * The map style for our own map files. Each file gets its own source and its
 * own copy of the light layers, drawn in order: the Kingdom map first, the
 * city map on top. Where the city map has tiles it covers the Kingdom map;
 * elsewhere the Kingdom map shows through. Labels that land on the same spot
 * from both files are dropped by the map's own collision check.
 */
export function ownMapStyle(opts: {
  origin: string;
  files: string[];
  locale: string;
  layers: LayersFn;
  flavor: Flavor;
}): StyleSpecification {
  const { origin, files, locale } = opts;
  const sources: StyleSpecification["sources"] = {};
  const layers: StyleSpecification["layers"] = [];
  files.forEach((file, i) => {
    const id = i === 0 ? "protomaps" : `protomaps-${i}`;
    sources[id] = {
      type: "vector",
      url: `pmtiles://${origin}/api/map/${file}`,
      attribution: "© OpenStreetMap contributors",
    };
    for (const layer of opts.layers(id, opts.flavor, { lang: locale })) {
      if (i === 0) layers.push(layer);
      else if (layer.type !== "background") layers.push({ ...layer, id: `${id}-${layer.id}` });
    }
  });
  return {
    version: 8,
    glyphs: `${origin}/api/map/fonts/{fontstack}/{range}.pbf`,
    sprite: `${origin}/api/map/sprites/light`,
    sources,
    layers,
  };
}
