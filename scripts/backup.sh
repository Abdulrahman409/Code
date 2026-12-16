#!/bin/sh
# One backup: pg_dump of the database in custom format, plus a compressed copy
# of the uploaded files, written to /backups (a folder on the host, outside the
# Docker volume). Backups older than BACKUP_RETENTION_DAYS are then deleted.
#
# Runs inside the "backup" container. To take one now from the host:
#   docker compose exec backup /scripts/backup.sh
# BACKUP_OUT and STORAGE_IN change the two folders; the restore test uses them.
set -eu
: "${PGHOST:=db}" "${PGUSER:?}" "${PGPASSWORD:?}" "${PGDATABASE:?}"
RETENTION="${BACKUP_RETENTION_DAYS:-14}"
DIR="${BACKUP_OUT:-/backups}"
STORAGE_SRC="${STORAGE_IN:-/storage}"
STAMP=$(date +%Y%m%d-%H%M%S)
FILE="$DIR/${PGDATABASE}-${STAMP}.dump"

pg_dump --format=custom --no-owner --file="$FILE.partial" "$PGDATABASE"
mv "$FILE.partial" "$FILE"
sha256sum "$FILE" | sed "s#$DIR/##" > "$FILE.sha256"
echo "backup written: $(basename "$FILE") ($(du -h "$FILE" | cut -f1))"

# Uploaded files (mounted read-only at /storage). Taken after the dump, so every
# file the dump refers to is in the archive.
if [ -d "$STORAGE_SRC" ]; then
  FILES="$DIR/${PGDATABASE}-${STAMP}.files.tar.gz"
  tar -czf "$FILES.partial" -C "$STORAGE_SRC" .
  mv "$FILES.partial" "$FILES"
  sha256sum "$FILES" | sed "s#$DIR/##" > "$FILES.sha256"
  echo "files written: $(basename "$FILES") ($(du -h "$FILES" | cut -f1))"
fi

find "$DIR" -maxdepth 1 -name "${PGDATABASE}-*" -mtime +"$RETENTION" -print -delete
