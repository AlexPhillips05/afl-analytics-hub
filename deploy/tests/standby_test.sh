#!/usr/bin/env bash
# Tests for deploy/standby.sh with stand-in docker, curl, sleep, free and df (no server, no network).
#   bash deploy/tests/standby_test.sh        (CI: the deploy-scripts job)
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPT="$HERE/../standby.sh"
fails=0
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

mkdir -p "$TMP/bin"
cat > "$TMP/bin/docker" <<'EOF'
#!/usr/bin/env bash
echo "docker $*" >> "$CALLS"
if [[ "$*" == *"ps -q web"* ]]; then echo "${WEB_ID:-}"; fi
if [[ -n "${FAIL_ON:-}" && "$*" == *"$FAIL_ON"* ]]; then exit 1; fi
exit 0
EOF
# DNS answers $DNS; pages answer 200 with $PAGE
cat > "$TMP/bin/curl" <<'EOF'
#!/usr/bin/env bash
echo "curl $*" >> "$CALLS"
if [[ "$*" == *dns-query* ]]; then echo "{\"Answer\":[{\"data\":\"${DNS:-216.198.79.1}\"}]}"; exit 0; fi
echo "${PAGE:-<html>fine</html>}"
EOF
for c in sleep free df; do printf '#!/bin/sh\nexit 0\n' > "$TMP/bin/$c"; done
chmod +x "$TMP/bin/"*

# run <name> [VAR=value ...] -- <arguments>: sets RC and OUT (a second run with the same name keeps its files)
run() {
  local envs=()
  ROOT="$TMP/$1"; CALLS="$TMP/calls-$1"; shift
  while [[ $# -gt 0 && "$1" != -- ]]; do envs+=("$1"); shift; done
  shift
  mkdir -p "$ROOT/deploy/sites" "$ROOT/deploy/standby"; echo site > "$ROOT/deploy/standby/www.caddy"; : > "$CALLS"
  OUT="$(env PATH="$TMP/bin:$PATH" CALLS="$CALLS" BTP_ROOT="$ROOT" DNS_TRIES=2 SITE_TRIES=2 "${envs[@]}" bash "$SCRIPT" "$@" 2>&1)"
  RC=$?
}
check() { if "${@:2}"; then echo "  ok   $1"; else echo "  FAIL $1"; echo "$OUT"; fails=$((fails + 1)); fi; }
rc_is() { [[ "$RC" == "$1" ]]; }
called() { grep -qF -- "$1" "$CALLS"; }
not_called() { ! grep -qF -- "$1" "$CALLS"; }
said() { grep -qF -- "$1" <<< "$OUT"; }
public() { [[ -f "$ROOT/deploy/sites/www.caddy" ]]; }
private() { ! public; }
HERE_IP=3.105.63.128

echo "test: starts, checks, always stops, never touches caddy"
run t1 -- test
check "exits 0" rc_is 0
check "started" called "up -d --no-build web web-cache"
check "stopped" called "rm -sf web web-cache"
check "caddy untouched" not_called "caddy"
run t2 PAGE="<p>The Brownlow count is unavailable right now</p></html>" -- test
check "a page without data fails the test" rc_is 1
check "still stopped" called "rm -sf web web-cache"
run t3 WEB_ID=abc -- test
check "refuses while it is on" rc_is 1
check "leaves it running" not_called "rm -sf"

echo "on"
run on1 -- on
check "DNS elsewhere: exits 1" rc_is 1
check "not public" private
check "caddy untouched" not_called "caddy"
run on2 DNS=$HERE_IP -- on
check "DNS here: exits 0" rc_is 0
check "public" public
check "caddy recreated" called "--force-recreate caddy"
run on3 DNS=$HERE_IP FAIL_ON="caddy validate" -- on
check "bad caddy configuration: exits 1" rc_is 1
check "not public" private
check "caddy not recreated" not_called "--force-recreate"

echo "off"
run on2 DNS=$HERE_IP -- off
check "DNS still here: refuses" rc_is 1
check "still public" public
run on2 -- off
check "DNS back: exits 0" rc_is 0
check "not public" private
check "stopped" called "rm -sf web web-cache"

echo "bad arguments"
run bad -- frobnicate
check "exits 2" rc_is 2

echo
if ((fails)); then echo "$fails check(s) failed"; exit 1; fi
echo "all standby.sh checks passed"
