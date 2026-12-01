#!/usr/bin/env bash
# One-time setup of the GameScore Rummy game server on an Oracle Cloud
# "Always Free" Ubuntu VM. Safe to run again (it updates in place).
#
# Usage (on the VM):
#   curl -fsSL https://raw.githubusercontent.com/Naveen-77-Dev/GameScore/main/server/deploy/setup-oracle.sh -o setup.sh
#   sudo DOMAIN=yourname.duckdns.org bash setup.sh
#
# Optional settings:
#   REPO_URL         git repository to deploy   (default: GameScore on GitHub)
#   BRANCH           branch to deploy           (default: main)
#   ALLOWED_ORIGINS  websites allowed to connect (default: https://naveen-77-dev.github.io)

set -euo pipefail

DOMAIN="${DOMAIN:?Set DOMAIN, e.g. sudo DOMAIN=gamescore-rummy.duckdns.org bash setup.sh}"
REPO_URL="${REPO_URL:-https://github.com/Naveen-77-Dev/GameScore.git}"
BRANCH="${BRANCH:-main}"
ALLOWED_ORIGINS="${ALLOWED_ORIGINS:-https://naveen-77-dev.github.io}"
APP_USER="rummy"
APP_DIR="/opt/gamescore"
PORT=3001

if [[ $EUID -ne 0 ]]; then
  echo "Please run with sudo." >&2
  exit 1
fi

echo "==> Installing system packages"
apt-get update -y
apt-get install -y curl git ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https iptables-persistent

echo "==> Installing Node.js 22"
if ! command -v node >/dev/null || [[ "$(node -v)" != v22* ]]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

echo "==> Installing Caddy (automatic HTTPS)"
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y
  apt-get install -y caddy
fi

echo "==> Opening ports 80 and 443 in the VM firewall"
# Oracle's Ubuntu images block everything except SSH with iptables.
# New rules must go above Oracle's final REJECT rule.
for port in 80 443; do
  if ! iptables -C INPUT -p tcp --dport "$port" -m state --state NEW -j ACCEPT 2>/dev/null; then
    reject_line="$(iptables -L INPUT --line-numbers -n | awk '$2 == "REJECT" {print $1; exit}')"
    if [[ -n "$reject_line" ]]; then
      iptables -I INPUT "$reject_line" -p tcp --dport "$port" -m state --state NEW -j ACCEPT
    else
      iptables -A INPUT -p tcp --dport "$port" -m state --state NEW -j ACCEPT
    fi
  fi
done
netfilter-persistent save

echo "==> Creating service user and fetching the code"
id -u "$APP_USER" >/dev/null 2>&1 || useradd --system --create-home --shell /usr/sbin/nologin "$APP_USER"
if [[ -d "$APP_DIR/.git" ]]; then
  git -C "$APP_DIR" fetch --depth 1 origin "$BRANCH"
  git -C "$APP_DIR" reset --hard "origin/$BRANCH"
else
  git clone --depth 1 --branch "$BRANCH" "$REPO_URL" "$APP_DIR"
fi
chown -R "$APP_USER:$APP_USER" "$APP_DIR"
sudo -u "$APP_USER" bash -c "cd '$APP_DIR/server' && npm ci --omit=dev"

echo "==> Installing the game server as a service"
cat > /etc/systemd/system/rummy-server.service <<EOF
[Unit]
Description=GameScore Rummy online server
After=network-online.target
Wants=network-online.target

[Service]
User=$APP_USER
WorkingDirectory=$APP_DIR/server
Environment=NODE_ENV=production
Environment=PORT=$PORT
Environment=ALLOWED_ORIGINS=$ALLOWED_ORIGINS
ExecStart=/usr/bin/node index.js
Restart=always
RestartSec=3
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable rummy-server
systemctl restart rummy-server

echo "==> Configuring HTTPS for $DOMAIN"
cat > /etc/caddy/Caddyfile <<EOF
$DOMAIN {
    encode gzip
    reverse_proxy 127.0.0.1:$PORT
}
EOF
systemctl enable caddy
systemctl reload caddy || systemctl restart caddy

echo "==> Checking the server"
sleep 3
if curl -fsS "http://127.0.0.1:$PORT/health" >/dev/null; then
  echo "Game server is running locally."
else
  echo "Game server did not respond. See: sudo journalctl -u rummy-server -n 50" >&2
fi

cat <<EOF

All done!

  Game server URL:  https://$DOMAIN
  Health check:     https://$DOMAIN/health   (may take a minute while the certificate is issued)

Next: in GitHub → Settings → Secrets and variables → Actions → Variables,
add VITE_GAME_SERVER_URL = https://$DOMAIN and push to main.

Useful commands:
  sudo systemctl status rummy-server      # is it running?
  sudo journalctl -u rummy-server -f      # live logs
  sudo bash $APP_DIR/server/deploy/update.sh   # deploy the latest code
EOF
