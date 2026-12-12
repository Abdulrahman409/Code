#!/bin/sh
# One database backup: pg_dump in custom format, written to /backups (a folder
# on the host, outside the Docker volume), then backups older than
# BACKUP_RETENTION_DAYS are deleted.
#
# Runs inside the "backup" container. To take one now from the host:
#   docker compose exec backup /scripts/backup.sh
set -eu
: "${PGHOST:=db}" "${PGUSER:?}" "${PGPASSWORD:?}" "${PGDATABASE:?}"
RETENTION="${BACKUP_RETENTION_DAYS:-14}"
DIR=/backups
STAMP=$(date +%Y%m%d-%H%M%S)
FILE="$DIR/${PGDATABASE}-${STAMP}.dump"

pg_dump --format=custom --no-owner --file="$FILE.partial" "$PGDATABASE"
mv "$FILE.partial" "$FILE"
sha256sum "$FILE" | sed "s#$DIR/##" > "$FILE.sha256"
echo "backup written: $(basename "$FILE") ($(du -h "$FILE" | cut -f1))"

find "$DIR" -maxdepth 1 -name "${PGDATABASE}-*.dump*" -mtime +"$RETENTION" -print -delete
