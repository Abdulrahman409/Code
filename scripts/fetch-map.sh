#!/usr/bin/env bash
# Downloads the self-hosted map, once:
#   - kingdom.pmtiles: a light map of all of Saudi Arabia (zoom 0 to 10, no streets)
#   - cities.pmtiles: street detail for the chosen cities (zoom 0 to 15)
#   - label fonts (glyph ranges) and map icons (sprites)
# Map data is OpenStreetMap, via Protomaps. Everything goes into MAP_DATA_DIR
# (default ./mapdata). After this, maps load only from our own server; nothing
# is fetched from outside while people use the app.
#
# Choose the cities with MAP_CITIES (default "riyadh jeddah dammam").
# Needs Docker (for the pmtiles extract tool) and curl. Re-run to refresh the map.
set -euo pipefail
cd "$(dirname "$0")/.."

DIR="${MAP_DATA_DIR:-./mapdata}"
# Saudi Arabia: west, south, east, north.
KINGDOM_BBOX="${MAP_KINGDOM_BBOX:-34.40,16.30,55.70,32.20}"
KINGDOM_MAXZOOM="${MAP_KINGDOM_MAXZOOM:-10}"
CITY_MAXZOOM="${MAP_MAXZOOM:-15}"
CITIES="${MAP_CITIES:-riyadh jeddah dammam}"
ASSETS=https://protomaps.github.io/basemaps-assets
mkdir -p "$DIR/fonts" "$DIR/sprites"

# Street-detail box for each city: west south east north.
city_box() {
  case "$1" in
    riyadh) echo "46.30 24.40 47.20 25.15" ;;
    jeddah) echo "38.95 21.25 39.40 21.95" ;;
    dammam) echo "49.90 26.15 50.25 26.65" ;; # Dammam, Khobar, Dhahran and Qatif
    makkah) echo "39.70 21.30 40.00 21.55" ;;
    madinah) echo "39.45 24.35 39.75 24.60" ;;
    *) echo "Unknown city for the map: $1" >&2; exit 1 ;;
  esac
}

extract() { # name, extra pmtiles arguments...
  local name=$1; shift
  docker run --rm -v "$(cd "$DIR" && pwd):/data" protomaps/go-pmtiles:latest \
    extract "https://build.protomaps.com/$BUILD" "/data/$name.partial" "$@"
  mv "$DIR/$name.partial" "$DIR/$name"
}

echo "== Finding the latest Protomaps build"
BUILD=$(curl -fsS https://build-metadata.protomaps.dev/builds.json | grep -Eo '"key":"[0-9]{8}\.pmtiles"' | tail -n 1 | cut -d'"' -f4)
echo "   $BUILD"

echo "== Extracting the Kingdom ($KINGDOM_BBOX, zoom 0 to $KINGDOM_MAXZOOM)"
extract kingdom.pmtiles --bbox="$KINGDOM_BBOX" --maxzoom="$KINGDOM_MAXZOOM"

echo "== Extracting the cities ($CITIES, zoom 0 to $CITY_MAXZOOM)"
polygons=""
for city in $CITIES; do
  box=$(city_box "$city")
  read -r w s e n <<<"$box"
  polygons="$polygons${polygons:+,}[[[$w,$s],[$e,$s],[$e,$n],[$w,$n],[$w,$s]]]"
done
echo "{\"type\":\"MultiPolygon\",\"coordinates\":[$polygons]}" > "$DIR/cities.geojson"
extract cities.pmtiles --region=/data/cities.geojson --maxzoom="$CITY_MAXZOOM"
rm -f "$DIR/cities.geojson" "$DIR/riyadh.pmtiles" # the older Riyadh-only file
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
