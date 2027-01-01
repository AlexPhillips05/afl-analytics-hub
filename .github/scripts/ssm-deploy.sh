#!/usr/bin/env bash
# The Deploy workflow's server step: run deploy/deploy.sh on the live server through AWS Systems Manager (no inbound
# port) and wait for it. Needs AWS credentials (the btp-deploy role) and env INSTANCE_ID, SHA (full commit sha),
# ROLLBACK (1 = --rollback). On the server, as root: fetch as the deploy user, then run deploy.sh as it is in the
# commit being deployed. Exit 0 only if the command's status is Success. Actions logs are public: deploy.sh prints
# nothing secret. Its WARNING lines become warnings on the run's page.
set -euo pipefail
: "${INSTANCE_ID:?}" "${SHA:?}"
[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || { echo "SHA must be a full 40-character commit sha" >&2; exit 2; }
args="$SHA"
if [[ "${ROLLBACK:-0}" == 1 ]]; then args="$SHA --rollback"; fi

params="$(python3 - "$SHA" "$args" <<'PY'
import json, sys
sha, args = sys.argv[1], sys.argv[2]
commands = [
    "set -e",
    "cd /srv/behindtheposts",
    "runuser -u deploy -- git fetch -q origin",
    'f="$(mktemp)"',
    """trap 'rm -f "$f"' EXIT""",
    f'runuser -u deploy -- git show {sha}:deploy/deploy.sh > "$f"',
    f'bash "$f" {args}',  # last: its exit status is the command's
]
print(json.dumps({"commands": commands, "executionTimeout": ["10800"]}))
PY
)"

cmd_id="$(aws ssm send-command --instance-ids "$INSTANCE_ID" --document-name AWS-RunShellScript \
  --comment "deploy ${SHA:0:12}" --timeout-seconds 600 --parameters "$params" \
  --query Command.CommandId --output text)"
echo "SSM command $cmd_id: deploy.sh $args"

# The CLI's own waiter gives up after 100 s; a deploy can wait up to 2 h for a pipeline job. A status call can fail
# now and then (just after send-command: InvocationDoesNotExist); MAX_ERRORS in a row (~5 min) means give up.
MAX_ERRORS=30
errors=0
errfile="$(mktemp)"
trap 'rm -f "$errfile"' EXIT
while :; do
  sleep 10
  if status="$(aws ssm get-command-invocation --command-id "$cmd_id" --instance-id "$INSTANCE_ID" \
    --query Status --output text 2> "$errfile")"; then
    errors=0
  else
    status=Pending
    errors=$((errors + 1))
    if ((errors >= MAX_ERRORS)); then
      cat "$errfile" >&2
      echo "Can't read the command's status; the server command may still be running: check AWS Systems Manager -> Run Command" >&2
      exit 1
    fi
  fi
  case "$status" in
    Pending | InProgress | Delayed | Cancelling) ;;
    *) break ;;
  esac
done

aws ssm get-command-invocation --command-id "$cmd_id" --instance-id "$INSTANCE_ID" \
  --query StandardOutputContent --output text | sed 's/^WARNING: /::warning title=Live needs a release::/'
err="$(aws ssm get-command-invocation --command-id "$cmd_id" --instance-id "$INSTANCE_ID" \
  --query StandardErrorContent --output text)"
if [[ -n "${err//[[:space:]]/}" ]]; then printf -- '--- stderr ---\n%s\n' "$err"; fi
echo "Status: $status"
[[ "$status" == Success ]]
