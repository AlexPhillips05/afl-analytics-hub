#!/usr/bin/env bash
# Tests for deploy/deploy.sh: stand-in docker, curl and sleep, a throwaway git repo; no root, no network.
#   bash deploy/tests/deploy_test.sh        (CI: the deploy-scripts job)
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_SH="$HERE/../deploy.sh"
fails=0
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# Stand-ins. docker logs its arguments and fails when they contain $FAIL_ON; curl answers /health (HEALTH=bad: fails).
mkdir -p "$TMP/bin"
cat > "$TMP/bin/docker" <<'EOF'
#!/usr/bin/env bash
echo "docker $*" >> "$CALLS"
if [[ "$*" == *"ps -q web"* ]]; then echo "${WEB_ID:-}"; fi
if [[ "$1 $2" == "image ls" ]]; then for t in ${TAGS:-}; do echo "$t"; done; fi
if [[ -n "${FAIL_ON:-}" && "$*" == *"$FAIL_ON"* ]]; then echo "stand-in docker: failing on purpose" >&2; exit 1; fi
exit 0
EOF
cat > "$TMP/bin/curl" <<'EOF'
#!/usr/bin/env bash
echo "curl $*" >> "$CALLS"
[[ "${HEALTH:-ok}" == ok ]] || exit 22
echo '{"status":"ok","database":"ok"}'
EOF
printf '#!/bin/sh\nexit 0\n' > "$TMP/bin/sleep"
# grep is the real one, except with GREP_BROKEN set: the .env filter then stops partway with a read error (exit 2)
cat > "$TMP/bin/grep" <<EOF
#!/usr/bin/env bash
if [[ -n "\${GREP_BROKEN:-}" && "\$*" == *'^IMAGE_TAG='* ]]; then echo 'POSTGRES_PASSWORD=secret'; exit 2; fi
exec $(command -v grep) "\$@"
EOF
chmod +x "$TMP/bin/docker" "$TMP/bin/curl" "$TMP/bin/sleep" "$TMP/bin/grep"

# setup <name>: repo with commits A (live) and B (to deploy), checked out at A, untracked deploy/.env with IMAGE_TAG=A
setup() {
  ROOT="$TMP/root-$1"; CALLS="$TMP/calls-$1"; LOCKF="$TMP/lock-$1"
  : > "$CALLS"
  SCRATCH="$TMP/scratch-$1"; mkdir -p "$SCRATCH"   # deploy.sh's TMPDIR: its copies of .env must not stay there
  mkdir -p "$ROOT/deploy"
  git -C "$ROOT" init -q -b main
  git -C "$ROOT" config core.autocrlf false   # as on the server; a PC's global autocrlf only adds warnings
  printf 'deploy/.env\n' > "$ROOT/.gitignore"
  printf 'services: {}\n' > "$ROOT/deploy/compose.yml"
  # shellcheck disable=SC2016  # the $ signs belong to the generated stub, not to this script
  printf '#!/usr/bin/env bash\necho "backup.sh $*" >> "$CALLS"\nexit "${FAIL_BACKUP:-0}"\n' > "$ROOT/deploy/backup.sh"
  chmod +x "$ROOT/deploy/backup.sh"
  echo a > "$ROOT/VERSION"
  git -C "$ROOT" add -A
  git -C "$ROOT" -c user.name=t -c user.email=t@example.com commit -qm A
  A="$(git -C "$ROOT" rev-parse HEAD)"
  echo b > "$ROOT/VERSION"
  git -C "$ROOT" -c user.name=t -c user.email=t@example.com commit -qam B
  B="$(git -C "$ROOT" rev-parse HEAD)"
  git -C "$ROOT" reset -q --hard "$A"
  printf 'POSTGRES_PASSWORD=secret\nIMAGE_TAG=%s\nHC_UPDATE_ROUND_URL=https://hc-ping.com/x\n' "$A" > "$ROOT/deploy/.env"
  chmod 600 "$ROOT/deploy/.env"
}

