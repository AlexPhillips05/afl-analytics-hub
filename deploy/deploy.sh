#!/usr/bin/env bash
# Deploy one commit on the live server. Run as root by the Deploy workflow through AWS SSM (.github/scripts/
# ssm-deploy.sh), from a copy of this file taken from the commit being deployed:
#   deploy.sh <40-character commit sha>              code, images, migration, API (the workflow then starts Vercel)
#   deploy.sh <40-character commit sha> --rollback   code, images and API only (migrations are additive)
# Holds the pipeline lock (waits up to 2 h for a running job) from the code switch to the end of the health check, so
# no timer job starts on half-switched code. Any failure puts the previous commit and IMAGE_TAG back (and restarts
# the previous API if it had already been restarted) and exits 1. Prints nothing secret: Actions logs are public.
# Test hooks (deploy/tests/deploy_test.sh): BTP_ROOT, BTP_LOCK, BTP_DEPLOY_USER, DEPLOY_LOCK_WAIT, BTP_HEALTH_URL,
# HEALTH_TRIES, HEALTH_DELAY.
set -Eeuo pipefail

ROOT="${BTP_ROOT:-/srv/behindtheposts}"
DEPLOY="$ROOT/deploy"
ENV_FILE="$DEPLOY/.env"
LOCK="${BTP_LOCK:-$ROOT/pipeline.lock}"
LOCK_WAIT="${DEPLOY_LOCK_WAIT:-7200}"
DEPLOY_USER="${BTP_DEPLOY_USER:-deploy}"
HEALTH_URL="${BTP_HEALTH_URL:-https://api.behindtheposts.au/health}"
HEALTH_TRIES="${HEALTH_TRIES:-20}"
HEALTH_DELAY="${HEALTH_DELAY:-3}"
REGISTRY=ghcr.io/alexphillips05
KEEP_IMAGES=3

