#!/usr/bin/env bash
# Downloads the self-hosted map for the asset pages, once:
#   - Riyadh map data (OpenStreetMap, via Protomaps), one PMTiles file, about 20 MB
#   - label fonts (glyph ranges) and map icons (sprites)
# Everything goes into MAP_DATA_DIR (default ./mapdata). After this, maps load
# only from our own server; nothing is fetched from outside while people use the app.
#
# Needs Docker (for the pmtiles extract tool) and curl. Re-run to refresh the map.
set -euo pipefail
cd "$(dirname "$0")/.."

DIR="${MAP_DATA_DIR:-./mapdata}"
# Greater Riyadh: west, south, east, north.
BBOX="${MAP_BBOX:-46.30,24.40,47.20,25.15}"
MAXZOOM="${MAP_MAXZOOM:-15}"
ASSETS=https://protomaps.github.io/basemaps-assets
mkdir -p "$DIR/fonts" "$DIR/sprites"

echo "== Finding the latest Protomaps build"
BUILD=$(curl -fsS https://build-metadata.protomaps.dev/builds.json | grep -Eo '"key":"[0-9]{8}\.pmtiles"' | tail -n 1 | cut -d'"' -f4)
echo "   $BUILD"

echo "== Extracting Riyadh ($BBOX, zoom 0 to $MAXZOOM)"
docker run --rm -v "$(cd "$DIR" && pwd):/data" protomaps/go-pmtiles:latest \
  extract "https://build.protomaps.com/$BUILD" /data/riyadh.pmtiles.partial \
  --bbox="$BBOX" --maxzoom="$MAXZOOM"
mv "$DIR/riyadh.pmtiles.partial" "$DIR/riyadh.pmtiles"
echo "$BUILD" > "$DIR/SOURCE.txt"

echo "== Downloading label fonts (3 fonts, 256 small files each; a few minutes)"
for font in "Noto Sans Regular" "Noto Sans Medium" "Noto Sans Italic"; do
  mkdir -p "$DIR/fonts/$font"
  echo "   $font"
  for start in $(seq 0 256 65280); do
    [ $((start % 8192)) -eq 0 ] && echo "     $((start * 100 / 65536))%"
    range="$start-$((start + 255))"
    [ -s "$DIR/fonts/$font/$range.pbf" ] && continue
    curl -fsS -o "$DIR/fonts/$font/$range.pbf" "$ASSETS/fonts/${font// /%20}/$range.pbf" || true
  done
done
# Ranges the font does not cover are left as empty files by a failed download.
find "$DIR/fonts" -type f -empty -delete

echo "== Downloading map icons"
for f in light.json light.png light@2x.json light@2x.png; do
  curl -fsS -o "$DIR/sprites/$f" "$ASSETS/sprites/v4/$f"
done

du -sh "$DIR"
echo "Map ready in $DIR. Map data (c) OpenStreetMap contributors, ODbL."
