#!/usr/bin/env bash
# Pull the latest code, build, migrate and start. Run on the VM from the repository root.
# Caddy obtains and renews the HTTPS certificate by itself; no cron job is needed.
set -euo pipefail
cd "$(dirname "$0")/../.."

[ -f .env ] || { echo "Create .env first (see docs/DEPLOY.md, step 6)."; exit 1; }
grep -q '^SEED_ON_EMPTY=false' .env || echo "Warning: SEED_ON_EMPTY is not false; demo data will load into an empty database."

# Caddy listens on this machine only unless told otherwise; a server must accept outside connections.
grep -q '^BIND_ADDRESS=' .env || { printf '\nBIND_ADDRESS=0.0.0.0\n' >> .env; echo "Added BIND_ADDRESS=0.0.0.0 to .env."; }

git pull --ff-only
docker compose up -d --build
docker compose ps
