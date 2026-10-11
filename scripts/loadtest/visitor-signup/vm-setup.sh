#!/usr/bin/env bash
set -euo pipefail
cd /opt/visitor
sudo apt-get update -qq
sudo apt-get install -y -qq curl xz-utils docker.io
sudo systemctl enable --now docker
sudo usermod -aG docker visitor
mkdir -p runtime private results
chmod 700 private results
curl --fail --silent --show-error --location https://nodejs.org/dist/v24.19.0/node-v24.19.0-linux-x64.tar.xz -o runtime/node.tar.xz
curl --fail --silent --show-error https://nodejs.org/dist/v24.19.0/SHASUMS256.txt -o runtime/SHASUMS256.txt
(cd runtime; awk '$2 == "node-v24.19.0-linux-x64.tar.xz" {print $1 "  node.tar.xz"}' SHASUMS256.txt | sha256sum -c -)
tar -xf runtime/node.tar.xz -C runtime
export PATH="/opt/visitor/runtime/node-v24.19.0-linux-x64/bin:$PATH"
npm ci --prefix scripts/loadtest/visitor-signup --ignore-scripts --no-audit --no-fund
if [[ "$1" == browser ]]; then
  cd scripts/loadtest/visitor-signup
  npx playwright install --with-deps chromium
else
  sudo docker pull grafana/k6:2.3.0
  sudo docker run --detach --name visitor-mailpit --restart unless-stopped \
    -p 10.87.1.4:1025:1025 -p 127.0.0.1:8025:8025 \
    -e MP_MAX_MESSAGES=2000 -e MP_SMTP_ALLOWED_RECIPIENTS='@signup\.vedora\.test$' \
    -e MP_SMTP_DISABLE_RDNS=true -e MP_DISABLE_VERSION_CHECK=true axllent/mailpit:v1.31.5
fi
