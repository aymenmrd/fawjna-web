#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
node --test tests/*.test.cjs
work="$(mktemp -d)"
app_pid="" static_pid=""
finish() {
  if [ -n "$app_pid" ]; then kill "$app_pid" 2>/dev/null || true; fi
  if [ -n "$static_pid" ]; then kill "$static_pid" 2>/dev/null || true; fi
  if [ -n "$app_pid" ]; then wait "$app_pid" 2>/dev/null || true; fi
  if [ -n "$static_pid" ]; then wait "$static_pid" 2>/dev/null || true; fi
  rm -rf "$work"
}
trap finish EXIT
ports="$(python3 - <<'PY'
import socket
a,b=(socket.socket(),socket.socket())
for s in (a,b): s.bind(("127.0.0.1",0))
print(a.getsockname()[1],b.getsockname()[1])
PY
)"
read -r app_port static_port <<< "$ports"
# Strip production configuration; run the browser suite with an isolated database and fake proofs.
export FAWJNA_ORIGIN="http://127.0.0.1:$app_port" QA_ORIGIN="http://127.0.0.1:$app_port"
export QA_STATIC_ORIGIN="http://127.0.0.1:$static_port"
export FAWJNA_DB="$work/qa.sqlite" PORT="$app_port" FAWJNA_BIND=127.0.0.1 FAWJNA_ENABLE_BILLING_REVIEW=1
unset FAWJNA_OWNER_CODE FAWJNA_PAYMENT_RIP FAWJNA_META_PIXEL_ID FAWJNA_SUPPORT_PHONE FAWJNA_SENDMAIL FAWJNA_MAIL_FROM
node server/app.cjs > "$work/app.log" 2>&1 & app_pid=$!
python3 -m http.server "$static_port" --bind 127.0.0.1 > "$work/static.log" 2>&1 & static_pid=$!
for attempt in {1..50}; do
 if curl -fsS "$QA_ORIGIN" >/dev/null 2>&1 && curl -fsS "$QA_STATIC_ORIGIN" >/dev/null 2>&1; then break; fi
 if ! kill -0 "$app_pid" "$static_pid" 2>/dev/null || [ "$attempt" -eq 50 ]; then
   cat "$work/app.log" "$work/static.log"; exit 1
 fi
 sleep 0.1
done
for test in tests/browser-*.py; do
  printf '\n%s\n' "$test"
  python3 "$test"
done
