#!/bin/sh
# Runs inside the "backup" container. Takes a backup at start if the newest
# one is older than a day (the Mac may have been asleep), then every night at
# BACKUP_HOUR (local time in TZ).
set -eu
HOUR="${BACKUP_HOUR:-2}"

newest_age_hours() {
  newest=$(ls -1t /backups/*.dump 2>/dev/null | head -n 1 || true)
  [ -z "$newest" ] && { echo 9999; return; }
  echo $(( ( $(date +%s) - $(stat -c %Y "$newest") ) / 3600 ))
}

[ "$(newest_age_hours)" -ge 24 ] && /scripts/backup.sh

while true; do
  now=$(date +%s)
  next=$(date -d "$(date +%Y-%m-%d) ${HOUR}:00:00" +%s)
  [ "$next" -le "$now" ] && next=$((next + 86400))
  sleep $((next - now))
  /scripts/backup.sh || echo "backup failed at $(date)"
done
