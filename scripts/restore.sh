#!/usr/bin/env bash
# Restores a backup made by scripts/backup.sh. Run from the repository root
# on the machine that runs Docker Compose.
#
#   scripts/restore.sh backups/portfolio-20270110-020000.dump
#       Restore into a scratch database "restore_check" and compare row
#       counts with the live database. The live data is not touched.
#       This is the restore test (see docs/LOCAL.md).
#
#   scripts/restore.sh backups/portfolio-20270110-020000.dump --replace-live
#       Replace the live database with the backup. Stops the app first,
#       and asks you to type RESTORE to confirm.
#
# Uploaded files: the matching <name>.files.tar.gz next to the .dump is
# checked too. In the restore test every attachment in the backup must have
# its file in the archive. With --replace-live the files folder is restored,
# and the current one is kept aside as storage.before-restore-<time>.
#
# For the automated restore test (tests/integration/backup-restore.test.ts):
# RESTORE_DIRECT=1 talks to PostgreSQL with the local psql and pg_restore
# (PGHOST, PGUSER, PGPASSWORD) instead of through Docker Compose, and
# POSTGRES_DB and RESTORE_TARGET name the live and scratch databases.
set -euo pipefail

FILE="${1:-}"
MODE="${2:-check}"
[ -f "$FILE" ] || { echo "usage: $0 <backup.dump> [--replace-live]"; exit 1; }
if [ "${RESTORE_DIRECT:-}" != "1" ] && [ ! -f compose.yaml ]; then
  echo "Run this from the project folder (the one with compose.yaml)."
  exit 1
fi

