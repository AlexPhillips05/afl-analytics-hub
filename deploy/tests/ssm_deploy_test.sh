#!/usr/bin/env bash
# Tests for .github/scripts/ssm-deploy.sh with a stand-in aws CLI (no AWS).
#   bash deploy/tests/ssm_deploy_test.sh      (CI: the deploy-scripts job)
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPT="$HERE/../../.github/scripts/ssm-deploy.sh"
fails=0
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
SHA="0123456789abcdef0123456789abcdef01234567"

# Stand-in aws: send-command records its arguments and prints an id; get-command-invocation reports InProgress for
# the first poll, then $FINAL (default Success). STATUS_ERRORS=n: the first n status calls fail like the AWS CLI
# (exit 254); with STATUS_ERRORS_AGAIN=1 another n fail after the first good answer.
mkdir -p "$TMP/bin"
cat > "$TMP/bin/aws" <<'EOF'
#!/usr/bin/env bash
case "$*" in
  *send-command*) printf '%s\n' "$@" > "$STATE/send-args"; echo cmd-123 ;;
  *"--query Status"*)
    n=$(( $(cat "$STATE/polls" 2> /dev/null || echo 0) + 1 )); echo "$n" > "$STATE/polls"
    e="${STATUS_ERRORS:-0}"; again="${STATUS_ERRORS_AGAIN:-0}"
    if (( n <= e || (again == 1 && n > e + 1 && n <= 2 * e + 1) )); then
      echo "An error occurred (ExpiredTokenException): the security token has expired" >&2; exit 254
    fi
    (( n -= e * (1 + again) )) || true
    if [[ "$n" -lt 2 ]]; then echo InProgress; else echo "${FINAL:-Success}"; fi ;;
  *StandardOutputContent*) echo "WARNING: live's models don't match"; echo "[10:00:00] Deployed 0123456789ab" ;;
  *StandardErrorContent*) echo "" ;;
  *) echo "unexpected aws call: $*" >&2; exit 1 ;;
esac
EOF
printf '#!/bin/sh\nexit 0\n' > "$TMP/bin/sleep"
chmod +x "$TMP/bin/aws" "$TMP/bin/sleep"

# run <name> [VAR=value ...]: sets RC and OUT; STATE holds the stand-in's files
run() {
  STATE="$TMP/$1"; mkdir -p "$STATE"; shift
  OUT="$(env PATH="$TMP/bin:$PATH" STATE="$STATE" INSTANCE_ID=i-0abc SHA="$SHA" ROLLBACK=0 "$@" timeout 60 bash "$SCRIPT" 2>&1)"
  RC=$?
}
check() { if "${@:2}"; then echo "  ok   $1"; else echo "  FAIL $1"; fails=$((fails + 1)); fi; }
rc_is() { [[ "$RC" == "$1" ]]; }
sent() { grep -qF -- "$1" "$STATE/send-args"; }
not_sent() { [[ -f "$STATE/send-args" ]] && ! grep -qF -- "$1" "$STATE/send-args"; }
said() { grep -qF -- "$1" <<< "$OUT"; }
no_send() { [[ ! -e "$STATE/send-args" ]]; }

echo "deploy succeeds"
run ok
check "exits 0" rc_is 0
check "targets the instance" sent "i-0abc"
check "uses AWS-RunShellScript" sent "AWS-RunShellScript"
check "fetches as the deploy user" sent "runuser -u deploy -- git fetch -q origin"
check "takes deploy.sh from the commit" sent "git show $SHA:deploy/deploy.sh"
check "runs it with the sha" sent "bash \\\"\$f\\\" $SHA\""
check "removes the temp file on any exit" sent "trap 'rm -f \\\"\$f\\\"' EXIT"
check "3-hour execution timeout" sent '"executionTimeout": ["10800"]'
check "not a rollback" not_sent "--rollback"
check "prints the server's output" said "Deployed 0123456789ab"
check "a WARNING line becomes a warning on the run" said "::warning title=Live needs a release::live's models don't match"

echo "rollback"
run rollback ROLLBACK=1
check "exits 0" rc_is 0
check "passes --rollback" sent "$SHA --rollback"

echo "deploy fails on the server"
run failed FINAL=Failed
check "exits 1" rc_is 1
check "reports the status" said "Failed"

echo "timed out or cancelled"
run timedout FINAL=TimedOut
check "TimedOut exits 1" rc_is 1
check "reports TimedOut" said "Status: TimedOut"
run cancelled FINAL=Cancelled
check "Cancelled exits 1" rc_is 1
check "reports Cancelled" said "Status: Cancelled"

echo "the status can't be read"
run noread STATUS_ERRORS=1000
check "exits 1" rc_is 1
check "shows the AWS error" said "ExpiredTokenException"
check "says the server may still be running it" said "the server command may still be running: check AWS Systems Manager -> Run Command"
check "gives up after 30 in a row" grep -qx 30 "$STATE/polls"

echo "status errors that don't last"
run blips STATUS_ERRORS=29 STATUS_ERRORS_AGAIN=1
check "exits 0 (a good answer resets the count)" rc_is 0

# The commands sent to the server, run by sh as SSM does: cd goes to a scratch folder and git show fails.
echo "git show fails on the server"
run gitshow
mkdir -p "$STATE/tmp" "$STATE/server"
printf '#!/bin/sh\ncase "$*" in *" show "*) exit 128 ;; esac\n' > "$STATE/server/runuser"
chmod +x "$STATE/server/runuser"
python3 - "$STATE/send-args" "$STATE/server" > "$STATE/server.sh" <<'PY'
import json, sys
line = next(l for l in open(sys.argv[1]) if l.startswith('{"commands"'))
print("\n".join(json.loads(line)["commands"]).replace("cd /srv/behindtheposts", "cd " + sys.argv[2]))
PY
env PATH="$STATE/server:$PATH" TMPDIR="$STATE/tmp" sh "$STATE/server.sh" > /dev/null 2>&1
RC=$?
check "the command fails" rc_is 128
check "leaves no temp file" test -z "$(ls -A "$STATE/tmp")"

echo "bad sha"
run badsha SHA="abc; rm -rf /"
check "exits 2" rc_is 2
check "sends nothing" no_send

echo
if ((fails)); then echo "$fails check(s) failed"; exit 1; fi
echo "all ssm-deploy.sh checks passed"
