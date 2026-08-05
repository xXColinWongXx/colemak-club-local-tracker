#!/bin/bash
set -u
cd "$(dirname "$0")"
PID_FILE=".colemak-server.pid"

if [ ! -f "$PID_FILE" ]; then
  echo "No saved Colemak Club server process was found."
  exit 0
fi

PID="$(cat "$PID_FILE" 2>/dev/null || true)"
if [ -n "$PID" ] && kill -0 "$PID" 2>/dev/null; then
  kill "$PID"
  echo "Colemak Club Local Tracker server stopped."
else
  echo "The saved server process is no longer running."
fi
rm -f "$PID_FILE"
