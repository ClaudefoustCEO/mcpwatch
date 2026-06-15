#!/usr/bin/env bash
# Demo: baseline a server, then catch a breaking contract change after a "redeploy".
set -e
cd "$(dirname "$0")/.."
PORT=8765
DATA=$(mktemp -d)

echo "=== 1. Server ships v1, mcpwatch takes a baseline ==="
node test/mockServer.js $PORT v1 2>/dev/null & PID=$!; sleep 0.4
node bin/mcpwatch.js "http://127.0.0.1:$PORT/" --data "$DATA" || true
kill $PID 2>/dev/null || true; sleep 0.2

echo
echo "=== 2. Server redeploys as v2 (drops a tool + adds a required param) ==="
node test/mockServer.js $PORT v2 2>/dev/null & PID=$!; sleep 0.4
set +e
node bin/mcpwatch.js "http://127.0.0.1:$PORT/" --data "$DATA"; CODE=$?
set -e
kill $PID 2>/dev/null || true
echo
echo "exit code: $CODE  (2 = breaking change detected → fail your CI / fire an alert)"
rm -rf "$DATA"
