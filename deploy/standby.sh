#!/usr/bin/env bash
# The website on this server, for when Vercel is down. Off by default: each deploy only pulls its image. Run on the server
# as deploy, from anywhere:
#   standby.sh test      start it privately, check its pages and memory, stop it. The live site and API aren't touched
#   standby.sh on        start it, wait until DNS points here, then serve www.behindtheposts.au
#   standby.sh off       stop it (refuses while DNS still points here; --force to insist)
#   standby.sh status
# Steps for an outage: README.md "Website standby". Test hooks (deploy/tests/standby_test.sh): BTP_ROOT, DNS_TRIES,
# DNS_DELAY, SITE_TRIES, SITE_DELAY.
set -Eeuo pipefail

DEPLOY="${BTP_ROOT:-/srv/behindtheposts}/deploy"
HOST=www.behindtheposts.au
APEX=behindtheposts.au
IP="${STANDBY_IP:-3.105.63.128}"
LOCAL=http://127.0.0.1:8080
PAGES=(/ /ladder /ratings /brownlow /fantasy "/fantasy?view=round" /fantasy/data /fantasy/trends /fantasy/list /about)
SITE="$DEPLOY/sites/www.caddy"

log() { echo "[$(date '+%H:%M:%S')] $*"; }
dc() { docker compose -f "$DEPLOY/compose.yml" "$@"; }
running() { [[ -n "$(dc --profile standby ps -q web 2> /dev/null)" ]]; }

# wait_for <url> [curl options]: until it answers 200
wait_for() {
  local url="$1" i; shift
  for ((i = 1; i <= ${SITE_TRIES:-40}; i++)); do
    if curl -fsS -m 10 -o /dev/null "$@" "$url" 2> /dev/null; then return 0; fi
    sleep "${SITE_DELAY:-3}"
  done
  return 1
}

start() {
  log "Starting the website (private: $LOCAL)"
  dc --profile standby up -d --no-build web web-cache
  wait_for "$LOCAL/about" || { log "It did not start: docker compose logs web web-cache"; return 1; }
}
stop() { dc --profile standby rm -sf web web-cache; }

# check_pages: each page answers 200 with data (a page that can't reach the API still answers 200, with a notice)
check_pages() {
  local p body bad=0
  for p in "${PAGES[@]}"; do
    if body="$(curl -fsS --compressed -m 30 "$LOCAL$p" 2> /dev/null)" && [[ "$body" == *"</html>"* ]] \
      && [[ "$body" != *"unavailable right now"* ]]; then
      echo "  ok   $p"
    else
      echo "  FAIL $p"; bad=1
    fi
  done
  return "$bad"
}

# points_here <host>: public DNS (asked directly, so no stale local answer) gives this server's address
points_here() {
  local answer
  answer="$(curl -fsS -m 10 -H 'accept: application/dns-json' "https://cloudflare-dns.com/dns-query?name=$1&type=A" 2> /dev/null)" || return 1
  [[ "$answer" == *"\"data\":\"$IP\""* ]]
}

reload_caddy() {   # recreated, not reloaded: a deploy may have replaced the mounted Caddyfile since it started
  dc run --rm --no-deps -T caddy caddy validate --config /etc/caddy/Caddyfile > /dev/null 2>&1 \
    || { log "Caddy rejects the configuration: nothing changed"; return 1; }
  dc up -d --no-build --no-deps --force-recreate caddy
}

case "${1:-}" in
  test)
    if running; then echo "The standby is already running: standby.sh status" >&2; exit 1; fi
    trap stop EXIT
    start
    rc=0
    check_pages || rc=1
    echo; docker stats --no-stream --format 'table {{.Name}}\t{{.MemUsage}}\t{{.CPUPerc}}'
    echo; free -m; echo; df -h /
    if [[ "$rc" == 0 ]]; then log "Test passed; stopping it again"; else log "Test FAILED; stopping it again"; fi
    exit "$rc"
    ;;
  on)
    start
    check_pages || { log "Some pages failed: fix that first (it is still running privately; standby.sh off stops it)"; exit 1; }
    for h in "$HOST" "$APEX"; do
      log "Waiting for DNS: $h must be an A record for $IP (Porkbun)"
      for ((i = 1; i <= ${DNS_TRIES:-120}; i++)); do
        if points_here "$h"; then break; fi
        if ((i == ${DNS_TRIES:-120})); then log "$h still doesn't point here. Change it, then run this again"; exit 1; fi
        sleep "${DNS_DELAY:-15}"
      done
    done
    # only now: a certificate asked for before DNS points here fails, and repeated failures are rate-limited
    cp "$DEPLOY/standby/www.caddy" "$SITE"
    reload_caddy || { rm -f "$SITE"; exit 1; }
    log "Getting the certificate"
    wait_for "https://$HOST/about" --resolve "$HOST:443:127.0.0.1" \
      || { log "No answer over HTTPS yet: docker compose logs --tail 50 caddy"; exit 1; }
    log "On: https://$HOST is served from here"
    ;;
  off)
    if [[ "${2:-}" != --force ]] && [[ -f "$SITE" ]] && { points_here "$HOST" || points_here "$APEX"; }; then
      echo "DNS still points here: point it back to Vercel and wait an hour first (or: standby.sh off --force)" >&2; exit 1
    fi
    if [[ -f "$SITE" ]]; then rm -f "$SITE"; reload_caddy; fi
    stop
    log "Off"
    ;;
  status)
    if running; then echo "website container: running"; else echo "website container: off"; fi
    if [[ -f "$SITE" ]]; then echo "public ($HOST): on"; else echo "public ($HOST): off"; fi
    if points_here "$HOST"; then echo "DNS: this server"; else echo "DNS: elsewhere (Vercel)"; fi
    ;;
  *) echo "usage: standby.sh test | on | off [--force] | status" >&2; exit 2 ;;
esac
