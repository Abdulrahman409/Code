#!/usr/bin/env bash
# Updates the code on the Mac to the latest version on GitHub and restarts.
# Run it from the portfolio folder: ./scripts/update.sh
#
# Your data stays: .env, storage (uploaded files), mapdata and backups are
# never touched, and the database keeps its contents. New database changes
# (migrations) are applied when the app starts. A backup is taken first.
set -euo pipefail

# Everything runs inside main, so bash has read the whole script before this
# script replaces its own file in step 3.
main() {
  cd "$(dirname "$0")/.."
  if [ ! -f compose.yaml ] || [ ! -f scripts/up.sh ]; then
    echo "Run this from the portfolio folder, for example: cd ~/Documents/portfolio"
    exit 1
  fi

  url="${UPDATE_ZIP_URL:-https://github.com/abdulrahman409/code/archive/refs/heads/claude/confident-einstein-didvl7.zip}"
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT

  echo "1/4 Downloading the latest code..."
  curl -fsSL "$url" -o "$tmp/code.zip"
  unzip -q "$tmp/code.zip" -d "$tmp/unpacked"
  src=$(find "$tmp/unpacked" -mindepth 1 -maxdepth 1 -type d | head -n 1)
  if [ -z "$src" ] || [ ! -f "$src/compose.yaml" ]; then
    echo "The download does not look like the project. Nothing was changed."
    exit 1
  fi

  echo "2/4 Taking a backup..."
  if docker compose ps --status running --services 2>/dev/null | grep -qx db; then
    # A fresh one-off container, so it always runs the current backup script.
    docker compose run --rm --no-deps -T --entrypoint /bin/sh backup /scripts/backup.sh
  else
    echo "    The database is not running; no backup needed."
  fi

  echo "3/4 Replacing the code (.env, storage, mapdata and backups stay as they are)..."
  rsync -a --delete \
    --exclude /.env --exclude /storage/ --exclude /mapdata/ --exclude /backups/ --exclude /.git/ \
    "$src/" ./
  chmod +x scripts/*.sh

  echo "4/4 Rebuilding and restarting (a few minutes)..."
  ./scripts/up.sh
}

main "$@"
