#!/usr/bin/env bash
# One-time setup of the Oracle VM (Ubuntu 22.04 or 24.04, ARM64).
# Run on the VM as the default "ubuntu" user:  bash scripts/vm/setup-vm.sh
set -euo pipefail

echo "== Installing Docker Engine and the Compose plugin"
sudo apt-get update
sudo apt-get install -y ca-certificates curl gnupg git iptables-persistent
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor --yes -o /etc/apt/keyrings/docker.gpg
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
  | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker "$USER"

echo "== Opening ports 80 and 443 in the instance firewall (iptables)"
# Oracle's Ubuntu images ship with iptables rules that reject everything except
# SSH, even when the VCN security list allows the port. Insert ACCEPT rules
# before the REJECT rule and save them so they survive a reboot.
for port in 80 443; do
  if ! sudo iptables -C INPUT -p tcp -m state --state NEW --dport "$port" -j ACCEPT 2>/dev/null; then
    sudo iptables -I INPUT 6 -p tcp -m state --state NEW --dport "$port" -j ACCEPT
  fi
done
sudo netfilter-persistent save

echo "== Done. Log out and back in so the docker group applies, then run scripts/vm/deploy.sh"
