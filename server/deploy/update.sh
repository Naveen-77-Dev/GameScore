#!/usr/bin/env bash
# Pull the latest code and restart the game server.
#   sudo bash /opt/gamescore/server/deploy/update.sh
# Note: restarting ends games in progress, so update when nobody is playing.

set -euo pipefail

APP_DIR="/opt/gamescore"
BRANCH="${BRANCH:-main}"

git -C "$APP_DIR" fetch --depth 1 origin "$BRANCH"
git -C "$APP_DIR" reset --hard "origin/$BRANCH"
chown -R rummy:rummy "$APP_DIR"
sudo -u rummy bash -c "cd '$APP_DIR/server' && npm ci --omit=dev"
systemctl restart rummy-server
sleep 2
systemctl --no-pager --lines=5 status rummy-server
