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

  # The branch this folder follows: UPDATE_BRANCH in .env (a second copy for
  # the build branch sets it), otherwise the pilot branch.
  branch=$(grep '^UPDATE_BRANCH=' .env 2>/dev/null | head -n 1 | cut -d= -f2- || true)
  branch=${branch:-claude/confident-einstein-didvl7}
  site=$(grep '^PUBLIC_URL=' .env 2>/dev/null | head -n 1 | cut -d= -f2- || true)
  site=${site:-https://localhost}
  url="${UPDATE_ZIP_URL:-https://github.com/abdulrahman409/code/archive/refs/heads/${branch}.zip}"
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT

  echo "1/5 Downloading the latest code (${branch})..."
  curl -fsSL "$url" -o "$tmp/code.zip"
  # ditto (built into macOS) keeps non-English file names intact; the Mac's
  # unzip mangles them and stops with a false "disk full" error.
  if command -v ditto >/dev/null 2>&1; then
    ditto -x -k "$tmp/code.zip" "$tmp/unpacked"
  else
    unzip -q "$tmp/code.zip" -d "$tmp/unpacked"
  fi
  src=$(find "$tmp/unpacked" -mindepth 1 -maxdepth 1 -type d | head -n 1)
  if [ -z "$src" ] || [ ! -f "$src/compose.yaml" ]; then
    echo "The download does not look like the project. Nothing was changed."
    exit 1
  fi

  echo "2/5 Taking a backup..."
  if docker compose ps --status running --services 2>/dev/null | grep -qx db; then
    # A fresh one-off container, so it always runs the current backup script.
    docker compose run --rm --no-deps -T --entrypoint /bin/sh backup /scripts/backup.sh
  else
    echo "    The database is not running; no backup needed."
  fi

  echo "3/5 Replacing the code (.env, storage, mapdata and backups stay as they are)..."
  rsync -a --delete \
    --exclude /.env --exclude /storage/ --exclude /mapdata/ --exclude /backups/ --exclude /.git/ \
    --exclude '/storage.*/' --exclude /office-certificate/ \
    "$src/" ./
  chmod +x scripts/*.sh

  echo "4/5 Rebuilding and restarting (a few minutes)..."
  ./scripts/up.sh

  # Caddy keeps running across updates and can hold on to the old app
  # container, so the site stops answering. A restart clears that.
  echo
  echo "5/5 Restarting Caddy and checking ${site}..."
  docker compose restart caddy >/dev/null
  for _ in $(seq 1 45); do
    if [ "$(curl -sk -o /dev/null -w '%{http_code}' "${site}/login" || true)" = "200" ]; then
      echo "    Ready: open ${site} (quit and reopen Safari if it still shows an error)."
      return 0
    fi
    sleep 2
  done
  echo "    ${site} is not answering yet. Wait a minute and reload."
  echo "    If it still fails, send the output of: docker compose ps; docker compose logs --tail=40 app caddy"
}

main "$@"
