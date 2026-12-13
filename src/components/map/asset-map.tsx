"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";

/**
 * Map of one asset's location. Everything it loads (tiles, fonts, icons and
 * MapLibre's worker) comes from our own server; nothing is fetched elsewhere.
 * Map data (c) OpenStreetMap contributors.
 */
export function AssetMap(props: {
  latitude: number;
  longitude: number;
  locale: string;
  label: string;
  failedText: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    let map: import("maplibre-gl").Map | undefined;
    let cancelled = false;

    (async () => {
      const [maplibre, { Protocol }, { layers, namedFlavor }] = await Promise.all([
        import("maplibre-gl"),
        import("pmtiles"),
        import("@protomaps/basemaps"),
      ]);
      if (cancelled || !container.current) return;

      maplibre.setWorkerUrl(`/vendor/maplibre-gl-worker-${maplibre.getVersion()}.mjs`);
      const protocol = new Protocol();
      maplibre.addProtocol("pmtiles", protocol.tile);

      const origin = window.location.origin;
      map = new maplibre.Map({
        container: container.current,
        center: [props.longitude, props.latitude],
        zoom: 14,
        maxZoom: 18,
        attributionControl: { compact: false },
        style: {
          version: 8,
          glyphs: `${origin}/api/map/fonts/{fontstack}/{range}.pbf`,
          sprite: `${origin}/api/map/sprites/light`,
          sources: {
            protomaps: {
              type: "vector",
              url: `pmtiles://${origin}/api/map/riyadh.pmtiles`,
              attribution: "© OpenStreetMap contributors",
            },
          },
          layers: layers("protomaps", namedFlavor("light"), { lang: props.locale }),
        },
      });
      map.addControl(new maplibre.NavigationControl({ showCompass: false }), "top-left");
      new maplibre.Marker({ color: "#0f5b4b" })
        .setLngLat([props.longitude, props.latitude])
        .addTo(map);
      map.once("load", () => !cancelled && setState("ready"));
      map.on("error", (e) => {
        // A missing tile or glyph is not fatal; a broken map file is.
        if (!map?.loaded() && /pmtiles|source/i.test(String(e.error?.message))) setState("failed");
      });
    })().catch(() => !cancelled && setState("failed"));

    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [props.latitude, props.longitude, props.locale]);

  return (
    <div>
      <div
        ref={container}
        role="region"
        aria-label={props.label}
        data-testid="asset-map"
        data-state={state}
        dir="ltr"
        className="h-80 w-full overflow-hidden rounded border border-gray-200"
      />
      {state === "failed" && (
        <p role="alert" className="mt-2 text-sm text-gray-600">
          {props.failedText}
        </p>
      )}
    </div>
  );
}
