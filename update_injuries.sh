#!/usr/bin/env bash
# Fetch the AFL.com.au injury list and re-project AFL Fantasy and re-tip (tips use chances of
# playing).
#
# Run on Wednesday evenings (AFL.com.au usually updates the list Wednesday afternoon AWST; from about 6pm):
#   ./update_injuries.sh
# Needs the season projection fit (python data_pipeline/replay_fantasy_season.py --fit, then the replay).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

if ! pg_isready -q; then
  echo "Starting PostgreSQL (may ask for your sudo password)..."
  sudo service postgresql start
fi

# shellcheck disable=SC1091
source data_pipeline/venv/bin/activate

echo "== 1/6 Fetch the injury list (AFL.com.au)"
Rscript data_pipeline/fetch_injury_list.R
echo
echo "== 2/6 Load injury reports"
python data_pipeline/load_injury_list.py
echo
echo "== 3/6 Project fantasy season"
python data_pipeline/project_fantasy_season.py
echo
echo "== 4/6 Tip with the new chances of playing (and project the ladder)"
python data_pipeline/predict_round.py
echo
echo "== 5/6 Project Brownlow count"
python data_pipeline/project_brownlow.py
echo
echo "== 6/6 Project fantasy (next round)"
python data_pipeline/project_fantasy.py
