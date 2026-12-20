#!/bin/sh
# Runs inside the "backup" container. Takes a backup whenever the newest one
# is older than a day or older than today's BACKUP_HOUR (local time in TZ),
# so a Mac that was asleep at that hour catches up when it wakes.
set -eu
HOUR="${BACKUP_HOUR:-2}"

newest_time() {
  newest=$(ls -1t /backups/"${PGDATABASE}"-*.dump 2>/dev/null | head -n 1 || true)
  [ -z "$newest" ] && { echo 0; return; }
  stat -c %Y "$newest"
}

# Check every ten minutes instead of one long sleep: a sleeping Mac pauses the
# clock inside Docker, so a long sleep would drift later each night. A backup
# is due when the newest one is older than today's BACKUP_HOUR, or than a day.
while true; do
  now=$(date +%s)
  due=$(date -d "$(date +%Y-%m-%d) ${HOUR}:00:00" +%s)
  newest=$(newest_time)
  if { [ "$now" -ge "$due" ] && [ "$newest" -lt "$due" ]; } || [ $((now - newest)) -ge 86400 ]; then
    /scripts/backup.sh || echo "backup failed at $(date)"
  fi
  sleep 600
done
