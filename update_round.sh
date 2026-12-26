#!/usr/bin/env bash
# Bring everything up to date after a round of games: fetch results, player stats and the fixture, rebuild the
# clean tables, re-run Elo, then re-tip the remaining games and re-project the ladder.
#
#   ./update_round.sh            # run every step (~12-15 minutes; needs the internet for the R fetches)
#   ./update_round.sh --dry-run  # list the steps without running them
#
# Steps 3-9 leave player_matches empty (load_matches.py cascades it away) until "Load player match stats and votes"
# succeeds, so a failure there leaves the Brownlow tables empty until it is fixed and re-run. The first tip step comes
# straight after it because the lineup adjustments need player_matches (predict_round.py skips them, with a warning,
# if it is empty or behind the matches); the later tip step adds expected lineups from the fantasy round projections.
#
# Stops at the first step that fails and says which one. Safe to re-run: every step replaces or upserts its data,
# and tips that have locked at first bounce are never changed.
#
# Not included (run by hand when needed): train_layer2.py (retrain the margin model), seed_backtest.py (rebuild the
# 2022-2026 backtest), tune_elo.py (re-tune Elo constants), train_brownlow.py and seed_brownlow_backtest.py (retrain
# the Brownlow model and rebuild its backtest; then replay_brownlow.py to rebuild the projection backtest; do this
# once a season, after the count), train_fantasy.py and seed_fantasy_backtest.py (retrain the fantasy model and
# rebuild its backtest; once a season), replay_fantasy_season.py (--fit, then the replay:
# refit the season projection once a season, after train_fantasy.py), fetch_squads.R --all (list history, once),
# update_lineups.sh (team sheets: Thursday and Friday), update_injuries.sh (the injury list: Wednesday evening).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DRY_RUN=false
[[ "${1:-}" == "--dry-run" ]] && DRY_RUN=true

# Order matters: load_matches.py rebuilds matches, which clears team stats and Elo ratings and unlinks fixtures, so
# everything after it rebuilds those in turn. predict_round.py also re-projects the ladder. The next round's fantasy
# projection follows the lists load: before team sheets it projects each club's listed players.
STEPS=(
  "Fetch results (AFL Tables)|Rscript data_pipeline/fetch_results.R"
  "Fetch player stats (AFL Tables)|Rscript data_pipeline/fetch_player_stats.R"
  "Load clean matches|python data_pipeline/load_matches.py"
  "Load team match stats|python data_pipeline/load_team_stats.py"
  "Fetch the fixture (AFL API)|Rscript data_pipeline/fetch_fixture.R"
  "Load the fixture and link played games|python data_pipeline/load_fixture.py"
  # The betting market's tips (display only: never a model input); one Squiggle request per season, once a round
  "Fetch market tips (Squiggle)|Rscript data_pipeline/fetch_market_tips.R"
  "Load market tips|python data_pipeline/load_market_tips.py"
  # Rain and wind at each open-air ground: observed for played games, forecasts for the next fortnight (wet tags)
  "Fetch the weather (Open-Meteo)|Rscript data_pipeline/fetch_weather.R"
  "Load fixture weather|python data_pipeline/load_weather.py"
  "Re-run Elo history|python data_pipeline/run_elo_history.py"
  "Fetch player stats (AFL API)|Rscript data_pipeline/fetch_player_stats_afl.R"
  "Fetch coaches votes|Rscript data_pipeline/fetch_coaches_votes.R"
  "Load player match stats and votes|python data_pipeline/load_player_matches.py"
  "Tip remaining games and project the ladder (player data now loaded)|python data_pipeline/predict_round.py"
  "Estimate Brownlow votes|python data_pipeline/estimate_brownlow.py"
  "Project Brownlow count|python data_pipeline/project_brownlow.py"
  "Fetch club lists (AFL API)|Rscript data_pipeline/fetch_squads.R"
  # The AFL Fantasy player file is treated as dead (not updated at all in 2026); kept here, commented, in case it
  # returns:
  # "Fetch AFL Fantasy players|Rscript data_pipeline/fetch_fantasy_players.R"
  "Load lists, positions and benchmarks|python data_pipeline/load_fantasy_lists.py"
  "Fetch the injury list (AFL.com.au)|Rscript data_pipeline/fetch_injury_list.R"
  "Load injury reports|python data_pipeline/load_injury_list.py"
  "Project fantasy (pre-lineups)|python data_pipeline/project_fantasy.py"
  "Wet-weather adjustment of the fantasy projections|python data_pipeline/adjust_fantasy_weather.py"
  "Project fantasy season|python data_pipeline/project_fantasy_season.py"
  "Tip again with lineups (expected from the round projections)|python data_pipeline/predict_round.py"
  "Project Brownlow count (lineup-aware tips)|python data_pipeline/project_brownlow.py"
  # Last, so a trends failure can't block the lineup re-tip above
  "Project player trends|python data_pipeline/project_trends.py"
)

if $DRY_RUN; then
  echo "Steps (dry run, nothing executed):"
  for i in "${!STEPS[@]}"; do
    printf '  %d. %-45s %s\n' $((i + 1)) "${STEPS[$i]%%|*}" "${STEPS[$i]#*|}"
  done
  exit 0
fi

cd "$ROOT"

if ! pg_isready -q; then
  echo "Starting PostgreSQL (may ask for your sudo password)..."
  sudo service postgresql start
fi

# shellcheck disable=SC1091
source data_pipeline/venv/bin/activate

started=$SECONDS
for i in "${!STEPS[@]}"; do
  name="${STEPS[$i]%%|*}"
  cmd="${STEPS[$i]#*|}"
  echo
  echo "== $((i + 1))/${#STEPS[@]} $name"
  step_start=$SECONDS
  if ! bash -c "$cmd"; then
    echo >&2
    echo "Step $((i + 1)) failed: $name ($cmd). Fix it and re-run ./update_round.sh (earlier steps are safe to repeat)." >&2
    exit 1
  fi
  echo "   done in $((SECONDS - step_start)) s"
done

echo
echo "All ${#STEPS[@]} steps done in $((SECONDS - started)) s. If the site is running, refresh it to see the new round."
