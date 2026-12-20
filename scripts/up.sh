#!/usr/bin/env bash
# One command to run the platform locally: ./scripts/up.sh
# First run: creates .env from .env.example with random secrets.
# Then builds and starts the stack, and prints where to sign in.
# Add --demo to also start the public demo (seed data only).
set -euo pipefail
cd "$(dirname "$0")/.."

if [ ! -f .env ]; then
  cp .env.example .env
  secret() { openssl rand -base64 32 | tr -d '/+=' | cut -c1-40; }
  db_password=$(secret)
  sed -i.bak \
    -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=${db_password}|" \
    -e "s|^BETTER_AUTH_SECRET=.*|BETTER_AUTH_SECRET=$(secret)|" \
    -e "s|^DEMO_AUTH_SECRET=.*|DEMO_AUTH_SECRET=$(secret)|" \
    -e "s|CHANGE_ME|${db_password}|" \
    .env
  rm -f .env.bak
  echo "Created .env with new random secrets."
fi

# Office access turned on before BIND_ADDRESS existed: keep it reachable.
if grep -q '^SITE_ADDRESS=.*\.local' .env && ! grep -q '^BIND_ADDRESS=' .env; then
  printf '\nBIND_ADDRESS=0.0.0.0\n' >> .env
fi

mkdir -p backups storage mapdata
# No arrays here: macOS ships bash 3.2, which treats an empty array as unset.
if [ "${1:-}" = "--demo" ]; then
  docker compose --profile demo up -d --build
else
  docker compose up -d --build
fi

echo
site=$(grep '^PUBLIC_URL=' .env | head -n 1 | cut -d= -f2- || true)
site=${site:-https://localhost}
echo "Open ${site} (accept the local certificate once, see docs/LOCAL.md)."
office=$(grep -o '[A-Za-z0-9-]*\.local' .env | head -n 1 || true)
if [ -n "$office" ]; then
  echo "On the office Wi-Fi: https://${office} (./scripts/office-network.sh --off to stop)."
fi
if grep -q '^SEED_ON_EMPTY=false' .env; then
  echo "Real data mode: demo data never loads here (SEED_ON_EMPTY=false)."
else
  echo "Demo users: <role>.a@example.test, password from SEED_PASSWORD in .env."
fi
if [ "${1:-}" = "--demo" ]; then
  # A quick tunnel can stop answering after some hours while its container
  # keeps running, so start a fresh one each time and read only its new address.
  echo "Starting a fresh demo tunnel..."
  since=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  docker compose --profile demo restart demo-tunnel >/dev/null
  echo "Waiting for the demo tunnel address..."
  for _ in $(seq 1 30); do
    url=$(docker compose --profile demo logs --since "$since" demo-tunnel 2>/dev/null | grep -Eo 'https://[a-z0-9-]+\.trycloudflare\.com' | tail -n 1 || true)
    [ -n "$url" ] && { echo "Demo (seed data only): $url"; break; }
    sleep 2
  done
fi
