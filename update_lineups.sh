#!/usr/bin/env bash
# Fetch the next round's team sheets and re-tip with them and re-project AFL Fantasy scores.
#
# Run after Thursday's extended squads (4:20pm AWST), after Friday's final teams (~2-4:20pm AWST), and optionally
# about an hour before the first bounce for late changes:
#   ./update_lineups.sh
# Needs the fantasy model (python data_pipeline/train_fantasy.py) and an up-to-date fixture (./update_round.sh).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

if ! pg_isready -q; then
  echo "Starting PostgreSQL (may ask for your sudo password)..."
  sudo service postgresql start
fi

# shellcheck disable=SC1091
source data_pipeline/venv/bin/activate

echo "== 1/3 Fetch team sheets (AFL API)"
Rscript data_pipeline/fetch_lineups.R
echo
echo "== 2/3 Tip with the team sheets (and project the ladder)"
python data_pipeline/predict_round.py
echo
echo "== 3/3 Project fantasy scores"
python data_pipeline/project_fantasy.py