# run [VAR=value ...] -- <deploy.sh arguments>: sets RC and OUT
run() {
  local envs=()
  while [[ $# -gt 0 && "$1" != -- ]]; do envs+=("$1"); shift; done
  shift
  OUT="$(env PATH="$TMP/bin:$PATH" CALLS="$CALLS" BTP_ROOT="$ROOT" BTP_LOCK="$LOCKF" TMPDIR="$SCRATCH" HEALTH_TRIES=3 HEALTH_DELAY=0 \
    "${envs[@]}" bash "$DEPLOY_SH" "$@" 2>&1)"
  RC=$?
}

check() { if "${@:2}"; then echo "  ok   $1"; else echo "  FAIL $1"; fails=$((fails + 1)); fi; }
rc_is() { [[ "$RC" == "$1" ]]; }
head_is() { [[ "$(git -C "$ROOT" rev-parse HEAD)" == "$1" ]]; }
tag_is() { [[ "$(sed -n 's/^IMAGE_TAG=//p' "$ROOT/deploy/.env")" == "$1" ]]; }
no_tag_line() { ! grep -q '^IMAGE_TAG=' "$ROOT/deploy/.env"; }
env_has() { grep -qxF -- "$1" "$ROOT/deploy/.env"; }
called() { grep -qF -- "$1" "$CALLS"; }
not_called() { ! grep -qF -- "$1" "$CALLS"; }
times_called() { [[ "$(grep -cF -- "$1" "$CALLS")" == "$2" ]]; }
nothing_called() { [[ ! -s "$CALLS" ]]; }
env_unchanged() { cmp -s "$ROOT/deploy/.env" "$SCRATCH.env"; }
no_temp_left() { [[ -z "$(ls -A "$SCRATCH")" ]]; }
said() { grep -qF -- "$1" <<< "$OUT"; }
not_said() { ! said "$1"; }
in_order() {   # each pattern first appears in $CALLS after the previous one
  local last=0 n p
  for p in "$@"; do
    n="$(grep -nF -- "$p" "$CALLS" | head -n 1 | cut -d: -f1)"
    [[ -n "$n" && "$n" -gt "$last" ]] || return 1
    last="$n"
  done
}

echo "clean deploy"
setup clean; run -- "$B"
check "exits 0" rc_is 0
check "code at B" head_is "$B"
check "IMAGE_TAG is B" tag_is "$B"
check "other .env lines kept" env_has 'POSTGRES_PASSWORD=secret'
check "Healthchecks line kept" env_has 'HC_UPDATE_ROUND_URL=https://hc-ping.com/x'
check ".env still mode 600" [ "$(stat -c %a "$ROOT/deploy/.env")" = 600 ]
check "no copy of .env left behind" no_temp_left
check "pull, backup, migrate, API restart, health, in that order" \
  in_order "pull --quiet api pipeline" "backup.sh --pre-migrate" "run --rm migrate" "up -d --no-build api" "curl"

echo "first deploy (no IMAGE_TAG line yet)"
setup first; sed -i '/^IMAGE_TAG=/d' "$ROOT/deploy/.env"; run -- "$B"
check "exits 0" rc_is 0
check "IMAGE_TAG line added" tag_is "$B"

echo ".env without POSTGRES_PASSWORD: the rewrite is refused"
setup nopass; sed -i '/^POSTGRES_PASSWORD=/d' "$ROOT/deploy/.env"; cp "$ROOT/deploy/.env" "$SCRATCH.env"; run -- "$B"
check "exits 1" rc_is 1
check "says why" said "refusing to rewrite .env"
check ".env unchanged" env_unchanged
check "code back at A" head_is "$A"
check "no migration" not_called "run --rm migrate"
check "API never restarted" not_called "up -d"
check "no copy of .env left behind" no_temp_left

echo "reading .env fails partway through the rewrite"
setup greperr; cp "$ROOT/deploy/.env" "$SCRATCH.env"; run GREP_BROKEN=1 -- "$B"
check "exits 1" rc_is 1
check ".env unchanged" env_unchanged
check "code back at A" head_is "$A"
check "no migration" not_called "run --rm migrate"
check "no copy of .env left behind" no_temp_left

echo "standby website image missing: the deploy goes on"
setup noweb; run FAIL_ON="pull --quiet web" -- "$B"
check "exits 0" rc_is 0
check "IMAGE_TAG is B" tag_is "$B"
check "says so" said "Standby website image not pulled"
check "website not started" not_called "up -d --no-build web"

echo "standby website on: moved to the new commit after the API"
setup webon; run WEB_ID=abc123 -- "$B"
check "exits 0" rc_is 0
check "website restarted after the API" in_order "up -d --no-build api" "up -d --no-build web"

# release_setup: commit B expects one model and has one release step
release_setup() {
  setup "$1"
  git -C "$ROOT" reset -q --hard "$B"
  mkdir -p "$ROOT/deploy/releases" "$ROOT/models"
  cp "$HERE/../release_lib.sh" "$ROOT/deploy/"
  echo model > "$ROOT/models/a.joblib"
  echo "$(sha256sum < "$ROOT/models/a.joblib" | cut -d' ' -f1)  a.joblib" > "$ROOT/deploy/models.sha256"
  echo "server update-injuries" > "$ROOT/deploy/releases/2027-01-01-a.steps"
  printf 'models/\n*.done\n' >> "$ROOT/.gitignore"
  git -C "$ROOT" add -A
  git -C "$ROOT" -c user.name=t -c user.email=t@example.com commit -qm "B with a release"
  B="$(git -C "$ROOT" rev-parse HEAD)"
  git -C "$ROOT" reset -q --hard "$A"
}
echo "live's models and release steps are checked after the deploy"
release_setup reldone; printf '2027-01-01-a\tserver update-injuries\n' > "$ROOT/release-steps.done"; run -- "$B"
check "up to date: exits 0" rc_is 0
check "up to date: no warning" not_said "WARNING"
release_setup relneeded; echo old > "$ROOT/models/a.joblib"; run -- "$B"
check "behind: still exits 0" rc_is 0
check "behind: still deployed" head_is "$B"
check "behind: names the model" said "WARNING: live's models don't match this code (a.joblib)"
check "behind: counts the steps" said "WARNING: 1 release step(s) not run"
release_setup relbroken; git -C "$ROOT" reset -q --hard "$B"; echo "nonsense" > "$ROOT/deploy/releases/2027-01-01-a.steps"
git -C "$ROOT" -c user.name=t -c user.email=t@example.com commit -qam "bad step"; B="$(git -C "$ROOT" rev-parse HEAD)"
git -C "$ROOT" reset -q --hard "$A"; run -- "$B"
check "the check itself fails: still exits 0" rc_is 0
check "the check itself fails: says so" said "WARNING: could not check"

echo "migration fails"
setup migrate; run FAIL_ON="run --rm migrate" -- "$B"
check "exits 1" rc_is 1
check "code back at A" head_is "$A"
check "IMAGE_TAG back to A" tag_is "$A"
check "API never restarted" not_called "up -d"
check "says what it restored" said "FAILED"

echo "migration fails on the first deploy"
setup firstfail; sed -i '/^IMAGE_TAG=/d' "$ROOT/deploy/.env"; run FAIL_ON="run --rm migrate" -- "$B"
check "exits 1" rc_is 1
check "code back at A" head_is "$A"
check "no IMAGE_TAG line, as before" no_tag_line

echo "pre-migrate backup fails"
setup backup; run FAIL_BACKUP=1 -- "$B"
check "exits 1" rc_is 1
check "code back at A" head_is "$A"
check "no migration" not_called "run --rm migrate"

echo "image pull fails"
setup pull; run FAIL_ON="pull" -- "$B"
check "exits 1" rc_is 1
check "code back at A" head_is "$A"
check "IMAGE_TAG back to A" tag_is "$A"
check "no migration" not_called "run --rm migrate"

echo "API fails its health check"
setup health; run HEALTH=bad -- "$B"
check "exits 1" rc_is 1
check "code back at A" head_is "$A"
check "IMAGE_TAG back to A" tag_is "$A"
check "API restarted twice (new, then old)" times_called "up -d --no-build api" 2
check "health tried HEALTH_TRIES times" times_called "curl" 3

echo "rollback"
setup rollback; run -- "$B" --rollback
check "exits 0" rc_is 0
check "code at B" head_is "$B"
check "IMAGE_TAG is B" tag_is "$B"
check "no backup" not_called "backup.sh"
check "no migration" not_called "run --rm migrate"
check "API restarted" called "up -d --no-build api"

echo "image tidy-up after a rollback past the newest 3"
setup tidy; run TAGS="new1 new2 new3 $B old1" -- "$B" --rollback
check "exits 0" rc_is 0
check "older tag removed" called "image rm ghcr.io/alexphillips05/btp-pipeline:old1"
check "deployed pipeline image kept" not_called "image rm ghcr.io/alexphillips05/btp-pipeline:$B"
check "newest tags kept" not_called "image rm ghcr.io/alexphillips05/btp-pipeline:new"

echo "a running pipeline job holds the lock"
setup lockwait
flock "$LOCKF" sleep 2 & holder=$!
sleep 0.3
run -- "$B"; wait "$holder"
check "exits 0" rc_is 0
check "said it was waiting" said "Waiting for the running pipeline job"
check "code at B" head_is "$B"

echo "lock not free in time"
setup locktimeout
flock "$LOCKF" sleep 3 & holder=$!
sleep 0.3
run DEPLOY_LOCK_WAIT=1 -- "$B"; wait "$holder"
check "exits 1" rc_is 1
check "code still at A" head_is "$A"
check "IMAGE_TAG still A" tag_is "$A"
check "nothing run" nothing_called

echo "bad arguments"
setup args
run -- abc
check "short sha: exits 2" rc_is 2
run -- "$B" --force
check "unknown option: exits 2" rc_is 2
run -- "$(printf '%040d' 0)"
check "unknown commit: exits 1" rc_is 1
check "code still at A" head_is "$A"
check "nothing run" nothing_called

echo
if ((fails)); then echo "$fails check(s) failed"; exit 1; fi
echo "all deploy.sh checks passed"
