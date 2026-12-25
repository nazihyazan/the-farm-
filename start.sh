#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

if [ ! -d web/node_modules ]; then
  echo "Installing web dependencies..."
  (cd web && npm install)
fi

echo "Building the web UI..."
(cd web && npm run build)

echo "Building the Rust runtime and server..."
cargo build --offline --release -p farm
cargo build --offline --release -p farm_server

exec ./target/release/farm_server "$@"
