#!/usr/bin/env bash
# Prepare a fresh Ubuntu 24.04 VPS to run Modo Torneo with Docker Compose.
# Idempotent: safe to run again. Contains no secrets.
#
# Usage (as a sudo-capable user, e.g. "ubuntu" on EC2):
#   sudo bash deploy/bootstrap-ubuntu.sh
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/modo-torneo}"
APP_USER="${SUDO_USER:-${USER:-ubuntu}}"

if [[ "${EUID}" -ne 0 ]]; then
  echo "Run this script with sudo." >&2
  exit 1
fi

if ! grep -q '^ID=ubuntu' /etc/os-release; then
  echo "This script targets Ubuntu (tested target: 24.04)." >&2
  exit 1
fi

export DEBIAN_FRONTEND=noninteractive

echo "==> Installing prerequisites"
apt-get update -y
apt-get install -y ca-certificates curl git gnupg

echo "==> Configuring Docker's official apt repository"
install -m 0755 -d /etc/apt/keyrings
if [[ ! -s /etc/apt/keyrings/docker.asc ]]; then
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
fi

# shellcheck disable=SC1091
. /etc/os-release
ARCH="$(dpkg --print-architecture)"
echo "deb [arch=${ARCH} signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${VERSION_CODENAME} stable" \
  >/etc/apt/sources.list.d/docker.list

echo "==> Installing Docker Engine and the Compose plugin"
apt-get update -y
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

echo "==> Enabling Docker on boot"
systemctl enable --now docker.service containerd.service

echo "==> Allowing ${APP_USER} to run docker without sudo (takes effect on next login)"
if id "${APP_USER}" >/dev/null 2>&1 && [[ "${APP_USER}" != "root" ]]; then
  usermod -aG docker "${APP_USER}"
fi

echo "==> Creating ${APP_DIR}"
install -d -m 0755 -o "${APP_USER}" -g "${APP_USER}" "${APP_DIR}"

docker --version
docker compose version

cat <<EOF

Done. Next steps (see docs/DESPLIEGUE.md):
  1. Log out and back in so the docker group applies.
  2. git clone <repository-url> ${APP_DIR}
  3. cp .env.prod.example .env  and edit the values.
EOF
