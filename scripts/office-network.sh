#!/usr/bin/env bash
# Lets the office's laptops and phones open the platform over the office Wi-Fi
# (decided 20 December 2026: the pilot runs on the Mac, office network only).
#
#   ./scripts/office-network.sh         turn office access on (or refresh it)
#   ./scripts/office-network.sh --off   back to this Mac only (https://localhost)
#
# It adds the Mac's network name (for example yourmac.local) and its current
# address to the HTTPS certificate and to the addresses allowed to sign in,
# restarts the web front and the app, and saves the certificate that each
# laptop and phone installs once into office-certificate/. Nothing is sent
# outside the office network. See docs/LOCAL.md, "Office network".
set -euo pipefail
cd "$(dirname "$0")/.."

[ -f .env ] || { echo "No .env yet. Run ./scripts/up.sh first."; exit 1; }

# Sets KEY=VALUE in .env, adding the line when it is missing (macOS-safe sed).
set_env() {
  local key="$1" value="$2"
  if grep -q "^${key}=" .env; then
    sed -i.bak "s|^${key}=.*|${key}=${value}|" .env
    rm -f .env.bak
  else
    printf '%s=%s\n' "$key" "$value" >>.env
  fi
}

if [ "${1:-}" = "--off" ]; then
  set_env SITE_ADDRESS localhost
  set_env AUTH_TRUSTED_ORIGINS ""
  set_env BIND_ADDRESS 127.0.0.1
  docker compose up -d caddy app
  echo "Office access is off. Other devices can no longer connect; this Mac uses https://localhost"
  exit 0
fi

name=$(scutil --get LocalHostName 2>/dev/null || hostname -s)
host="$(printf '%s' "$name" | tr '[:upper:]' '[:lower:]').local"
ip=""
for interface in en0 en1; do
  ip=$(ipconfig getifaddr "$interface" 2>/dev/null || true)
  [ -n "$ip" ] && break
done

sites="localhost, ${host}"
origins="https://${host}"
if [ -n "$ip" ]; then
  sites="${sites}, ${ip}"
  origins="${origins},https://${ip}"
fi

set_env SITE_ADDRESS "\"${sites}\""
set_env AUTH_TRUSTED_ORIGINS "${origins}"
# Accept connections from the office network, not only from this Mac.
set_env BIND_ADDRESS 0.0.0.0
docker compose up -d caddy app

# The root certificate of the platform's own certificate authority. It is
# public (the private key stays inside the Caddy volume); devices install it
# so the browser trusts the platform's HTTPS address.
mkdir -p office-certificate
cert=office-certificate/portfolio-office.crt
for _ in $(seq 1 30); do
  if docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt "$cert" >/dev/null 2>&1; then
    break
  fi
  sleep 2
done
[ -s "$cert" ] || { echo "Could not read the certificate from Caddy. Check: docker compose logs caddy"; exit 1; }

echo
echo "Office access is on. On the office Wi-Fi, open:"
echo "  https://${host}"
[ -n "$ip" ] && echo "  https://${ip}   (for devices that cannot find ${host})"
echo
echo "Each laptop and phone installs this certificate once: $(pwd)/${cert}"
echo "Steps for iPhone, Android, Mac and Windows: docs/LOCAL.md, \"Office network\"."
if [ -n "$ip" ]; then
  echo "The address ${ip} can change: ask whoever runs the office router to keep it"
  echo "fixed for this Mac, or run this script again after it changes."
fi