# Read single keys from .env without executing it.
# A key missing from .env gives an empty value, not a silent stop.
env_value() { { grep -E "^$1=" .env 2>/dev/null || true; } | tail -n 1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//'; }
DB="${POSTGRES_DB:-$(env_value POSTGRES_DB)}"; DB="${DB:-portfolio}"
STORAGE="$(env_value STORAGE_DIR_HOST)"; STORAGE="${STORAGE:-./storage}"
ARCHIVE="${FILE%.dump}.files.tar.gz"
USER="$(env_value POSTGRES_USER)"; USER="${USER:-portfolio}"
if [ "${RESTORE_DIRECT:-}" = "1" ]; then
  psql_db() { psql -X -v ON_ERROR_STOP=1 -d "$1" -qtA "${@:2}"; }
  restore_into() { pg_restore --no-owner --exit-on-error -d "$1" < "$FILE"; }
else
  psql_db() { docker compose exec -T db psql -v ON_ERROR_STOP=1 -U "$USER" -d "$1" -qtA "${@:2}"; }
  restore_into() { docker compose exec -T db pg_restore --no-owner --exit-on-error -U "$USER" -d "$1" < "$FILE"; }
fi

if [ -f "$FILE.sha256" ]; then
  expected=$(cut -d' ' -f1 "$FILE.sha256")
  actual=$( (sha256sum "$FILE" 2>/dev/null || shasum -a 256 "$FILE") | cut -d' ' -f1)
  [ "$expected" = "$actual" ] || { echo "Checksum mismatch: the backup file is damaged."; exit 1; }
  echo "Checksum OK."
fi
if [ -f "$ARCHIVE" ]; then
  if [ -f "$ARCHIVE.sha256" ]; then
    expected=$(cut -d' ' -f1 "$ARCHIVE.sha256")
    actual=$( (sha256sum "$ARCHIVE" 2>/dev/null || shasum -a 256 "$ARCHIVE") | cut -d' ' -f1)
    [ "$expected" = "$actual" ] || { echo "Checksum mismatch: the files archive is damaged."; exit 1; }
  fi
  echo "Files archive found: $(basename "$ARCHIVE")"
else
  echo "No files archive next to this backup; only the database will be restored."
fi

# Every attachment recorded in database $1 must have its file in the archive.
check_files() {
  [ -f "$ARCHIVE" ] || return 0
  local listed missing total
  listed=$(mktemp)
  tar -tzf "$ARCHIVE" | sed -e 's#^\./##' | sort > "$listed"
  total=$(psql_db "$1" -c 'SELECT count(*) FROM "Attachment"')
  missing=$(psql_db "$1" -c 'SELECT "storageKey" FROM "Attachment"' | sort | comm -23 - "$listed" | wc -l | tr -d ' ')
  rm -f "$listed"
  echo "Attachments: $total recorded, $missing without a file in the archive."
  [ "$missing" = "0" ] || { echo "Some files are missing from the archive."; return 1; }
}

TABLES='"Organization" "Owner" "Asset" "Unit" "Lease" "Payment" "Attachment" "AuditLog" "user"'
count_rows() {
  for t in $TABLES; do
    printf '%-14s %s\n' "$t" "$(psql_db "$1" -c "SELECT count(*) FROM $t")"
  done
}

if [ "$MODE" = "--replace-live" ]; then
  read -r -p "This replaces ALL live data in '$DB' with $FILE. Type RESTORE to continue: " answer
  [ "$answer" = "RESTORE" ] || { echo "Cancelled."; exit 1; }
  docker compose stop app
  # Keep what is live now, so a wrong file can be undone.
  if [ "${RESTORE_DIRECT:-}" != "1" ]; then
    mkdir -p backups
    safety="backups/before-restore-$(date +%Y%m%d-%H%M%S).dump"
    if docker compose exec -T db pg_dump -Fc -U "$USER" -d "$DB" > "$safety" 2>/dev/null && [ -s "$safety" ]; then
      echo "The live database as it was is kept in $safety."
    else
      rm -f "$safety"
      read -r -p "The live database could not be saved first. Type RESTORE again to go on without a copy: " answer
      [ "$answer" = "RESTORE" ] || { docker compose start app; echo "Cancelled."; exit 1; }
    fi
  fi
  psql_db postgres -c "DROP DATABASE IF EXISTS \"$DB\" WITH (FORCE)"
  psql_db postgres -c "CREATE DATABASE \"$DB\""
  restore_into "$DB"
  if [ -f "$ARCHIVE" ]; then
    if [ -d "$STORAGE" ]; then
      aside="${STORAGE%/}.before-restore-$(date +%Y%m%d-%H%M%S)"
      mv "$STORAGE" "$aside"
      echo "Current files moved aside to $aside (delete it once you are satisfied)."
    fi
    mkdir -p "$STORAGE"
    tar -xzf "$ARCHIVE" -C "$STORAGE"
    echo "Files restored into $STORAGE."
  fi
  if [ "${RESTORE_DIRECT:-}" != "1" ]; then
    # An older backup may predate the current code: bring its tables up to date.
    # SEED_ON_EMPTY=false: a restore never loads demo data.
    docker compose run --rm -e SEED_ON_EMPTY=false migrate
    # The backup container must see the restored files folder, not the one moved aside.
    docker compose restart backup >/dev/null 2>&1 || true
  fi
  docker compose start app
  echo "Live database restored from $FILE."
  count_rows "$DB"
  check_files "$DB"
  exit 0
fi

TARGET="${RESTORE_TARGET:-restore_check}"
[ "$TARGET" != "$DB" ] || { echo "The scratch database cannot be the live one."; exit 1; }
psql_db postgres -c "DROP DATABASE IF EXISTS \"$TARGET\" WITH (FORCE)"
psql_db postgres -c "CREATE DATABASE \"$TARGET\""
restore_into "$TARGET"

# Every table in the backup, with its row count in the backup and in the live
# database. The live side may be higher if work happened since the backup.
echo
echo "Row counts (restored backup | live database):"
differ=0
total=0
for t in $(psql_db "$TARGET" -c "SELECT quote_ident(table_name) FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name"); do
  restored=$(psql_db "$TARGET" -c "SELECT count(*) FROM $t")
  live=$(psql_db "$DB" -c "SELECT count(*) FROM $t" 2>/dev/null || echo "-")
  total=$((total + 1))
  [ "$restored" = "$live" ] || differ=$((differ + 1))
  printf '%-28s %8s | %s\n' "$t" "$restored" "$live"
done
echo "$total tables restored; $((total - differ)) with the same count as the live database."
echo
check_files "$TARGET"
echo
echo "Restore test passed. The live database was not changed."
echo "Remove the scratch copy with: docker compose exec db dropdb -U $USER $TARGET"
