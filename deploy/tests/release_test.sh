#!/usr/bin/env bash
# Tests for ./prod.sh release, record-models and release_lib.sh: a throwaway repo and "server" folder, stand-in ssh,
# rsync, gh, sudo and python; no network, no database.
#   bash deploy/tests/release_test.sh        (CI: the deploy-scripts job)
set -uo pipefail
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
fails=0
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$TMP/bin"
# ssh: the tunnel's open and close do nothing; any other call runs its last argument here, as the server would
cat > "$TMP/bin/ssh" <<'EOS'
#!/usr/bin/env bash
case " $* " in *" -f "* | *" -O exit "*) exit 0 ;; esac
# ending the connection ends the remote command, as sshd does (the held lock relies on it)
setsid bash -c "${!#}" <&0 &
child=$!
trap 'kill -- "-$child" 2> /dev/null; exit 143' TERM
wait "$child"
EOS
cat > "$TMP/bin/rsync" <<'EOS'
#!/usr/bin/env bash
echo "upload" >> "$CALLS"
[[ -z "${FAIL_UPLOAD:-}" ]] || exit 1
target="${!#}"
cp data_pipeline/data/*.joblib "${target#*:}"
EOS
cat > "$TMP/bin/gh" <<'EOS'
#!/usr/bin/env bash
case "$*" in
  "run list"*) echo "${RUN_ID-7}" ;;
  "run watch"*) exit "${DEPLOY_RC:-0}" ;;
esac
EOS
cat > "$TMP/bin/python" <<'EOS'
#!/usr/bin/env bash
echo "python $* db=${DATABASE_URL:-none} expected=${EXPECTED_DATABASE:-none}" >> "$CALLS"
if [[ "$*" == *rewrite* ]]; then echo changed > data_pipeline/data/a.joblib; fi
[[ -z "${FAIL_ON:-}" || "$*" != *"$FAIL_ON"* ]]
EOS
# sudo ./run_job.sh <job>: the lock must be free by now (within the wait a real job allows)
cat > "$TMP/bin/sudo" <<'EOS'
#!/usr/bin/env bash
echo "server $*" >> "$CALLS"
flock -w 3 ../pipeline.lock true || { echo "lock still held" >> "$CALLS"; exit 1; }
EOS
printf '#!/bin/sh\nexit 0\n' > "$TMP/bin/sleep"
chmod +x "$TMP/bin/"*

commit() { git -C "$1" add -A && git -C "$1" -c user.name=t -c user.email=t@example.com commit -qm "$2"; }
# setup <name>: origin, a PC clone on its main, and a server clone; one model that live lacks, two release files
setup() {
  local base="$TMP/$1"
  PC="$base/pc"; SERVER="$base/server"; CALLS="$base/calls"
  mkdir -p "$PC/deploy/releases" "$PC/data_pipeline/data"; : > "$CALLS"
  git -C "$PC" init -q -b main; git -C "$PC" config core.autocrlf false
  cp "$REPO/prod.sh" "$PC/"; cp "$REPO/deploy/release_lib.sh" "$PC/deploy/"
  printf 'prod.env\ndata_pipeline/data/\ndata_pipeline/.env\n/models/\ndeploy/.env\n*.lock\n*.done\n' > "$PC/.gitignore"
  printf 'PROD_SSH=x@server\nPROD_DIR=%s\nPROD_LOCAL_PORT=15432\n' "$SERVER" > "$PC/prod.env"
  echo 'DATABASE_URL=postgresql://u:p@localhost:5432/afl_analytics' > "$PC/data_pipeline/.env"
  echo model > "$PC/data_pipeline/data/a.joblib"
  printf '# models\nx  a.joblib\n' > "$PC/deploy/models.sha256"
  (cd "$PC" && source deploy/release_lib.sh && record_models data_pipeline/data deploy/models.sha256)
  printf '# why\npc python data_pipeline/one.py --rows\nserver update-injuries\n' > "$PC/deploy/releases/2027-01-01-a.steps"
  printf 'pc python data_pipeline/two.py' > "$PC/deploy/releases/2027-02-01-b.steps"
  commit "$PC" A
  git clone -q --bare "$PC" "$base/origin.git"; git -C "$PC" remote add origin "$base/origin.git"
  git clone -q -c core.autocrlf=false "$base/origin.git" "$SERVER"; mkdir "$SERVER/models"
  echo 'POSTGRES_PASSWORD=hunter2' > "$SERVER/deploy/.env"
}
# run [VAR=value ...] -- <prod.sh arguments>: answers "live" (ANSWER to change it)
run() {
  local envs=()
  while [[ "$1" != -- ]]; do envs+=("$1"); shift; done
  shift
  OUT="$(cd "$PC" && env PATH="$TMP/bin:$PATH" CALLS="$CALLS" "${envs[@]}" bash ./prod.sh "$@" <<< "${ANSWER:-live}" 2>&1)"
  RC=$?
}
check() { if "${@:2}"; then echo "  ok   $1"; else echo "  FAIL $1"; fails=$((fails + 1)); fi; }
rc_is() { [[ "$RC" == "$1" ]]; }
said() { grep -qF -- "$1" <<< "$OUT"; }
not_said() { ! said "$1"; }
calls_are() { [[ "$(sed 's/ db=.*//' "$CALLS")" == "$(printf '%s\n' "$@")" ]]; }
nothing_called() { [[ ! -s "$CALLS" ]]; }
done_steps() { [[ "$(wc -l < "$SERVER/release-steps.done" 2> /dev/null || echo 0)" -eq "$1" ]]; }
COMPARE="python data_pipeline/compare_live.py"
ONE="python data_pipeline/one.py --rows"; TWO="python data_pipeline/two.py"; JOB="server ./run_job.sh update-injuries"

