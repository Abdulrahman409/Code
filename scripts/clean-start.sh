#!/usr/bin/env bash
# Clean start for real data: empties the main database so a real company can
# begin on it, then creates its first administrator.
#
#   ./scripts/clean-start.sh --org "اسم الجهة" --email admin@example.sa --name "اسم المسؤول"
#
# What it does, in order:
#   1. Refuses if the main database holds any user outside the demo accounts
#      (@example.test): that would be real data, and this script never deletes it.
#   2. Asks you to type CLEAN to go on.
#   3. Takes a backup of the database and uploaded files into ./backups.
#   4. Sets SEED_ON_EMPTY=false in .env, so demo data never loads again.
#   5. Removes the main database and moves ./storage aside into ./backups.
#   6. Starts the stack on an empty database and creates the first admin,
#      printing a one-time password.
#
# The demo copy (./scripts/up.sh --demo) has its own database and is not touched.
# Your .env secrets, the map and the local certificate are kept.
set -euo pipefail
cd "$(dirname "$0")/.."

org=""
email=""
name=""
while [ $# -gt 0 ]; do
  case "$1" in
    --org) org="${2:-}"; shift 2 ;;
    --email) email="${2:-}"; shift 2 ;;
    --name) name="${2:-}"; shift 2 ;;
    *) echo "Unknown option: $1"; exit 1 ;;
  esac
done
if [ -z "$org" ] || [ -z "$email" ] || [ -z "$name" ]; then
  echo 'Usage: ./scripts/clean-start.sh --org "<company>" --email <admin email> --name "<admin full name>"'
  exit 1
fi
case "$email" in
  *@example.test) echo "Use the admin's real email address, not an @example.test one."; exit 1 ;;
esac
if [ ! -f .env ]; then
  echo "No .env yet. Run ./scripts/up.sh once first."
  exit 1
fi

# 1. The guard. Start the database alone if it is not running.
docker compose up -d db >/dev/null 2>&1
ready=no
for _ in $(seq 1 30); do
  if docker compose exec -T db sh -c 'pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"' </dev/null >/dev/null 2>&1; then
    ready=yes
    break
  fi
  sleep 2
done
if [ "$ready" != "yes" ]; then
  echo "Stopped: the database did not answer, so its contents could not be checked."
  echo "Nothing changed. Run ./scripts/up.sh, wait until it is up, and try again."
  exit 1
fi
psql_main() {
  # </dev/null: docker would otherwise read the answer typed below.
  docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "$0"' "$1" </dev/null
}
# If the check itself fails, stop: an unreadable database is never treated as empty.
if ! has_users=$(psql_main "SELECT to_regclass('public.\"user\"') IS NOT NULL" 2>/dev/null) ||
  { [ "$has_users" != "t" ] && [ "$has_users" != "f" ]; }; then
  echo "Stopped: the database could not be read, so its contents could not be checked."
  echo "Nothing changed. Check POSTGRES_USER and POSTGRES_DB in .env against the running database."
  exit 1
fi
if [ "$has_users" = "t" ]; then
  real=$(psql_main "SELECT count(*) FROM \"user\" WHERE email NOT LIKE '%@example.test'")
  if [ "$real" != "0" ]; then
    echo "Stopped: the database has $real user(s) outside the demo accounts."
    echo "That is real data, and this script never deletes it."
    echo "To go back to an earlier state, use ./scripts/restore.sh (see docs/LOCAL.md)."
    exit 1
  fi
fi

# 2. Confirmation.
echo "This empties the main database at https://localhost and moves ./storage aside."
echo "Only demo data is there now. A backup is taken first. The demo copy is not touched."
printf "Type CLEAN to go on: "
read -r answer || answer=""
if [ "$answer" != "CLEAN" ]; then
  echo "Nothing changed."
  exit 1
fi

stamp=$(date +%Y%m%d-%H%M%S)
mkdir -p backups storage

# 3. Backup (database and uploaded files), through the backup container's script.
if [ "$has_users" = "t" ]; then
  echo "Taking a backup..."
  docker compose run --rm --no-deps --entrypoint /bin/sh backup /scripts/backup.sh
fi

# 4. Demo data never loads into the main database again.
if grep -q '^SEED_ON_EMPTY=' .env; then
  sed -i.bak -e 's|^SEED_ON_EMPTY=.*|SEED_ON_EMPTY=false|' .env
  rm -f .env.bak
else
  printf '\nSEED_ON_EMPTY=false\n' >> .env
fi

# 5. Remove the main database volume (only that one) and move the files aside.
container=$(docker compose ps -aq db)
volume=$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/var/lib/postgresql/data"}}{{.Name}}{{end}}{{end}}' "$container")
docker compose stop caddy app backup db >/dev/null 2>&1 || true
docker compose rm -f db >/dev/null
docker volume rm "$volume" >/dev/null
echo "Main database removed."
if [ -n "$(ls -A storage 2>/dev/null)" ]; then
  mv storage "backups/storage-before-clean-$stamp"
  mkdir -p storage
  echo "Earlier uploaded files moved to backups/storage-before-clean-$stamp."
fi

# 6. Start on an empty database, then create the first admin.
./scripts/up.sh
echo
docker compose run --rm migrate npx tsx scripts/create-admin.ts --org "$org" --email "$email" --name "$name"
echo
echo "Done. Sign in at https://localhost with the email above and the one-time password."
echo "Then open Settings > Setup to see what the company still has to set."
