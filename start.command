#!/bin/zsh
set -euo pipefail

SCRIPT_DIR="${0:A:h}"
PORT="${1:-4173}"

cd "$SCRIPT_DIR"

python3 -m http.server "$PORT" --bind 127.0.0.1 >/tmp/local-teleprompter.log 2>&1 &
SERVER_PID=$!

cleanup() {
  kill "$SERVER_PID" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

for _ in {1..40}; do
  if curl --silent --fail "http://127.0.0.1:$PORT/" >/dev/null; then
    open "http://127.0.0.1:$PORT/"
    echo "Суфлёр открыт: http://127.0.0.1:$PORT/"
    echo "Чтобы остановить локальный сервер, нажмите Ctrl+C."
    wait "$SERVER_PID"
    exit 0
  fi
  sleep 0.1
done

echo "Не удалось запустить суфлёр. Подробности: /tmp/local-teleprompter.log"
exit 1