usage() { echo "usage: deploy.sh <40-character commit sha> [--rollback]" >&2; exit 2; }
[[ $# -ge 1 && $# -le 2 ]] || usage
sha="$1"
mode="${2:-}"
[[ "$sha" =~ ^[0-9a-f]{40}$ ]] || usage
[[ -z "$mode" || "$mode" == --rollback ]] || usage

log() { echo "[$(date '+%H:%M:%S')] $*"; }
# git as the checkout's owner: as root it would trip git's safe.directory check and leave root-owned files behind
git_() {
  if [[ "$(id -u)" == 0 ]]; then runuser -u "$DEPLOY_USER" -- git -C "$ROOT" "$@"; else git -C "$ROOT" "$@"; fi
}
dc() { docker compose -f "$DEPLOY/compose.yml" "$@"; }
current_tag() { sed -n 's/^IMAGE_TAG=//p' "$ENV_FILE" | tr -d '\r' | tail -n 1; }
# set_tag <tag>: the IMAGE_TAG line of .env (removed when the tag is empty). Rewritten in place (cat >), so the file
# keeps its mode and owner. .env is the only copy of the server's secrets: it is left alone unless the filtered copy
# is sound, and that copy (it holds the secrets) is removed however the rewrite ends.
set_tag() {
  local tmp rc=0
  tmp="$(mktemp)"
  rewrite_env "$1" "$tmp" || rc=$?
  rm -f "$tmp"
  return "$rc"
}
# rewrite_env <tag> <temp file>: called only by set_tag, in a `||` list where set -e is off, so each step returns
rewrite_env() {
  # grep exits 1 when it selects no line; 2 or more is a read or write error (a short copy)
  grep -v '^IMAGE_TAG=' "$ENV_FILE" > "$2" || [[ $? -eq 1 ]] || return 1
  if ! grep -q '^POSTGRES_PASSWORD=' "$2"; then
    echo "refusing to rewrite .env: the filtered copy lost POSTGRES_PASSWORD" >&2
    return 1
  fi
  if [[ -n "$1" ]]; then printf 'IMAGE_TAG=%s\n' "$1" >> "$2" || return 1; fi
  cat "$2" > "$ENV_FILE"
}

[[ -f "$ENV_FILE" ]] || { echo "missing $ENV_FILE" >&2; exit 1; }
git_ cat-file -e "$sha^{commit}" 2> /dev/null || { echo "commit $sha is not in $ROOT (fetch first)" >&2; exit 1; }
prev_sha="$(git_ rev-parse HEAD)"
prev_tag="$(current_tag)"
api_restarted=0

restore() {
  trap - ERR
  log "FAILED: putting back commit ${prev_sha:0:12} and image tag ${prev_tag:-<none: local images>}"
  git_ reset -q --hard "$prev_sha" || true
  set_tag "$prev_tag" || true
  if [[ "$api_restarted" == 1 ]]; then dc up -d --no-build api || true; fi
  exit 1
}

log "Deploying ${sha:0:12} (live: ${prev_sha:0:12}, images ${prev_tag:-local})${mode:+ $mode}"
exec 9>> "$LOCK"
if ! flock -n 9; then
  log "Waiting for the running pipeline job to finish (lock $LOCK)..."
  flock -w "$LOCK_WAIT" 9 || { echo "Gave up waiting for the pipeline lock after ${LOCK_WAIT}s: nothing changed" >&2; exit 1; }
fi
trap restore ERR

if [[ -n "$(git_ status --porcelain --untracked-files=no)" ]]; then
  log "Changes to tracked files on the server (the reset discards them):"
  git_ status --short --untracked-files=no
fi
git_ reset -q --hard "$sha"
log "Code at ${sha:0:12}"
IMAGE_TAG="$sha" dc --profile tools pull --quiet api pipeline
set_tag "$sha"
log "Images pulled; IMAGE_TAG=$sha"
# The standby website (standby.sh) must never hold up a deploy: a commit from before it has no such image or service.
dc pull --quiet web web-cache || log "Standby website image not pulled (the deploy itself is fine)"

if [[ "$mode" != --rollback ]]; then
  log "Pre-migrate backup, then migrations"
  "$DEPLOY/backup.sh" --pre-migrate
  dc --profile tools run --rm migrate
fi

log "Restarting the API"
api_restarted=1
dc up -d --no-build api
healthy=0
for ((i = 1; i <= HEALTH_TRIES; i++)); do
  # no pipe into grep -q: with pipefail, grep closing early could fail a healthy answer
  if body="$(curl -fsS -m 5 "$HEALTH_URL" 2> /dev/null)" && [[ "$body" == *'"database":"ok"'* ]]; then healthy=1; break; fi
  sleep "$HEALTH_DELAY"
done
if [[ "$healthy" != 1 ]]; then
  log "The API did not pass its health check ($HEALTH_URL)"
  restore
fi
trap - ERR
log "API healthy"
# Only if the standby is serving the site (Vercel down): move it to this commit too
if [[ -n "$(dc ps -q web 2> /dev/null || true)" ]]; then
  if dc up -d --no-build web; then log "Standby website restarted"; else log "Standby website NOT restarted: see standby.sh"; fi
fi

# A deploy moves code only. Say so when live still needs model files or release steps (./prod.sh release, from the PC).
# ssm-deploy.sh turns the WARNING lines into warnings on the GitHub run. Never fails a deploy.
release_warnings() {
  [[ -f "$DEPLOY/release_lib.sh" ]] || return 0   # a commit from before the release command
  local status models steps
  # shellcheck source=deploy/release_lib.sh
  source "$DEPLOY/release_lib.sh" || return 1
  status="$(release_status "$ROOT")" || return 1
  models="$(sed -n 's/^model\t//p' <<< "$status" | paste -sd ' ')"
  steps="$(grep -c '^step' <<< "$status" || true)"
  if [[ -n "$models" ]]; then echo "WARNING: live's models don't match this code ($models): run ./prod.sh release"; fi
  if [[ "$steps" != 0 ]]; then echo "WARNING: $steps release step(s) not run on live yet: run ./prod.sh release"; fi
}
release_warnings || echo "WARNING: could not check live's models and release steps (the deploy itself is fine)"

# Keep the newest KEEP_IMAGES tags of each image (images in use can't be removed: skipped), then dangling layers.
# The deployed tag is always kept: after a long rollback it isn't among the newest, and no container holds the
# pipeline image between jobs.
tidy() {
  local repo tag
  for repo in "$REGISTRY/btp-api" "$REGISTRY/btp-pipeline" "$REGISTRY/btp-web"; do
    docker image ls "$repo" --format '{{.Tag}}' | tail -n +$((KEEP_IMAGES + 1)) | while read -r tag; do
      [[ "$tag" == "$sha" ]] || docker image rm "$repo:$tag" > /dev/null 2>&1 || true
    done
  done
  docker image prune -f > /dev/null
}
tidy || log "Image tidy-up failed (the deploy itself is fine)"
log "Deployed ${sha:0:12}"
