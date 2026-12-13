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
set -euo pipefail

FILE="${1:-}"
MODE="${2:-check}"
[ -f "$FILE" ] || { echo "usage: $0 <backup.dump> [--replace-live]"; exit 1; }

# Read single keys from .env without executing it.
env_value() { grep -E "^$1=" .env 2>/dev/null | tail -n 1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//'; }
DB="$(env_value POSTGRES_DB)"; DB="${DB:-portfolio}"
STORAGE="$(env_value STORAGE_DIR_HOST)"; STORAGE="${STORAGE:-./storage}"
ARCHIVE="${FILE%.dump}.files.tar.gz"
USER="$(env_value POSTGRES_USER)"; USER="${USER:-portfolio}"
psql_db() { docker compose exec -T db psql -v ON_ERROR_STOP=1 -U "$USER" -d "$1" -qtA "${@:2}"; }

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
  psql_db postgres -c "DROP DATABASE IF EXISTS \"$DB\" WITH (FORCE)"
  psql_db postgres -c "CREATE DATABASE \"$DB\""
  docker compose exec -T db pg_restore --no-owner -U "$USER" -d "$DB" < "$FILE"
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
  docker compose start app
  echo "Live database restored from $FILE."
  count_rows "$DB"
  check_files "$DB"
  exit 0
fi

TARGET=restore_check
psql_db postgres -c "DROP DATABASE IF EXISTS $TARGET WITH (FORCE)"
psql_db postgres -c "CREATE DATABASE $TARGET"
docker compose exec -T db pg_restore --no-owner -U "$USER" -d "$TARGET" < "$FILE"

echo
echo "Row counts (restored backup | live database):"
for t in $TABLES; do
  printf '%-16s %8s | %s\n' "$t" "$(psql_db $TARGET -c "SELECT count(*) FROM $t")" \
    "$(psql_db "$DB" -c "SELECT count(*) FROM $t")"
done
echo
check_files "$TARGET"
echo
echo "Restore test complete. The live database was not changed."
echo "Remove the scratch copy with: docker compose exec db dropdb -U $USER $TARGET"
