#!/usr/bin/env bash
# Sets this folder up as a second copy next to the pilot copy on the same Mac,
# for trying the build branch without touching the pilot's database.
# Run it once, from the new folder: ./scripts/build-copy.sh
#
# The second copy gets its own database, uploads and backups (they live in
# this folder and in Docker volumes named after it), its own address
# (https://localhost:8443), its own image name and its own sign-in cookie, so
# both copies can run at the same time. It starts with demo data only.
# Add --no-start to prepare the folder without starting anything.
set -euo pipefail
cd "$(dirname "$0")/.."

name=$(basename "$PWD" | tr '[:upper:]' '[:lower:]' | tr -c 'a-z0-9_-' '-' | sed 's/-*$//')
if [ "$name" = "portfolio" ]; then
  echo "This is the pilot folder. Run this from the second folder, for example ~/Documents/portfolio-build."
  exit 1
fi
if [ -f .env ]; then
  echo "This folder already has a .env, so it is already set up. Nothing was changed."
  echo "To start it: ./scripts/up.sh    To update it: ./scripts/update.sh"
  exit 1
fi

secret() { openssl rand -base64 32 | tr -d '/+=' | cut -c1-40; }
db_password=$(secret)
cp .env.example .env
sed -i.bak \
  -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=${db_password}|" \
  -e "s|^BETTER_AUTH_SECRET=.*|BETTER_AUTH_SECRET=$(secret)|" \
  -e "s|^DEMO_AUTH_SECRET=.*|DEMO_AUTH_SECRET=$(secret)|" \
  -e "s|CHANGE_ME|${db_password}|" \
  -e "s|^PUBLIC_URL=.*|PUBLIC_URL=https://localhost:8443|" \
  .env
rm -f .env.bak

{
  echo
  echo "# --- Second copy (written by scripts/build-copy.sh) ---"
  echo "COMPOSE_PROJECT_NAME=${name}"
  echo "HTTP_PORT=8080"
  echo "HTTPS_PORT=8443"
  echo "IMAGE_TAG=build"
  echo "AUTH_COOKIE_PREFIX=${name}"
  echo "UPDATE_BRANCH=claude/after-pilot-build"
} >> .env

# The map files are large and the same for both copies: read the pilot's.
if [ -d ../portfolio/mapdata ] && [ -n "$(ls -A ../portfolio/mapdata 2>/dev/null)" ]; then
  sed -i.bak -e '/^MAP_DATA_DIR_HOST=/d' .env && rm -f .env.bak
  echo "MAP_DATA_DIR_HOST=../portfolio/mapdata" >> .env
  echo "The map is read from the pilot folder (../portfolio/mapdata)."
else
  echo "No map files found in ../portfolio/mapdata; the map stays empty until ./scripts/fetch-map.sh is run here."
fi

chmod +x scripts/*.sh
echo "Second copy prepared: project ${name}, address https://localhost:8443, follows claude/after-pilot-build."
if [ "${1:-}" = "--no-start" ]; then
  echo "Not started. To start it: ./scripts/up.sh --demo"
  exit 0
fi
./scripts/up.sh --demo
