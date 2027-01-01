# shellcheck shell=bash
# What a release still needs on the live server (deploy/releases/README.md): model files that differ from the ones this
# code expects, and live steps not run yet. Sourced by prod.sh (on the PC) and deploy.sh (on the server). Only reads.

# models_changed <models folder> <checksum list>: the listed files that are missing or differ, one per line
models_changed() {
  local want name got
  [[ -r "$2" ]] || { echo "no checksum list at $2" >&2; return 1; }
  while read -r want name || [[ -n "$want" ]]; do
    [[ -n "$want" && "$want" != \#* ]] || continue
    name="${name#\*}"
    got="$(sha256sum 2> /dev/null < "$1/$name" | cut -d' ' -f1)" || got=""
    [[ "$got" == "$want" ]] || echo "$name"
  done < "$2"
}

# record_models <models folder> <checksum list>: rewrite the list's checksums from the files (same names, comments kept)
record_models() {
  local want name tmp
  tmp="$(mktemp)"
  # shellcheck disable=SC2094  # the temporary file is written by the loop and only removed inside it
  while read -r want name || [[ -n "$want" ]]; do
    if [[ -z "$want" || "$want" == \#* ]]; then
      echo "$want${name:+ $name}"
    else
      [[ -f "$1/$name" ]] || { echo "$1/$name is missing" >&2; rm -f "$tmp"; return 1; }
      echo "$(sha256sum < "$1/$name" | cut -d' ' -f1)  $name"
    fi
  done < "$2" > "$tmp"
  cat "$tmp" > "$2"
  rm -f "$tmp"
}

# valid_step <step>: "pc python <script> [options]" or "server <job>". Words are split on spaces: no quoting, no shell.
valid_step() {
  [[ "$1" =~ ^pc\ python\ data_pipeline/[a-z0-9_]+\.py(\ [A-Za-z0-9_./=-]+)*$ ||
    "$1" =~ ^server\ (update-round|update-injuries|update-lineups)$ ]]
}

# release_steps <releases folder>: "<file><tab><step>" for every step, files in name order
release_steps() {
  local file line name
  for file in "$1"/*.steps; do
    [[ -f "$file" ]] || continue
    name="$(basename "$file" .steps)"
    while read -r line || [[ -n "$line" ]]; do
      [[ -n "$line" && "$line" != \#* ]] || continue
      valid_step "$line" || { echo "$name.steps: not a step: $line" >&2; return 1; }
      printf '%s\t%s\n' "$name" "$line"
    done < "$file"
  done
}

# release_status <repo folder>: "model<tab><name>" and "step<tab><file><tab><step>" for all that live still needs.
# <repo folder>/release-steps.done holds the finished steps, as release_steps prints them.
release_status() {
  local models steps line
  models="$(models_changed "$1/models" "$1/deploy/models.sha256")" || return 1
  steps="$(release_steps "$1/deploy/releases")" || return 1
  while read -r line; do [[ -z "$line" ]] || printf 'model\t%s\n' "$line"; done <<< "$models"
  while IFS= read -r line; do
    [[ -n "$line" ]] || continue
    grep -qxF -- "$line" "$1/release-steps.done" 2> /dev/null || printf 'step\t%s\n' "$line"
  done <<< "$steps"
}
