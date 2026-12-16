#!/usr/bin/env bash
# Fetch the AFL.com.au injury list and re-project AFL Fantasy (chance of playing uses it).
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

echo "== 1/4 Fetch the injury list (AFL.com.au)"
Rscript data_pipeline/fetch_injury_list.R
echo
echo "== 2/4 Load injury reports"
python data_pipeline/load_injury_list.py
echo
echo "== 3/4 Project fantasy season"
python data_pipeline/project_fantasy_season.py
echo
echo "== 4/4 Project fantasy (next round)"
python data_pipeline/project_fantasy.py
