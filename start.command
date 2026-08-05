#!/bin/bash
set -u

cd "$(dirname "$0")"
PORT=8765
HOST=127.0.0.1
URL="http://${HOST}:${PORT}"
PID_FILE=".colemak-server.pid"
LOG_FILE=".colemak-server.log"

open_url() {
  if command -v open >/dev/null 2>&1; then
    open "$URL"
  else
    printf 'Open %s in your browser.\n' "$URL"
  fi
}

if [ -f "$PID_FILE" ]; then
  OLD_PID="$(cat "$PID_FILE" 2>/dev/null || true)"
  if [ -n "$OLD_PID" ] && kill -0 "$OLD_PID" 2>/dev/null; then
    echo "Colemak Club Local Tracker is already running."
    open_url
    exit 0
  fi
  rm -f "$PID_FILE"
fi

if ! command -v python3 >/dev/null 2>&1; then
  echo "Python 3 was not found. Install Python 3, then run this file again."
  echo "You can also serve this folder with any local static-file server."
  read -r -p "Press Return to close..."
  exit 1
fi

nohup python3 -m http.server "$PORT" --bind "$HOST" >"$LOG_FILE" 2>&1 &
SERVER_PID=$!
echo "$SERVER_PID" > "$PID_FILE"

sleep 1
if ! kill -0 "$SERVER_PID" 2>/dev/null; then
  echo "The local server did not start. See $LOG_FILE for details."
  rm -f "$PID_FILE"
  read -r -p "Press Return to close..."
  exit 1
fi

echo "Colemak Club Local Tracker is running at $URL"
echo "Your typing data stays in your browser on this Mac."
open_url