echo "a full release"
setup full; run -- release
check "exits 0" rc_is 0
check "upload, steps in order, then the comparison" calls_are upload "$ONE" "$JOB" "$TWO" "$COMPARE"
check "a PC step gets the live database and its guard" \
  grep -qF "one.py --rows db=postgresql://afl_user:hunter2@127.0.0.1:15432/afl_analytics_live expected=afl_analytics_live" "$CALLS"
check "models are on the server" cmp -s "$PC/data_pipeline/data/a.joblib" "$SERVER/models/a.joblib"
check "three steps recorded" done_steps 3
check "password never printed" not_said hunter2
check "the lock is free afterwards" flock -w 3 "$SERVER/pipeline.lock" true
: > "$CALLS"; run -- release
check "again: only compares" calls_are "$COMPARE"
check "again: says nothing to run" said "nothing to run"

echo "a step fails, then the release is run again"
setup fail; run FAIL_ON=two.py -- release
check "exits 1" rc_is 1
check "names the step" said "FAILED: pc $TWO"
check "only the finished steps are recorded" done_steps 2
: > "$CALLS"; run -- release
check "carries on from that step" calls_are "$TWO" "$COMPARE"

echo "the first step fails: nothing after it runs"
setup first; run FAIL_ON=one.py -- release
check "exits 1" rc_is 1
check "stops there" calls_are upload "$ONE"

echo "the comparison can't run"
setup nocompare; run FAIL_ON=compare_live -- release
check "the release still exits 0" rc_is 0
check "says so" said "didn't run"

echo "stops before touching live"
setup cancel; ANSWER=no run -- release
check "not confirmed: exits 1" rc_is 1
check "not confirmed: nothing run" nothing_called
setup dry; run PROD_DRY_RUN=1 -- release
check "dry run: exits 0" rc_is 0
check "dry run: shows the plan" said "pc $ONE   (2027-01-01-a)"
check "dry run: nothing run" nothing_called
setup deployfail; run DEPLOY_RC=1 -- release
check "deploy failed: exits 1" rc_is 1
check "deploy failed: nothing run" nothing_called
setup norun; run RUN_ID= -- release
check "no deploy run: exits 1" rc_is 1
setup stale; echo other > "$PC/data_pipeline/data/a.joblib"; run -- release
check "unexpected local model: exits 1" rc_is 1
check "unexpected local model: says which" said "a.joblib"
check "unexpected local model: nothing run" nothing_called
setup ahead; echo x > "$PC/new"; commit "$PC" B; run -- release
check "not on origin's main: exits 1" rc_is 1
check "not on origin's main: says what to do" said "git switch main && git pull"
setup dirty; echo '# x' >> "$PC/prod.sh"; run -- release
check "uncommitted changes: exits 1" rc_is 1
setup behind; echo x > "$PC/new"; commit "$PC" B; git -C "$PC" push -q origin main; run -- release
check "server on another commit: exits 1" rc_is 1
check "server on another commit: nothing run" nothing_called

echo "problems part-way"
setup upload; run FAIL_UPLOAD=1 -- release
check "upload fails: exits 1, no steps" rc_is 1
check "upload fails: no steps" calls_are upload
setup busy; flock "$SERVER/pipeline.lock" "$(command -v sleep)" 3 & holder=$!
"$(command -v sleep)" 0.3
run -- release; wait "$holder"
check "a server job is running: exits 1" rc_is 1
check "a server job is running: nothing run" nothing_called
setup rewrite; printf 'pc python data_pipeline/rewrite.py\n' > "$PC/deploy/releases/2027-03-01-c.steps"
commit "$PC" C; git -C "$PC" push -q origin main; git -C "$SERVER" pull -q; run -- release
check "a step rewrites a model: exits 1" rc_is 1
check "a step rewrites a model: says which" said "rewrote a.joblib"

echo "record-models"
setup record; echo retrained > "$PC/data_pipeline/data/a.joblib"; run -- record-models
check "exits 0" rc_is 0
check "keeps the comment" grep -qx '# models' "$PC/deploy/models.sha256"
check "writes the new checksum" grep -qx "$(sha256sum < "$PC/data_pipeline/data/a.joblib" | cut -d' ' -f1)  a.joblib" "$PC/deploy/models.sha256"

echo "step files"
# shellcheck source=deploy/release_lib.sh
source "$REPO/deploy/release_lib.sh"
valid() { valid_step "$1"; }
invalid() { ! valid_step "$1"; }
check "shell in a step is refused" invalid "pc python data_pipeline/a.py; rm -rf /"
check "another program is refused" invalid "pc bash x.sh"
check "an unknown server job is refused" invalid "server reboot"
check "options are allowed" valid "pc python data_pipeline/load_market_ranks.py --season 2027 data_pipeline/data/market/a.txt"
check "this repo's step files are all valid" release_steps "$REPO/deploy/releases"
check "no step is listed twice in a file" test -z "$(release_steps "$REPO/deploy/releases" | sort | uniq -d)"
check "this repo's checksum list is complete" test -z "$(grep -vE '^(#|[0-9a-f]{64}  [a-z0-9_]+\.(joblib|json)$)' "$REPO/deploy/models.sha256")"

echo
if ((fails)); then echo "$fails check(s) failed"; exit 1; fi
echo "all release checks passed"
