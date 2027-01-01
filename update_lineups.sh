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

# shellcheck source=data_pipeline/pipeline_env.sh
source data_pipeline/pipeline_env.sh

echo "== 1/7 Fetch team sheets (AFL API)"
Rscript data_pipeline/fetch_lineups.R
echo
echo "== 2/7 Tip with the team sheets (and project the ladder)"
python data_pipeline/predict_round.py
echo
echo "== 3/7 Project fantasy scores"
python data_pipeline/project_fantasy.py
echo
# The forecast closest to the game: This round's wet tags (display only; Open-Meteo, one request per ground)
echo "== 4/7 Fetch the weather (Open-Meteo)"
Rscript data_pipeline/fetch_weather.R
echo
echo "== 5/7 Load fixture weather"
python data_pipeline/load_weather.py
echo
echo "== 6/7 Wet-weather adjustment of the fantasy projections"
python data_pipeline/adjust_fantasy_weather.py
echo
# Step 2 comes before the weather so that a weather failure never costs the tips; this one allows for the new forecast.
echo "== 7/7 Tip again with the latest forecast (predicted scores)"
python data_pipeline/predict_round.py
