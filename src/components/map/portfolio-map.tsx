"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";

export type MapPin = {
  assetId: string;
  code: string;
  href: string;
  color: string;
  latitude: number;
  longitude: number;
  /** Lines under the code in the pin's popup, plain text. */
  lines: string[];
};

/** Riyadh city centre, used when no asset has a location yet. */
const RIYADH: [number, number] = [46.6753, 24.7136];

/**
 * Map of the whole portfolio, one coloured pin per asset with a location.
 * Like the asset map, everything it loads comes from our own server.
 * Popups are built from text nodes, never from HTML strings.
 * Map data (c) OpenStreetMap contributors.
 */
export function PortfolioMap(props: {
  pins: MapPin[];
  locale: string;
  label: string;
  failedText: string;
  openText: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const { pins, locale, openText } = props;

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
        center: RIYADH,
        zoom: 10,
        maxZoom: 18,
        attributionControl: { compact: false },
        cooperativeGestures: false,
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
          layers: layers("protomaps", namedFlavor("light"), { lang: locale }),
        },
      });
      map.addControl(new maplibre.NavigationControl({ showCompass: false }), "top-left");

      const bounds = new maplibre.LngLatBounds();
      for (const pin of pins) {
        const body = document.createElement("div");
        body.dir = "auto";
        body.className = "text-sm";
        const title = document.createElement("a");
        title.href = pin.href;
        title.className = "link font-semibold";
        title.textContent = pin.code;
        body.append(title);
        for (const line of pin.lines) {
          const p = document.createElement("p");
          p.className = "text-gray-600";
          p.textContent = line;
          body.append(p);
        }
        const open = document.createElement("a");
        open.href = pin.href;
        open.className = "link mt-1 inline-block text-xs";
        open.textContent = openText;
        body.append(open);

        const marker = new maplibre.Marker({ color: pin.color })
          .setLngLat([pin.longitude, pin.latitude])
          .setPopup(new maplibre.Popup({ offset: 24, closeButton: false }).setDOMContent(body))
          .addTo(map);
        const el = marker.getElement();
        el.dataset.testid = "map-pin";
        el.dataset.code = pin.code;
        el.setAttribute("aria-label", pin.code);
        el.style.cursor = "pointer";
        bounds.extend([pin.longitude, pin.latitude]);
      }
      if (pins.length === 1) map.setCenter([pins[0].longitude, pins[0].latitude]).setZoom(13);
      else if (pins.length > 1) map.fitBounds(bounds, { padding: 56, maxZoom: 14, duration: 0 });

      map.once("load", () => !cancelled && setState("ready"));
      map.on("error", (e) => {
        if (!map?.loaded() && /pmtiles|source|404/i.test(String(e.error?.message)))
          setState("failed");
      });
    })().catch(() => !cancelled && setState("failed"));

    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [pins, locale, openText]);

  return (
    <div className="relative h-full">
      <div
        ref={container}
        role="region"
        aria-label={props.label}
        data-testid="portfolio-map"
        data-state={state}
        data-pins={pins.map((p) => p.code).join(" ")}
        dir="ltr"
        className="size-full overflow-hidden rounded-md"
      />
      {state === "failed" && (
        <p
          role="alert"
          className="absolute inset-x-0 bottom-0 m-2 rounded bg-white/90 p-2 text-sm text-gray-600"
        >
          {props.failedText}
        </p>
      )}
    </div>
  );
}
