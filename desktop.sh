#!/usr/bin/env bash
# Launch The Farmer Was Rewritten as a native desktop game window.
#
#   ./desktop.sh              normal launch (embedded server on a free port)
#   PORT=8787 ./desktop.sh    force a specific port
#
# Rebuilds the web UI only when it is missing or older than its sources, then
# builds the offline Rust crates and opens the native window.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

needs_web_build() {
  [ -f web/dist/index.html ] || return 0
  # Any source or config file newer than the built entry point?
  [ -n "$(find web/src web/index.html web/package.json web/vite.config.* web/tsconfig*.json \
      -newer web/dist/index.html -print -quit 2>/dev/null)" ]
}

if needs_web_build; then
  if [ ! -d web/node_modules ]; then
    echo "Installing web dependencies..."
    (cd web && npm install)
  fi
  echo "Building the web UI..."
  (cd web && npm run build)
fi

echo "Building the desktop game (offline)..."
cargo build --offline --release -p farm -p farm_server -p farm_desktop

exec ./target/release/farm_desktop "$@"
