# CLAUDE.md — AFL Analytics Hub

This file provides full project context for Claude Code. Read this before making any changes.

---

## Project Overview

**Behind the Posts** (GitHub repo `AlexPhillips05/behind-the-posts`, renamed from `afl-analytics-hub` on 2026-12-27; the local folder is still `afl-analytics-hub`) is a full-stack AFL analytics platform whose outputs will be displayed on a modern web dashboard.

### Planned Features (in rough build order)
1. Game outcome predictions (win probability + predicted margin)
2. Brownlow vote projections
3. Live and projected ladder
4. AFL Fantasy / SuperCoach player projections
5. Live and historical fantasy scores
6. Potentially more features down the line

### Current Status (updated 2026-12-26)
- Project scaffold complete. `frontend/` is still the default create-next-app page; `backend/` serves predictions (FastAPI)
- R exploration script written and tested (`data_pipeline/exploreFitzRoy.R`). It writes `sample_*.csv` files (gitignored)
- Elo engine: design spec and 6-task implementation plan written (see `docs/superpowers/`)
  - **Core engine complete (all 6 plan tasks, 26 tests).** It has only been tested on synthetic fixtures; it isn't wired to real data yet
  - The plan was revised on 2026-11-14 to fix design flaws before implementation (see the plan's revision note)
  - Progress ledger: `.superpowers/sdd/progress.md`
  - Historical run (2000–2026, AFL Tables) working: `python data_pipeline/run_elo_history.py` (compares VAI off/on)
  - Venue Adjustment Index done (tipping 68.0% → 69.6%, bits/game 0.150 → 0.172 with Tier-0 constants)
  - Constants tuned (`elo/tuned.py`, `TUNED_CONFIG`; tuner: `python data_pipeline/tune_elo.py`). Honest 2022–2026
    holdout: bits/game 0.1713 → 0.1805, tipping 69.1% → 70.3%. `EloConfig()` defaults remain the Tier-0 baseline
  - Elo Layer 1 is complete
- Database live (Prisma schema in `database/`): teams, venues, raw AFL Tables results, clean matches, Elo runs/ratings.
  The pipeline reads and writes PostgreSQL; the CSVs are retired
- Layer 2 features built (`data_pipeline/features/`, `build_features`): Elo/VAI, rest/bye, season-reset rolling form from
  per-match team stats (AFL Tables player stats summed into `team_match_stats`, 2000–present). Report:
  `python data_pipeline/report_features.py`
- Layer 2 evaluated (`data_pipeline/layer2/`, `python data_pipeline/train_layer2.py`): margin model and win-probability
  source chosen separately. Latest run (`versus-elo-expectation`, holdout look 2): **margin KEEP ELO BASELINE, probability
  KEEP ELO ENGINE**. New feature `form_vs_elo_diff` is the strongest beyond Elo, but XGBoost's MAE edge (−0.05, z −0.3)
  is noise. Final model: Elo baseline margin + Elo engine probability (each game's Elo gap shifted by the lineup adjustment when `lineup_model.joblib` is adopted, see Lineup-aware tipping), saved to `data_pipeline/data/layer2_model.joblib`
- Predictions served (`predictions-api`): AFL fixture 2022–next season (`fetch_fixture.R` → `load_fixture.py`), live tips
  for unplayed games (`predict_round.py`, locked at first bounce) and an honest 2022–2026 backtest (`seed_backtest.py`:
  70.8% tipping, 0.1873 bits, MAE 25.80 with the lineup shift; plain Elo was 70.3% / 0.1805 / 25.98). FastAPI in `backend/`: `/api/tips`, `/api/accuracy`, `/api/seasons`,
  `/api/ratings`, `/health`
- Frontend (`frontend-home`): home (this round's tips + season record), About, `/style-guide`. Visual world "The
  Guernsey" (club colour fields meeting at the win-probability seam; fluoro marker = the model's voice), chosen
  2026-12-09 with Impeccable; rules in `frontend/DESIGN.md`, product context in `PRODUCT.md`. `/api/tips` games also
  carry `home_elo`/`away_elo`/`home_vai`/`away_vai` and per-game `bits`/`margin_error`, so each game's "Working" panel
  reproduces its win chance; `/api/rounds` lists a season's rounds
- Frontend improvements (`frontend-improvements`): site named **Behind the Posts** (posts logo); colour mode switch
  (light/dark; follows the device until the other is chosen, saved in localStorage, applied before paint; the device icon was dropped 2026-12-30); clash colours when two clubs' primaries are close;
  a club's code steps outside a too-narrow field; per-round "x/y correct" score
- Projected ladder (`frontend-ladder`): `ladder/` (rules + seeded 10,000-run fixed-strength simulation from stored live
  predictions) -> `ladder_projections`, run by `predict_round.py` (or `project_ladder.py`); `/api/ladder`,
  `/api/ladder/seasons`; `/ladder` page (actual ladder any season from 2000)
  - Calibrated (`ladder-calibration`): one random strength offset per club per simulated season, flat
    (sigma 110 Elo, the same all season: the curve sigma(f) = SIGMA0·f^k fitted k = 0), fitted by backtesting projections
    at every round of 2010–2026 (`calibrate_ladder.py`; constants in `ladder/calibration.py`). Fit on 2010–2021: holdout
    2022–2026 log loss 0.3341 vs 0.3681 fixed-strength (adopted). Pre-season top five: 86% projected vs 87% actual for
    the top 10 (was 94–98%)
  - Lineup refit (2026-12-23, `calibrate_ladder_lineups.py`, spec `2026-12-23-ladder-sigma-lineups-design.md`; ladder look 2 on
    2022–2026): each calibration checkpoint's tips shifted by the lineups it could have expected (next round: the sides that
    played; later games: expected lineups from the fantasy replay's chances, centred per round; lineup `holdout_beta`).
    Leave one season out chose sigma 120–150 (k 0), not smaller. Log loss per row: live (lineups, 110) 0.3360, refit 0.3366,
    no lineups 0.3339; refit vs live +0.0006 (SE 0.0031, z +0.20, 90 club-season clusters, G/(G−1)) -> **KEEP SIGMA 110**.
    Lineups don't measurably change the ladder's calibration (live vs no lineups +0.0021, z +0.49). Pre-season top five,
    top 10: 81% projected (live) vs 84% actual. Caveats: no no-lineups leave-one-season-out fit was run, so 120–150 may be
    what these seasons prefer rather than an effect of lineups; the backtest gives each player one flat chance across the
    games left (live uses a chance per fixture); a game of the next round played weeks later (2025 Opening Round
    Brisbane v Geelong, Gold Coast v Essendon) got its actual side: 4 of 2,052 sheet sides, too few to move the result. On any
    re-run (ladder look 3), use the sheet only for next-round games within about 6 days of the round's first game
- Ladder sorting and replays (`model-tweaks`; specs/plans 2026-12-23): Part A: every ladder heading sorts (`sort`/`dir` in the URL; default
  pre-season `projpts`, else ladder order; projected columns Proj Pts · Proj % · Proj W after Pts and %). Part B: `ladder_projections` keyed by `after_round` (−1 pre-season, 0 Opening Round, 1–24) and `source`;
  `seed_ladder_backtest.py` writes 2022–2026 backtest rows (2,196 rows; Stage A Elo frozen per round, Stage A margin line, 10,000 runs,
  fixed seed; not a holdout look; lineups since 2026-12-25, below); live rounds are kept from 2027 (a live run replaces only its round). `/api/ladder?round=`, `/api/ladder/rounds`;
  the page has an "After round" select at every width (a complete season ends with "Round 24 (final ladder)", from `final_round` in `/api/ladder`), a Finished column (actual final place) and a "Reconstructed" line on backtest rounds; a replay's Rating is each club's rating as at that round; sigma refit with lineups done 2026-12-23: kept 110 (see Projected ladder, Lineup refit)
- Frontend polish (`frontend-polish`): fluoro warmed to #edff33 (the limit before it clashes with Richmond, Delta E
  30.4); dark mode is a charcoal ground (#1d1d1a) under the same #141414 band as light mode; fluoro blocks and the seam
  edged in marker-ink in both modes; only white club fields (`isPale`) get the ink edge, in light mode only; a round's
  byes below its games (home-and-away rounds and the Opening Round; clubs from the season's ladder) as the ladder's
  `ClubSwatch`; tip markers sized per round (`tipColumnWidth`), inset on phones with Working on the date line; logo is
  a fluoro ball behind outlined posts (the one fluoro use that isn't the model; `--ball`), header logo 40px/32px
- Team ratings (`ratings-page`): `/ratings` charts every club's rating (Elo run "tuned") after each game of a
  season from 2000, beside a ranked list that picks the highlighted clubs (all by default); Points | Elo switch
  (points = `(rating − 1500) × points_per_elo`, the margin model's `elo_diff` slope, stored by `predict_round.py` in
  `rating_scale`). `/api/ratings/seasons`, `/api/ratings/history`; the ladder gains a Rating column
  (`elo_season_ratings` for the latest fixtured season, else the club's last rating of the season)
- Frontend polish 2 (`frontend-polish-2`): the Ladder's Rating column follows a Points | Elo switch (shared with
  /ratings via the `rating-scale` localStorage key); the focus ring is ink in both modes (chalk on the band, never
  fluoro); About split into sub-pages with a sub-nav: `/about` (the model), `/about/ladder`, and coming-soon
  `/about/fantasy` (`/about/brownlow` since built, below)
- Brownlow votes (`brownlow-votes`): AFL API player stats (2012+) and coaches votes linked to the AFL Tables Brownlow
  votes (`player_matches`: 138,833 rows, 1,917 players; all 2,960 home-and-away games 2012–2026 linked); Plackett–Luce
  model of each game's 3-2-1 (ordinal logit baseline) with game-relative stats, coaches votes and team result (42
  features: composites, role, position, reputation; captain dropped).
  Spec: `docs/superpowers/specs/2026-12-12-brownlow-votes-design.md`
  - CV (validate 2015–2021) mean log-prob per game: Plackett–Luce −4.550, ordinal −4.742 (diff −0.192, SE 0.024)
    -> Plackett–Luce.
    Holdout 2022–2026 (looked at once): pooled log-prob −5.145 (ordinal −5.187); 3-vote hit 66.7 / 53.6 / 53.1 / 57.0 / 70.5%
    vs coaches-order 58.6 / 49.8 / 50.7 / 53.1 / 64.3%; top-10 overlap 8/7/6/8/7; actual winner's predicted rank
    3/4/2/8/1 (Cripps, Neale, Cripps, Rowell, Daicos). 2026 (first season umpires saw stats) the most predictable
  - `seed_brownlow_backtest.py` wrote 47,201 backtest estimates; locked live estimates (`brownlow_estimates`) by
    `estimate_brownlow.py` (off-season: "no live estimates until next season's games")
  - Spec 2 split: 2a (projection, below) and 2b (`frontend-brownlow`, the `/brownlow` page, below) built
- Brownlow projection (`brownlow-projection`): rest-of-season count simulation, replay backtest, API
  - Temperature: `train_brownlow.py` fits T on 2015–2021 out-of-fold scores; T = 0.990 (CV log-prob −4.5499 -> −4.5497,
    holdout −5.1452 -> −5.1515): no real change; the CV/holdout gap is the seasons, not overconfidence.
    `HOLDOUT_LOOKS = 2`; backtest estimates re-seeded (47,201)
  - `brownlow_projection/`: recency-weighted form of centred log p3 shrunk to last season, chance of playing (weighted
    share of club games; 0 after missing the last 3), Gumbel top-3 draw (exact Plackett–Luce 3-2-1; shared wins count
    for each; ineligible never win). Settings (fit on 2015, 2017–2019, 2021; walk-forward estimates 2014–2021):
    half-life 12 games, shrink 6, no-history form −1.81, sigma 0.75 (one random strength offset per player per
    simulated season)
  - Replay 2022–2026 (`PROJECTION_HOLDOUT_LOOKS = 2`): look 1 (no offset) failed the gate (winner log loss 4.56 vs
    naive 4.30; overconfident). Look 2: winner log loss 2.88 vs naive 4.30; top-3 log loss 0.0126 vs 0.0211; top-3 calls
    80–100% came true 92% (pred 90%); 85% of actual totals inside the 10–90% range. Gate PASS; 4,781 backtest rows
  - Look 4 (2026-12-13, kept): the offset now keeps each player's mean on played games (played games' scores pre-adjusted,
    `brownlow_projection/debias.py`), so expected never sits below votes so far (within ~0.2, random). Sigma 0.75.
    Winner log loss 2.91, top-3 0.01251, 84% of totals in range (84% after R17). `PROJECTION_HOLDOUT_LOOKS = 4`; 4,585 rows
  - Actual winner's chance after round 10: 2026 Daicos ~44–63% mid-season, 91–94% late; 2024 rose to 20–28% from R18;
    2022/2025 winners never above 13% (the vote model never rated them). Early-season top-30 totals over-projected ~5
    votes (regression to the mean). Fixture difficulty corr +0.06: no Elo tilt needed
  - Ineligible (`eligibility.py`; developer-approved): 2023 Serong (R17), 2024 Heeney (R17), 2026 Harley Reid (R24);
    2022 Cripps' ban was overturned
  - `brownlow_projections` table (migration `20261212072137_brownlow_projections`); API `/api/brownlow/seasons`,
    `/api/brownlow?season=&round=` (leaderboard; `actual_votes` once counted), `/api/brownlow/history?season=`
- Brownlow page (`frontend-brownlow`, spec 2b): `/brownlow` is "the count sheet" (Impeccable direction chosen 2026-12-12
  from three dealt structures; brief `frontend/.impeccable/surfaces/app-brownlow-page-tsx.md`). Spec
  `docs/superpowers/specs/2026-12-12-frontend-brownlow-design.md`; plan `docs/superpowers/plans/2026-12-12-frontend-brownlow.md`
  - Players x rounds grid (top 20): fluoro vote cells by expected votes (solid at 2.5+), counted votes as ink pips,
    byes/DNP marks, a heavy "AFTER R{n}" rule with hatched projected rounds (per-game rate printed in the first), summary
    columns (votes so far, expected with 10–90% range bar, win % with the leader's fluoro chip, Diff (actual − expected),
    top 3 %, actual). Round buttons (a Round select on phones) replay any season round by round
    (`?season=&round=&games=`). Tapping a played cell opens that game in "Round N games" below: club fields sized by the
    stored tip with the seam, top 5 with 3-vote chance, expected and actual votes. Phones: grid scrolls sideways, name
    pinned, expected + win straight after the name
  - New read-only API routes (shaping in `backend/app/brownlow.py`): `/api/brownlow/sheet?season=&round=&limit=20`
    (cells per player per round: played/dnp/bye/awaiting/projected, `win_trend`), `/api/brownlow/games?season=&round=&per_game=5`
    (each game's top players with p3/p2/p1, expected and actual votes, `home_win_prob` of the stored tip)
  - Frontend: `app/brownlow/{page,loading}.tsx`, `components/{count-sheet,brownlow-round-picker,range-bar,win-sparkline,
    brownlow-games}.tsx`, `lib/brownlow.ts`; `TeamFields` drops a club name that
    doesn't fit, never truncates it; `e2e/brownlow.spec.ts`. `/about/brownlow` is the method + evidence
    (vote model; projection with form, chance of playing, per-player nudge, ineligibility; 2022–2026 replay vs naive)
  - Checks: backend 51 tests; Vitest 193; lint/typecheck clean; Playwright 59 (desktop + phone). Impeccable finish review:
    fix (7 material) -> fixes -> 2 regressions fixed -> ship. `npm run test:e2e` refuses to start while `./dev.sh`'s
    `next dev` runs in `frontend/` (stop it first, or reuse the server)

- Fantasy model (`fantasy-model`, spec 1 of 3): lineups (`fetch_lineups.R` -> `raw_afl_lineups`) and a per-game
  AFL Fantasy projection (`fantasy/`): expected TOG × nine per-stat Poisson rates, simulated 10/50/90% range;
  gate vs EWMA-8 baseline (≥ 2 SE). Holdout 2022–2026 (looked at once): per-stat mode chosen, MAE 16.49 vs baseline
  17.34 (CV 16.88 vs 17.37, diff −0.50, SE 0.025), rank corr 0.64, 10–90% coverage 76% (target ~80%: intervals a little narrow); holdout bias +1.49 (+2.57 in
  2026, an era the 2012–2021 holdout model never saw). `fantasy_estimates` (live rows
  locked at first bounce; 49,160 backtest rows 2022–2026). Spec `docs/superpowers/specs/2026-12-15-fantasy-model-design.md`.
  Look 2 (ranges refitted out-of-fold): MAE 16.49, coverage 76.0% (no change). Spec 3 built (`fantasy-frontend`, below)
- Fantasy season projection (`fantasy-projections`, spec 2 of 3): club lists 2012–2027 from the AFL API (`club_lists`),
  AFL Fantasy positions (1–3 of DEF/MID/RUC/FWD, with history; benchmark stored once AFL Fantasy opens the season), a
  chance-of-playing model (half-life 8, validation log loss 0.4945), a season simulation of rest-of-season games (last
  on-field named position; Elo frozen at each as-of point) and an age curve (b1 0.0043, b2 -0.00156: kept; refitted in spec 5). Sigma 0.12
  (coverage 80.4%). Replay 2022–2026 (look 1): rest-of-season average MAE 9.90 vs naive 10.30 (better in every bucket),
  games remaining MAE 2.49 vs 2.43 (no better), average coverage 77.0%, rank corr 0.92, pre-season top-50 overlap 32/50.
  Live 2027 pre-season top 3: Bailey Smith, Errol Gulden, Harry Sheezel. API: `/api/fantasy/seasons`, `/players`, `/player`,
  `/round` (draft-league ranking by VORP: league size 6–20 (10), starters def 2 / mid 3 / ruc 1 / fwd 2, bench 0–8 (4);
  default sort expected season average). 2026 INT-named players averaged 70% TOG vs 81%; INT this week vs next-week TOG
  corr -0.29. Spec `docs/superpowers/specs/2026-12-15-fantasy-projection-design.md`
- Fantasy page (`fantasy-frontend`, spec 3): `/fantasy` is "the scoresheet table" (Impeccable direction chosen 2026-12-16;
  brief `frontend/.impeccable/surfaces/app-fantasy-page-tsx.md`; spec `docs/superpowers/specs/2026-12-16-fantasy-frontend-design.md`)
  - Rankings: tiers at real drop-offs (incl. exceptional gaps), headed just "Tier N" on a heavy rule; 10–90%
    ranges on a shared scale; VORP under draft league settings (defaults 10 teams, 2/3/1/2, bench 4). Views Season (the rankings) | This round; This round shows Players (every player ranked by expected score, position filter + search; default) or By game (games with club fields, home/away columns; `layout=games`). Player panel opens in place
    (`?player=`): working ledger, round strip, history chart, last season's games pre-season. `/about/fantasy` is the method
    + honest evidence
  - Positions (`fantasy-polish`): each season's pre-season AFL Fantasy positions come from its "every player, every
    position" article (`fetch_fantasy_position_lists.R`; matched by name and club in `fantasy_projection/position_lists.py`,
    ~775 per season, the rest on a fallback line), from round 0 for 2022–2027. The AFL Fantasy file overrides them only
    once it is this season's game (before then it is last season's, with last season's positions). Position chips are
    filled: DEF #f18485, MID #ebf0a0, RUC #a7a5f5, FWD #a2eac2. No AF projection column. A chevron toggle opens a player's
    panel; Avg/Games/Total/VORP/Next game heads sort the board (games and next-game chance untiered); This round
    shows AFL Fantasy positions and each game's tip and margin, with the result and tip outcome once played
    (`/api/fantasy/round` fixtures gain `pred_home_margin`, `home_score`, `away_score`). Player search (`?q=`); round
    selects earliest first; the player panel opens instantly with a placeholder (`components/fantasy-panel-slot.tsx`)
  - Model fixes (2026-12-16): before team sheets, each club's next game projects its 23 listed players most likely to
    play (`fantasy_projection/expected.py`; pre-season ranked by selection share, since the availability model reads
    an end-of-season missed streak as a current injury; in-season by chance of playing), so traded and returning
    players appear (was: the club's last 3 games, which put traded players at their old club); `update_round.sh`
    projects it after the lists load. Backtest seasons gain the after-final-round point (actual averages and totals;
    `replay_fantasy_season.py --final`), and a backtest panel's Next game is his first game after the board's round
    (stored backtest estimate + what he scored; `/api/fantasy/player?round=`). Spec 4 built below
- Fantasy availability (spec 4, built 2026-12-17 on `fantasy-polish`; `docs/superpowers/specs/2026-12-16-fantasy-availability-design.md`):
  - AFL.com.au injury list: `fetch_injury_list.R` (live; `--backfill 2020` from the Wayback Machine, throttled) ->
    `raw_afl_injury_list` -> `load_injury_list.py` -> `injury_reports`. There are 152 snapshots for 2020–2026, with
    returns parsed into test/tbc/weeks/season.
  - An empirical table (fit 2020–2023, tested once on 2024–2026: log loss 0.442 -> 0.299 on listed games) sets a
    listed player's chance for the games his estimate covers. A list over 10 days old is ignored.
  - Chance of playing gains pre-season terms (design "v2"): pre-season log loss 0.590 -> 0.566. First games are
    calibrated (e.g. missed the last game: 54% predicted vs 56% actual; was 29%).
  - Season simulation gains a per-player availability offset, tau 2.0 (mean-preserving; 2.5 since spec 5).
  - Replay look 2 (2022–2026): total coverage 53.8% -> 80.1% (pre-season 37.6% -> 78.7%), games MAE 2.418 vs naive
    2.428. Averages unchanged.
  - In-season DPP/TPP position updates for 2022–2026 come from the AFL.com.au articles (`updates` map in
    `fetch_fantasy_position_lists.R`; add each new update by hand), effective from the round after.
  - The AFL Fantasy file is treated as dead: its step is commented out in `update_round.sh`.
  - New `update_injuries.sh` (Wednesday ~6pm AWST).
  - Page: "Inj" tags, a panel injury line, and "Inj" in the round strip.
  - Per-game range widening stays a separate job
  - API additions: `/api/fantasy/round` gains fixtures + team; `next_game` gains `start_time`/`opponent`/`expected_tog`;
    games gain `opponent`. Draft mode since built (below)
  - Checks: backend 77 tests; Vitest 328; lint/typecheck clean; Playwright fantasy e2e (desktop + phone). Impeccable finish
    review: fix (7 material) -> fixes -> 2 regressions fixed -> ship
- Fantasy draft mode (`fantasy-draft-mode`; spec `docs/superpowers/specs/2026-12-19-fantasy-draft-mode-design.md`,
  plan `docs/superpowers/plans/2026-12-19-fantasy-draft-mode.md`): live draft-day tool on `/fantasy` (Season view)
  - Runs in the browser: `?draft=1` makes the page fetch the whole board (all positions) and render the client
    `DraftBoard` (`components/draft/`); pure logic in `frontend/lib/draft/` (vorp, pool, team, state, storage, csv,
    csv-import, csv-export). State per season in localStorage `btp-fantasy-draft-<season>` (ordered pick log with names,
    settings, your rankings; versioned): no accounts, no backend writes. With `draft` absent the page is unchanged
  - Rows: Taken / Draft buttons; taken hidden (Show taken (n): struck through in place, unranked); Undo, Clear draft.
    VORP and tiers recompute on the remaining pool (taken and drafted players use league slots first, in pick order);
    VORP basis (a league setting in and out of draft mode, `basis=game` in the URL and the API's `/api/fantasy/players`
    `basis` param): Per round (avg x games / rounds left, default) | Per game played (avg; explained on `/about/fantasy`). Sorts Avg / Total / VORP / last season's average only
  - My team: position chips per slot, bench under an INT rule (own chips); slots placed automatically (maximum starter fill), pin to any slot his positions allow (swap with a
    pinned occupant), Remove (un-draft any pick), needs, best available per open slot ("Best DEF" ink chip, never fluoro: it's VORP arithmetic,
    not a model call), Over, drafted players no longer on the board listed by name. Sticky column from 1440px,
    a strip above the board below that; phones fold the draft bar into "Draft settings"
  - Your rankings (draft mode only): chooser on first entry (Model rankings / My list, or "Make a pre-draft list" / Imported CSV (name) / Import a CSV). CSV `player` + `avg`
    (aliases `name`, `average`), optional `team`/`club` (fan names and codes) and `games` (games left; else the model's);
    names normalised, same-name split by team, "did you mean" suggestions, bad rows skipped and listed. Missing players:
    Fill from model | Leave out (left-out picks still use slots). Imported `avg` = average for the rest of the season
    (Export's `avg` is the season projection; the same pre-season, when import is used; decided 2026-12-19)
  - FLEX (flex/utility, developer request 2026-12-19): league setting `flex` (0–4, default 0; `flex` in the URL and the API),
    a starter slot any player with a position can fill; no player has FLEX as a position. Fill order: a slot at his own
    position, else an open FLEX, else bench, else over. Replacement and VORP stay per real position (FLEX only changes
    how many are rostered). Chip `--pos-flex` #d4d4d4 (slot chip only); "Best FLEX" = highest VORP at his best position
  - Export CSV: always; exactly the board shown (`rank, player, team, positions, avg, games, total, vorp, tier`, plus
    `status` in draft mode). Outside draft mode a route handler `app/fantasy/export/route.ts` (`/fantasy/export?...`)
  - **VORP exists twice** (`backend/app/fantasy.py::vorp` and `frontend/lib/draft/vorp.ts`), kept identical by
    `backend/tests/fixtures/vorp_cases.json` (run by pytest and Vitest). After changing the Python, port the change and
    regenerate: `cd backend && PYTHONPATH=. python tests/fixtures/make_vorp_cases.py`
  - League settings call the bench INT (interchange). About pages get `word-spacing: 0.08em` (Archivo's space is
    narrow); JSX drops the space after `</strong>` when the following text holds an entity (`&apos;`), so write
    `</strong>{" "}word` (`e2e/about-text.spec.ts` checks every About page)
  - Checks: backend 101 tests; Vitest 472; lint/typecheck clean; Playwright `fantasy-draft` + `fantasy` (desktop + phone).
    Impeccable design pass + finish review (fix, 3 material) -> fixed; `DESIGN.md` gained a Draft Mode section
  - Row buttons 24px, under the club chip (developer's call). A sample import file: `sample-rankings-2027.csv` (repo root,
    gitignored). Open (developer to decide): 1024–1279px board scrolls the Next game column; whether
    the Draft mode switch reads as "on"; row header accessible name includes the button text; no cross-tab sync (last
    write wins); the open player panel shows the server's VORP, not the draft pool's
- Fantasy pre-draft list (`fantasy-pre-draft-list`; spec `docs/superpowers/specs/2026-12-24-fantasy-pre-draft-list-design.md`, plan
  `docs/superpowers/plans/2026-12-24-fantasy-pre-draft-list.md`): `/fantasy/list`, the user's own order of every board player. Runs in the
  browser: always the latest season (no season select); localStorage `btp-fantasy-list-<season>` (one list per season), `btp-fantasy-adp-platform` and `btp-fantasy-list-show`; no backend writes. Import CSV (`lib/list/csv-import.ts`, `importList`): the list's own export or any CSV with a player column, row order, a tier break where `tier` goes up, names matched as draft import (club splits shared names), unplaceable rows skipped with a reason, board players missing from the file appended as New; confirm, undoable. Column sort (`lib/list/sort.ts`): Avg/Games/Total/VORP/last avg/ADP heads sort the view only (desc first, ADP asc; third click back to the list), drag and tiers off while sorted; "Use this order" copies it into the list (confirm, undoable). Draws the top 200 players by default (Show: Top 200 to Top 700 in steps of 100, or All; a search shows every match; typing a rank past the limit draws enough to show him): every drawn row is a drag target, and the first grab with all ~790 took ~1.2 s on the dev server (200: ~0.25 s, all: ~0.8 s after splitting each row into a thin sortable wrapper and memoised cells). Edge auto-scroll acceleration 15 (1.5x dnd-kit's default 10; 30 and 20 felt too fast). Rows tint on hover (5% ink over the ground) and show hot, cold and "+ Tier" only when hovered or focused. Drag (dnd-kit,
  exact pins: mouse, 200 ms touch hold, keyboard), type a rank, tier breaks, Start from (model / last season / market rank, the mock draft's `market_rank` / ADP), Undo, Export CSV; pure logic in
  `frontend/lib/list/`
  - Draft mode gains source `list`: Rankings reads Model | My list | Imported (the old "yours" CSV; the bar's action link is "Import CSV"); no
    "Sorted by My list" chip, an "Edit list" link sits beside the switch (folds into Draft settings on phones); order, tiers and best available
    follow the list (`bestByOrder`), the numbers (avg, VORP) stay the model's; tier numbers keep the list's own when a tier is wholly taken
  - ADP: table `fantasy_adp` (empty until platforms publish); the latest `as_of` per platform is served as `adp` on `/api/fantasy/players`.
    `ADP_PLATFORMS` exists twice (`backend/app/fantasy.py`, `frontend/lib/adp.ts`: AFL Fantasy, Keeper Fantasy, Slyder Fantasy); another platform = one line each side (the ADP select, Start from, the CSV's `adp_<id>` columns and the API's `adp` keys follow)
  - Hot / cold (`tip-experiments`, 2027-01-01): `mark` on a list entry (`hot` | `cold`; `lib/list/marks.ts`), the user's note only: never changes order, tiers or figures; shown in draft mode from My list; kept by Start from; last CSV column
    `mark` (an import without that column keeps the marks). Touch screens have no hover column: hold (300 ms) and let go opens `components/list/player-sheet.tsx` (`use-hold.ts`; hold and move still drags; dnd-kit swallows clicks for 50 ms after
    a lift). Proj avg now comes before Pos rank and shows without sideways scrolling from 360px wide (not with Byes on). Not built by agreement: a hot/cold filter, marks in the mock draft
  - Checks: backend 120 tests; Vitest 603; lint/typecheck clean; Playwright `fantasy-list` + `fantasy-draft` + `fantasy` (desktop + phone) pass.
    Impeccable design pass + finish review (fix) -> fixes; `DESIGN.md` gained a Pre-draft List section; `/about/fantasy#pre-draft-list`
- Fantasy mock draft (`fantasy-mock-draft`, 2026-12-29; spec `docs/superpowers/specs/2026-12-29-fantasy-mock-draft-design.md`, plan
  `docs/superpowers/plans/2026-12-29-fantasy-mock-draft.md`): setup at `/fantasy/mock-draft`, the draft itself at `/draft-room` (own tab, same tab on phones; no site
  header or footer, `components/site-chrome.tsx`; `noindex`). Snake draft against computer teams, all in the browser (`frontend/lib/mock/`, pure; `components/mock/`)
  - Market order (`market_rank` on `/api/fantasy/players`, `backend/app/market.py`): two outside lists (`source1`, `source2`) count equally for 80%, our projected average for 20% (`OUR_WEIGHT`); ours is left out
    for a player it places more than 30% (and 10 places) from the outside rank (developer's call: Petracca, ours 158th, theirs 89th; he averaged 93 in his first 12 games of 2026, 63 in his last 8 as his centre bounces halved).
    Only the blended place is ever served or shown, never a source's own rank or figure; never anyone's paid projections; no Tasmania players. With no lists loaded it is our
    average alone. Once `fantasy_adp` has a platform's ADP, setup offers it as the order. Loaded by hand (`load_market_ranks.py`, files in `data_pipeline/data/market/`, gitignored)
  - Computer teams: each gets its own opinion of every player before pick 1 (spread 1 + 0.2 x rank, position lean up to 8%), then takes the best left that still lets it fill every
    starter; `BENCH_EARLY` 1.25 and `SPARE_RUCK` 1.35 keep the interchange varied (DEF, MID, FWD; a spare ruck is rare). Seeded, so a draft replays the same
  - `npm run mock:check` simulates drafts on the real order (needs the API running; 9 checks): 10 and 18 teams, 12 rounds: the top 10 always gone in two rounds, median pick 3 places from the
    market, spare rucks 2.2% / 2.0% of the interchange; 6 teams 82% / 4 / 8.4%; INT 8 19% spare rucks; no side short of a starter, no two drafts the same
  - Saved in localStorage: `btp-mock-draft-<season>`, `btp-mock-draft-setup`, `btp-mock-draft-owner` (one tab holds the draft; any other is read-only until it takes over)
  - Players with two or three positions play the most valuable one unless moved (`positionValue` in `lib/mock/view.ts`: the position whose best player left after every team's starters is worst; FLEX and INT
    left out, or the positions tie; fixed for a draft): FWD before DEF before MID in all 28 leagues tried. Sets the board's colours, My team and every team's results
  - No RUC slot: computer teams use FLEX on a ruck, and a team's first ruck isn't a spare (rucks in the market's top 60 went 15.4 places late in a 16-team FLEX-only league, now 1.2; `mock:check` "no ruck slot", limit 10).
    With a RUC slot they still never use FLEX on one
  - Room: `pins` in the saved draft = slots the user chose for his own players (`lib/mock/pins.ts`, Move in My team; the results keep them when it costs no points); picks numbered round.pick (2.8) or overall (#18), switched in the band (`numbers` in the saved setup), at the lower right of every square (name, positions, club code from the top); the band's controls are icons; a History tab lists the picks, latest first; an arrow slides the player list shut; column heads sort; colour switch; an ADP column appears once `fantasy_adp` has figures. One draft is kept per season: starting another replaces it; setup can delete it ("Delete draft", asks first) and picks the player list's opening order (`sort`: market, pre-draft list, projected average, VORP)
  - A new draft opens with the siren and holds the first pick until it is over (`SIREN_MS` 3600, sound on or off; Pause stops it and Resume starts it again, Skip to my pick ends it). Sounds (`lib/mock/sound.ts`: Web Audio, plus the recorded siren `public/sounds/siren.mp3`; `sound` in the saved setup, on by default, switched in the band)
  - Market lists are data, not code: a deploy never carries them. Load each new copy locally **and** on live (`./prod.sh run python data_pipeline/load_market_ranks.py ...`); an empty table silently falls back to our own order
  - Results: league table by best starting side on our own projections, by position, best value and reaches, any team, CSV; no letter grades (developer's call)
  - Checks: data_pipeline 777 tests; backend 215; Vitest 781; lint/typecheck clean; `mock:check` 9; Playwright mock-draft, about-text, fantasy, fantasy-draft, fantasy-list 49 passed, 3 skipped (desktop + phone). `DESIGN.md` gained a Mock Draft section; `/about/fantasy#mock-draft`
  - Next: a difficulty setting (constants in `lib/mock/opinions.ts`), an ADP fetcher once a platform publishes one
- Fantasy pre-season review (2026-12-22): the Season rankings gain a last season's average column (`2026 avg`; board rows
  `last_season_avg`, `last_season_games`, home-and-away at any club), sortable on the page (`sort=last`; the API gets
  the default order, as games and next) and in the CSV export (`last_avg`, after `avg`). Spec 5 built (`fantasy-improvements-2`):
  `docs/superpowers/specs/2026-12-22-fantasy-preseason-design.md` (development adjustment by age x established, established
  = 10+ games over the last two seasons, off-season form weighted by a straight line in age; ramp-up by club games missed)
  - Development adjustment fitted but NOT adopted (G 3, ridge 0; gate vs the age curve: early −0.034 SE 0.027, late −0.018
    SE 0.016; it learned ≤21 established +6.6%, ≤21 fringe −15%, 30–31/32+ established −4 to −6%, late-form weight about
    −0.16 against the per-game model); the age curve stays (refitted b1 0.0037, b2 −0.00148; b1 0.0025, b2 −0.00129
    since the retrained models of 2026-12-28)
  - Ramp-up adopted (`fit_fantasy_ramp.py`, fit 2015–2018, gate 2019/2021: MAE diff −0.193, SE 0.026): first game of the
    season ×0.967, short break (after a bye, or 1–2 club games missed) ×0.979, first game back after 3+ missed ×0.971,
    second game back ×0.971, 3rd–5th games back none. Availability tau 2.0 -> 2.5 (look 3 pre-season total coverage 82%); sigma 0.12
  - Replay 2022–2026 look 3: pre-season rest-of-season average MAE 10.65 (naive 11.03; look 2 10.88), all points 9.74 (naive
    10.30; look 2 9.90), total coverage 82.8%, pre-season rank corr 0.76, top-50 overlap 32.2; pre-season ≤21 established bias
    +3.6 (still under-projected), top-10 by projection −5.2 (SE 1.3). Per-game backtest re-seeded with the ramp-up (look 3):
    MAE 16.53 / 16.44 / 16.50 / 16.49 / 16.32 for 2022–2026 (about 16.46; was 16.49). Live 2027 pre-season: 10 players at
    100+; Murphy Reid 69.5, Max Gawn 94.7, Nick Daicos 104.3
  - Addendum (2026-12-23): per-game ranges calibrated (`fit_fantasy_ranges.py`, `fantasy/ranges.py`): p10/p50/p90 =
    expected + that percentile of 2015–2021 out-of-fold errors by expected-score band (<40, 40–50, ..., 100+; ramp
    applied). The simulated ranges widened in proportion to the score; real errors don't (backtest 73% inside at 40–60,
    83% at 100+). Check (fit 2015–2018, 2019/2021; set beforehand: 78–82% overall, every 1,000+ band 75–85%): 79.9%,
    adopted. Per-game holdout look 4: coverage 75.7% -> 80.1% (79.6–83.5% per band); point predictions unchanged.
    Every player in a band now gets the same range width. Season sims still use the simulated `score_sd`
  - Tried and not adopted (2026-12-23, tested on 2015–2021 only): age curve flat for established under-25s (pre-season
    diff −0.035, SE 0.021, z −1.7 under the project's per-row convention; z −3.3 only when weighted by games and
    clustered by player; helps at every stage, bias +2.3 -> +1.1): re-check after 2027. A longer TOG window early in a
    season (`tog_long` half-life 16 + early-season gap): first-3-games MAE +0.008 (worse); a late TOG dip carries over
  - Projection vs 2026 average (replay 2022–2026): breakouts at 24+ fall further than projected (−5.7 vs −2.5), under-24
    breakouts and hot finishes hold (model right); 24+ hot finishes fade (+1.9 projected, −1.4 actual): a possible fix
- Fantasy between-season correction (`backlog-implementation-2`, 2026-12-28; spec `docs/superpowers/specs/2026-12-28-fantasy-between-season-design.md`, plan
  `docs/superpowers/plans/2026-12-28-fantasy-between-season.md`): tried, **not adopted**; the age curve stays and it changed no projection. Idea: pre-season projections lean on
  a player's last few games (Neale 2026 average 102, 2027 projection 83), so move them towards last season's average, the two seasons before it, level and age
  (`fantasy_projection/between.py`, `Calibration.between` None; report `data/fantasy_between_report.json`; needs 10+ games last season)
  - Fit 2015–2018, gate 2019–2021 vs the age curve (SE clustered by player): pre-season to R6 MAE −0.011 (SE 0.050) -> FAIL (needed 2 SE); R7+ −0.061 (SE 0.038);
    pre-season top 20 2.2 points less over-projected (SE 1.2). Fade 12 games. Weight on (last season's average − projection) 0.14 (SE 0.05), against 0.35 (0.06) in a
    regression on the 2022–2026 replay
  - Elite veterans don't decline more slowly: term −0.4 points a year after 28 for 95+ averages (SE 0.4, 54 players), dropped; 95+ in three straight seasons and 30+ the
    next: −9.2 the next season to 2021 (27), −10.0 in 2022–2026 (17). Gawn and Zorko are exceptions
  - Caveat: the replay's per-game model is trained on 2012–2021, so the fit and gate seasons (this, the age curve, the development adjustment) are in-sample for it and 2022–2026
    aren't
  - Re-test 2026-12-29 (spec and plan `2026-12-29-fantasy-between-season-retest`; `fit_fantasy_between.py`, run once, `data/fantasy_between_retest.json`): the per-game model, age
    curve and coefficients for each season 2018–2026 trained only on earlier seasons, three parts one at a time, four pass marks each -> **none kept, no projection changed**.
    Pre-season to R6 MAE / R7+ MAE / change in the pre-season top 20's over-projection (points):
    - Last season's average: −0.014 (SE 0.005) / −0.010 (0.004) / +0.27 (0.24): real but tiny (weight 0.05–0.10), failed the top-20 mark
    - Two seasons before: −0.002 (0.008) / −0.011 (0.005) / +0.30 (0.14): failed two marks
    - Under-24s: −0.048 (0.026, z −1.87, needed 2) / −0.013 (0.017) / −1.07 (0.23): the near miss. It raises under-24s and lowers everyone else a little; re-check after 2027
    - Players 30+ who averaged 90+ (110 player-seasons) are over-projected by 2.0 pre-season, not under-projected: the model isn't too harsh on them as a group
    - The replay's caveat above didn't hide a useful correction. 2018–2026 are now all used: any further test needs 2027
- Fantasy projection level, chance of playing, chance of 100+ (`fantasy-projection-level`, 2026-12-31; spec `docs/superpowers/specs/2026-12-30-fantasy-projection-level-design.md`, plan
  `docs/superpowers/plans/2026-12-30-fantasy-projection-level.md`): why so few players are projected at 100+ (8 for 2027 against 21-30 a year), and what could be done
  - Most of the cut is right: after a 100+ season (242 cases, 2018-2026) players averaged 107.4, were projected 101.2 and scored 101.1. Players with several 100+ seasons don't hold up better, so no star rule
  - 2027 looked 1-2 points low for regulars (league average 64.3 projected, 65.5-67.1 actual; 65.2 since the season model below). Cause: the age curve (-1.4) and ramp-up (-0.6) only ever cut; in 2021-2026 too much
    projected game time (80.5% against 1,800 / 23 = 78.3%) hid it, and in 2027 the game time is right. Not the five-interchange term
  - Tried, **not adopted** (walk-forward 2018-2026): lifting everyone to last season's league average (`level.py`; pre-season MAE +0.160, SE 0.020); game time that adds up and cuts that average
    zero (+0.047, SE 0.015; `data/fantasy_level_balanced.json`); games under half a player's usual TOG at half weight (`low_minutes.py`; +0.128, SE 0.053). `Calibration.level` / `low_minutes` False.
    Only a 5-point stop in `project_fantasy_season.py` is in use. Past top-200 players, picked by what was known before each season, were
    already projected ~2 too high, so never lift everyone. Check the level after 2027 Round 6
  - Chance of playing "v4" **ADOPTED** (`fit_fantasy_availability.py`, run once; terms chosen on 2013-2021): scoring level, finishing last season on the field, and `fill_places` (one log-odds shift
    per club game so chances add up to 22 / 23 players). 2022-2026: pre-season log loss -0.0063 (SE 0.0011), all rows -0.0050 (SE 0.0007), total games 47,196 vs 47,201 actual. `club_chances` needs every
    listed player of a club game in the frame. "v3" (no shift) had failed: 3.8% too few games
  - Replay look 5 (`REPLAY_LOOKS` 5; seasons now run 4 at a time): games MAE 2.418 -> 2.385 (naive 2.428), averages unchanged (9.575), total coverage 83.3%. Backtest ladder re-seeded (finals chances move 0.4 pp
    on average, max 4.6); backtest tips don't use these chances and are unchanged. Live 2027: 6 of 207 tips flipped, win chances move 1.1 pp on average
  - `p_avg_100` (runs averaging 100+ among runs with 10+ games): "100+ %" on the Season rankings (sort `hundred`, hidden when a board has none), `chance_100` in the CSV. Replay check: 132 expected,
    127 actual, bands within 10 points. `/about/fantasy#hundred`
- Fantasy season model (`fantasy-projection-level`, 2026-12-31; spec `docs/superpowers/specs/2026-12-31-fantasy-season-model-design.md`): **ADOPTED**, the first change to season averages that clearly
  worked. `fantasy_projection/season_model.py`: a ridge from a player's last 3 seasons (measured against the league average, low-minutes games left out, age, role) to his next season's average, fitted at
  run time on earlier seasons only (no model file), blended with the per-game model's average by `SeasonBlend` (`calibration.adjustment`, `Calibration.season_model`)
  - Share 0.4 x 2 / (2 + his games this season), rising to 0.7 between projections of 80 and 100 (`STAR_WEIGHT`). Tips and the ladder don't use it; next-game projections take half (`NEXT_SHARE`, below)
  - Designed on 2018-2021, scored once on 2022-2026 (`fit_fantasy_season_model.py`, run once): pre-season MAE -0.169 (SE 0.027), top 200 -0.316 (SE 0.056), better in all five seasons; in-season -0.012 (SE 0.011)
  - Star share (developer's request, a second look): top 50 -0.048 (SE 0.068), 3 of 5 seasons, top-20 over-projection 1.83 -> 1.36. Weak evidence: re-check after 2027
  - Replay look 6 (`REPLAY_LOOKS` 6, ~6 min): pre-season average MAE 10.40 -> 10.21, all points 9.554, rank corr 0.78, top-50 overlap 32.8 -> 31.6; chance of 100+ 121 expected, 127 actual (PASS)
  - 2027 (approved 2026-12-30): Sheezel 113.5, Smith 110.7, Daicos 107.9, Wanganeen-Milera 90.0 -> 102.5; 10 players at 100+, chances add up to 22. Last year's 100+ players cut by 7.0 (was 9.0; the usual real drop is ~6).
    The developer finds it much closer but not perfect: revisit
- Fantasy average noise (`fantasy-average-noise`, 2027-01-01): live and local boards differed by up to 1.1 points for GWS, Geelong and Gold Coast players. `expected_season_avg` was the mean of 2,000 simulated seasons with
  random scores (noise about 0.25 points a player), and the draws followed the players' order, which follows the database's sorting (local `C.UTF-8`: GWS before Geelong; live sorts it after Gold Coast). Now each simulated game counts at its
  expected score for the average (noise 0.01; ranges and 100+ % still use the random scores), and `summarise` simulates players in id order. Not a model change (no replay look): games, totals and rest-of-season averages are
  identical; season average MAE pre-season 9.452 -> 9.450, top 50 8.496 -> 8.455. Live 2027: 9 players at 100+ (Sheezel 113.2, Rowell 99.8). Anything simulated should be drawn in an order the code sets, not the database's
- Fantasy role changes and next-game share (`fantasy-projection-level`, 2026-12-31; spec `docs/superpowers/specs/2026-12-31-fantasy-role-changes-design.md`)
  - Only 10 players at 100+ for 2027 (12-17 on past boards) is not a fault: 2026 had 21 real 100+ averages (10+ games) against 24-30 in 2021-2025, and a board has about 0.54 as many as the season before
  - Players leaving and joining (work vacated less work arrived, by club): tried for season averages, **not adopted**. Midfielders showed it on 2015-2021 (vacated +20 points per full clearance share, SE 5.6; arrivals only hurt
    those under 75) but it made 2022-2026 worse (players moved 1+: MAE +0.36, SE 0.16), and centre bounce shares showed nothing. Kick-ins nothing. Rucks a near miss, leave one season out 2015-2026: slope 1.17 (SE 0.62), MAE of the
    103 moved -0.25 (SE 0.15): re-check after 2027. It would have taken 2.3 off Marshall at Geelong (Blicavs, S. De Koning, Neale, Edwards there) and added 2.4 to T. De Koning. The next-game model already allows for who is named
  - Next-game projections take `NEXT_SHARE` 0.5 of the season model's move (`season_model.next_game_shift`, live rows only, stats scaled so the working adds up; `project_fantasy.py` now also builds the season inputs, ~10 s,
    `fantasy_projection/live.py`). The test chose 0.25 (2018, 2019, 2021) and it passed; the developer chose 0.5 on 2026-12-31 after seeing both. At 0.5, 2022-2026 rounds 0-6 MAE -0.0149 (SE 0.0057; better in 4 of 5 seasons), later +0.0008 (0.0018), 90+ -0.038 (0.022); the older seasons +0.003 (0.009). Re-check after 2027
  - Leaving last season's low-minutes games out of a player's first 1-3 next-game projections (Wanganeen-Milera): **not adopted**, stopped on 2018, 2019, 2021 (409 games, MAE +0.003 to +0.038; these players were already
    projected 1.1 too high); 2022-2026 not scored. A higher `NEXT_SHARE` isn't better either: over the eight seasons rounds 0-6 give -0.008 at 0.5, -0.006 at 0.75, 0.000 at 1.0
- Fantasy teammates in and out (`backlog-implementation-2`, 2026-12-28; specs `2026-12-28-fantasy-teammate-absences-design.md`, `2026-12-28-fantasy-ruck-changes-design.md`, plans of
  the same names): the next-game model knows who inherits work. `fantasy/absences.py`: a player's recent share (hitouts, clearances) rescaled by who is named (`named_weight` from
  `roster.py`: 1 a player, an extended squad's INT names share 5 places, 0 an emergency; missing = neutral). Parts in use are stored with the model (`FeatureSettings.parts`)
  - Parts tested in order on 2019/2021 (`fit_fantasy_absences.py`, run once, `data/fantasy_absences.json`): ruck −0.017 (SE 0.009) not kept, clearance −0.031 (0.006) and
    midfield −0.024 (0.007) **ADOPTED**; holdout look 5 −0.030 (SE 0.005)
  - Ruckmen (25%+ of the team's recent hitouts) have their own TOG and stat models with the ruck part (`FantasyModel.ruck`; `fit_fantasy_ruck.py`, run once, `data/fantasy_ruck.json`):
    holdout look 6, 2,838 games, MAE 17.60 -> 17.23 (−0.377, SE 0.065) -> **ADOPTED**. Bias left: partner out +4.6 (was +11.1), partner back in −4.0 (was −8.4)
  - Per-game backtest after the ramp-up 16.46 -> 16.41; season replay look 4: rest-of-season average MAE 9.74 -> 9.58 (pre-season 10.39), top-50 overlap 33.0
  - The season rankings use the retrained model but are neutral on who is in or out, and never use the ruckmen's set (e.g. Briggs joining Nankervis in 2027 isn't in their season
    averages)
  - Season rankings, teammates weighted by chance of playing: measured 2026-12-29 on 2015–2018 only (per-game models trained on earlier seasons), **not pursued** (nothing built, no gate or
    holdout look used). Midfielders: all points MAE +0.043 (SE 0.015), pre-season +0.158 (0.032), worse; centred on the league mean, share of the move that was real −0.20 (SE 0.28).
    Ruckmen (~25 a season): a plain sum overstates rivals (clubs rarely name two main rucks); supply fitted on lineups 0.595 + 0.283 × others + 0.432 × own, share real 0.62 (SE 0.34), scaled by it
    MAE −0.032 (SE 0.043). Briggs with Nankervis 2027: the fitted version would take 1.4 and 2.8 points off. The next-game model does allow for it.
    Re-check rucks after 2027: clubs whose second ruck took 25%+ of the ruck contests were 24% / 26% of club games in 2024 / 2025 but 51% in 2026 (55% in 2022), two main rucks named together
    9% / 11% -> 26%, main rucks' average 90.2 -> 82.2 (developer: centre ball-up rule change before 2026), so 2015–2018 may understate it
  - `HOLDOUT_LOOKS` 6, `REPLAY_LOOKS` 4, `WET_LOOKS` 3. Old model files still load and predict the same; the old code can't use the new files (deploy code before uploading models)
- This round's Players table (`general-refinements`, 2026-12-30): Player, Pos, Proj (2 dp), Opp, DvP, season avg, L5, L3, L1, L3 v Opp, L3 Venue, range. `/api/fantasy/round` games gain `form` (scores
  before that game: home-and-away, 2012 on, any club) and `dvp` (`match_ups` in `backend/app/dvp.py`: the DvP page's season figure, from games before the round only; this season's from Round 2, last season's up to Round 1, `dvp_season`;
  `dvp_rounds` = rounds behind it, with a "noisy" note under 5, `DVP_SETTLED`: 2021–2026 correlation with the rest of the season 0.14 / 0.22 / 0.30 / 0.34 / 0.34 / 0.37 after 1–6 rounds, last season's about 0.35–0.4; of his AFL Fantasy positions, the line he played most in his last 5 games). Descriptive only: no projection uses them
- Club chips and colours (`general-refinements`, 2026-12-30): every club chip has a guernsey tag beside its code (`frontend/lib/guernsey.ts`, drawn by `components/club-swatch.tsx`: `ClubSwatch`, `ClubChip`; one CSS rule per club from the
  root layout, so long lists gain no elements), in the club's own colours, never the clash colour. Club colours in `lib/teams.ts` are the developer's list (`colour`, `clash`, `third`). `readableTextOn` picks white from 4:1 up (Port Adelaide 4.0, St Kilda 4.4). A new
  club needs a drawing there, or its chip is plain. The tips' bars (`TeamFields`: home, Brownlow games, fantasy By game) wear the same guernsey as a 32px cap at each outer end (24px until `general-refinements-2`; emblems drawn narrower there so they keep their shape), left off a field under 38px wide
- Lost clicks fixed (2026-12-30): `TopScrollbar` (seven tables) made room for its bar only once the page's code ran, so /brownlow's sheet dropped 25px just after it was drawn, on load and on every round change; a click under way then was lost
  (not a hydration delay, as first thought). Its 18px strip is now always there. Don't let anything appear above a table after load; `e2e/brownlow.spec.ts` checks the sheet never moves. Links to a game (`#game-…`) opened, refreshed or shared
  never scrolled to it, as the page is streamed and the game arrives after the browser looks: `components/scroll-to-hash.tsx` does it. Any streamed page with `#` links into its content needs it
- Changelog (`general-refinements`, 2026-12-30): `/about/changelog`, a static page from `frontend/lib/changelog.ts` (New Feature | Model only, developer's call; newest first, dated by the day merged to `main`).
  Written by hand, never automatic: **after every change, check whether it needs an entry, and add one in the same piece of work for every new feature or model change** (not small improvements, fixes or ideas tested and left out): plain English, a model change with its measured effect; never the names behind `source1` / `source2`
- Support page (2026-12-30): `/about/support`, linked in the footer; the button goes to `KOFI_URL` in `frontend/lib/site.ts` (https://ko-fi.com/behindtheposts)
- Selects (`Select` in `components/round-picker.tsx`): a choice made before hydration was lost (shown, but no navigation); picked up on mount since 2026-12-30
- With / without (`backlog-implementation-2`, 2026-12-28; spec `docs/superpowers/specs/2026-12-28-fantasy-with-without-design.md`, plan of the same name): `/fantasy/with-without`,
  descriptive only (no projection uses it). Who benefits (default: pick a missing player, every current teammate with and without him) | One player (his games with and without each
  teammate who played for the club this season or last; those off its list tagged "Now GEE" or "Former"). Points, centre bounce, kick-in and ruck shares; a row opens the games without him (latest 20).
  Home-and-away, 2021+, the club the player last played for, from the missing player's first game in the look back; under 50% TOG = missed; 3+ games with, 2+ without.
  Opens with nobody chosen (`club`, then `player`, in the URL); position chips = the latest AFL Fantasy positions from any season (`queries.latest_positions`)
  - Look back (`back` 1 | 2 | 3 | all; default 2 = this season + last). Likely to last = diff x n / (n + K), n = games without, K 100 / 50 / 70 / 100: fitted on 2022–2026 against the games
    the missing player did play (a teammate who simply improved shows a gap too). Share of a gap that is really the absence after 2–3 / 4–6 / 7–12 / 13+ games: points 9 / 16 / 20 / 28%,
    centre bounces 39 / 51 / 61 / 74%, kick-ins 36 / 46 / 58 / 61%; ruck share not measured. An earlier n / (n + 6) without that comparison was about 3x too generous
  - Computed per request (~0.15 s; no table or pipeline step). `backend/app/with_without.py`, `/api/fantasy/with-without`, `/api/fantasy/with-without/players`; `frontend/lib/with-without.ts`,
    `components/with-without-{controls,table}.tsx`; `/about/fantasy#with-without`
- Bye planner (`general-refinements-2`, 2026-12-30; spec `docs/superpowers/specs/2026-12-30-fantasy-bye-planner-design.md`): `/fantasy/byes`, seasons 2022 on. By round (clubs off, how many of the
  top 100 players by projected season average go with them, by position; a row opens the names) and by club. Latest season = latest projection, earlier ones = the pre-season projection. Missing the
  Opening Round isn't a bye; a club playing twice in a round (2025 R24) is noted. Computed per request, no table or pipeline step: `backend/app/byes.py`, `/api/fantasy/byes?season=`,
  `frontend/lib/byes.ts`, `components/byes-table.tsx`, `/about/fantasy#bye-planner`
  - Byes in the draft tools (2026-12-30; spec `docs/superpowers/specs/2026-12-30-fantasy-draft-byes-design.md`): off by default, only byes still to come. Rankings Season and draft mode `?byes=1`
    (not in the export); pre-draft list localStorage `btp-fantasy-list-byes`; mock draft `byes` in the saved setup ("Show byes" in the Player head, "Bye 14 · have 3" on a row). This round has a closed
    "On a bye" section (`components/on-a-bye.tsx`, top 20 off by projected season average, follows the position filter). Mock draft: bye strip over My team, each team's worst bye in the results.
    Pages fetch `/api/fantasy/byes` beside the board and work without it. `lib/byes.ts` (`byesAfter`, `byeLabel`, `playersOff`), `components/bye-tag.tsx`
  - "N short" (`lib/mock/byes.ts` `byeLoads`): starting spots the players not off can't fill (`bestSide`, so dual positions count), less those already open; 0 until the side has as many players as starting spots; a
    ruck with no backup is left out (nearly every side carries one, so it would always be on). Not built by agreement: byes on the pick board, computer teams drafting around byes
  - Pre-draft list "Pos rank" (and the CSV's `pos_rank`) = place at each of his positions by projected season average, not list order (2026-12-30, developer: Max Hall 4th on the list isn't the 4th best MID);
    equal printed averages share it, "MID =8" (`positionRanks` in `lib/list/ranks.ts`)
  - Undo, Import CSV and Export CSV are 40px icon squares on the pre-draft list, draft bar and Rankings (`ICON_ACTION` in `components/segmented.ts`; `aria-label` + `title`). The average column is headed "Proj avg"; CSVs keep `avg` (the import reads it)
  - The Fantasy sub-nav has eight pages, which don't fit a tablet: a section with more than 4 pages now folds below 1024px (was 768px), About included
- Player trends (`fantasy-improvements-2`; spec `docs/superpowers/specs/2026-12-23-fantasy-player-trends-design.md`, plan
  `docs/superpowers/plans/2026-12-23-fantasy-player-trends.md`): `/fantasy/trends` shows who is moving: last N games vs
  season average for points, TOG, CBA share, kick-in share, hitout share (CBAs and kick-ins exist only from 2021). Default
  Biggest movers plus a Points | Role | Stats toggle; pre-season compares last season's final N games with last season's
  average ("How they finished 2026"); "model agrees / doesn't" = the fantasy model's projected average on the trend's side
  of his season average
  - Window test (correlation of last N minus season average with next 5 minus that average; players with 11+ games):
    2015–2021 points 3/5/8 = 0.079/0.088/0.070, TOG 0.103/0.107/0.091; 2021–2023 points 0.073/0.079/0.067, CBA share
    0.409/0.379/0.310, kick-ins 0.358/0.360/0.284. 5 chosen (best for points and TOG; within noise for role). Window 3 passed the gate (z −2.8/−2.8) but by the pre-set rule windows 3 and 8 follow window 5: information only, not a reason to switch windows
  - Persistence: top 20 risers each week by points keep ~9% of the gap over the next 5 games (2015–2021; ~19% in
    2021–2023), fallers bounce back; CBA share risers keep ~50–60%, fallers ~40–55%; kick-ins 30–35% / 40–55%; TOG risers ~40%
  - Round 2 (2026-12-23): listed from a player's 3rd game (`MIN_GAMES = 3`, season TOG ≥ 50%); recent = mean of last
    `min(N, n)` games; season baseline = this season's games plus, while `n < N + 3`, his latest `N + 3 − n` games of
    last season (`prior_games`; page notes "most meaningful once about 8 games"). Missed the club's last game stays
    listed ("Last played Round 7": `last_round`, `games_missed`). Share gap SDs (CBA, kick-in, hitout) use only rows where
    `max(season, recent) > 0.05`. Gaps shown as "Change (% points)" (37% → 64% is +27)
  - Lasting-impact model (Ridge on the gaps, development 2021–2023, walk-forward folds 2022, 2023; gate on window 5 vs
    "nothing changes" and "a share of the points gap"; SE clustered by player-season): round 1 (from the N+3rd game)
    FAILED (z −1.6 / −2.4). Round 2 re-run: alpha 100, 12,419 rows, 984 player-seasons; vs nothing changes −0.236 (SE
    0.081, z −2.91), vs points gap −0.169 (SE 0.069, z −2.47) -> PASS. Holdout look 1 (2024–2026, 19,605 rows): MAE
    9.598 vs 9.897 / 9.900, z −5.27 / −6.73, windows 3 and 8 also pass; top-20 risers +10.0 vs +4.8 for the
    points-gap pick -> **ADOPTED**, `TRENDS_HOLDOUT_LOOKS = 1`. Biggest movers ranks by `impact` in-season (size of
    change pre-season). The impact includes regression toward typical scoring (mostly mid-season), so a mover is listed
    only if its first driver is ≥ `MOVER_MIN_DRIVER` 1.0 point in the list's direction and `games_missed ≤
    MOVER_MAX_MISSED` 1 (Points, Role, Stats show all; 2026 after R12: 104 risers of 374 with positive impact).
    Drivers = slope × gap (zero gap, no driver); `unusual` follows the list's direction when the model is adopted
  - Rows: backtest 2021–2026 every round (pre-season from 2022; 207,632 rows, 71,956 with last-season games in the baseline; 2021–2023 are in-sample), live from
    `update_round.sh` (1,432 live 2027 pre-season). Files: `data_pipeline/trends/{measures,model,rows}.py`,
    `train_trends.py`, `project_trends.py`, `seed_trends_backtest.py`, `db/trends.py`; `backend/app/trends.py`, routes
    `/api/fantasy/trends`, `/api/fantasy/trends/seasons`; frontend `app/fantasy/layout.tsx`, `app/fantasy/trends/{page,loading}.tsx`,
    `components/{sub-nav,fantasy-nav,trends-table,trends-controls}.tsx`, `lib/trends.ts`; table `player_trends`
    (column `window_games`; migrations `20261222100259_player_trends`, `20261222105155_player_trends_recency`); `/about/fantasy#trends`
  - Checks (round 2): data_pipeline 641 tests; backend 111; Vitest 498; lint/typecheck clean; Playwright trends + fantasy +
    about-text 28 passed, 2 skipped. Search box shared with Rankings (`components/player-search.tsx`)
- Fantasy data (`fantasy-role-data`; spec `docs/superpowers/specs/2026-12-24-fantasy-role-data-design.md`, plan
  `docs/superpowers/plans/2026-12-24-fantasy-role-data.md`; built as "Role data", renamed 2026-12-24, `/fantasy/roles`
  redirects in `next.config.ts`): `/fantasy/data` grids (Fantasy points, the default, then CBAs, kick-ins with play-on,
  ruck contests with hitouts (HO% = hitouts ÷ contests; Count cells stack contests over hitouts, as kick-ins over play-ons); 2021+, home-and-away incl. Opening Round; fantasy Count coloured by score 60/80/100, fantasy share =
  his ÷ club's points, bands 4/5/6%, one decimal; All clubs draws the first 200 rows with Show more in steps of 200,
  `limit` in the URL (a club or a search shows everyone): 2.7 MB of HTML in dev, was 9.6 MB for all ~670), one players x rounds grid per stat, share % per cell with a Share | Count
  switch on every stat (kick-ins default to Count, "5/4" = kick-ins/played on; kick-in share = his ÷ club's kick-ins),
  shaded by share red → orange → yellow → green (`--share-1..4` tokens; fixed bands from 2021–2026 data: CBAs 25/50/75%, ruck 15/40/65%, kick-ins 20/35/50%; never fluoro; developer's call 2026-12-24 after
  ink and fluoro washes), fits a 1280px screen without scrolling (32px rounds), default order follows the
  Avg column as shown, club filter or all clubs, search, every head sorts. `/api/fantasy/roles` and
  `/api/fantasy/roles/seasons` (`backend/app/roles.py` shaping; CBA share = attendances ÷ (club total ÷ 4), ruck and kick-in
  share = his ÷ club total; a share is missing, not 0, when the club total is 0 or not recorded). New `player_matches` (and
  `raw_afl_player_stats`) columns `kick_ins_play_on` (real from 2021) and `ruck_contests` (real from 2012; the page shows
  2021+ only, as CBAs and kick-ins start in 2021); not Brownlow features. No new table or pipeline step. The Fantasy sub-nav (Rankings, Fantasy data, Player trends, DPP watch,
  With / without, Pre-draft list, Mock draft, Bye planner) folds below 1024px into one line that opens every page (`components/sub-nav.tsx`, sections with more than 4 pages; no short labels or sideways scroll,
  developer's call 2026-12-28; e2e tests open it with `e2e/fantasy-nav.ts`); `/about/fantasy#fantasy-data`
  - Checks: data_pipeline 692 tests; backend 131; Vitest 625; lint/typecheck clean; Playwright fantasy-roles + trends +
    about-text 24 passed, 2 skipped (desktop + phone; fantasy + fantasy-list also pass after the sub-nav change). Impeccable design pass + finish review (fix, 3 material: "CBAS" title, a key above the grid, phone initials wrapping) -> fixed; `DESIGN.md` gained a Role Data section
- Defence vs position (`backlog-implementation`, 2026-12-27; backlog item 7): `/fantasy/data?stat=dvp`, second in the Stat picker (now a select). Modelled
  on dfsaustralia.com's season-long DvP, with DEF/MID/RUC/FWD from the team sheet instead of its clusters (developer's call: AFL Fantasy
  positions often aren't where a player plays). How players score against each
  club: `diff` = score − the player's usual score (his other games this season, made up to 5 with his latest games of last season, never
  2020's; under 3 games: no diff), and the plain average under Points; games under 50% TOG left out; home-and-away, 2021+; position = the line
  named that game (`player_matches.position`); INT/SUB (~19%) = his last on-field listing, else his next (majority of the last five listings
  tested 2026-12-27: no real gain on CBAs, ruck contests or points); 10%+ of the club's kick-ins that game = DEF whatever the sheet says unless CBA share 35%+ or ruck
  share 30%+ (`game_line`; same cut-offs as DPP watch but per game, not over five: a player with recent kick-ins and none that day doesn't
  look like a defender). All = summary with places
  (Season | Last 5); one position (`pos=`) = clubs x rounds with Avg and Last 5. Colours at ±2 / ±5 on the printed diff, on its own two-sided scale
  (`--below-*` / `--above-*`: red, light red, none, light green, green; not the share steps, where yellow is second highest). Computed per request
  (~0.25 s) from `player_matches`, so it updates with `update_round.sh`: no table, migration or pipeline step.
  `backend/app/dvp.py`, `/api/fantasy/dvp?season=`; `frontend/lib/dvp.ts`, `components/dvp-table.tsx`; `/about/fantasy#defence-vs-position`.
  Descriptive only: no projection uses it
- DPP watch (`backlog-implementation`, 2026-12-27; backlog 7a; "out of position" in the code and API): `/fantasy/dpp-watch`, its own page (it draws conclusions; Fantasy data is raw).
  Players whose role over their last 3, 5 (default) or 8 games (`window`, as Player trends; TOG 50%+, reaching into last season early on) isn't one of their AFL Fantasy positions, in two groups: Targets
  (role usually scores more) and Be careful, by `ROLE_VALUE`: same players in both roles in one season, 2021–2026 (OUT→DEF +2.7 points, INS→DEF −6.3,
  FWD→DEF +3.6, OUT→INS +10.4, FWD→OUT +0.2, RUC→FWD −11.1); a listed MID is compared as the kind he was before the window (`midfield_kind`, `was`;
  developer: Florent, wing to half back). Roles DEF / INS / OUT (inside, outside midfield) / RUC / FWD from the team
  sheet (named there in more than half) and stats (ruck share 30%, CBA share 35%, else kick-in share 10% = DEF whatever the sheet says (developer: Sinclair, named mid while taking
  30–55% of kick-ins), intercepts + spoils − 3 × scoring shots: ≥ 5 DEF, ≤ −1 FWD);
  both = Strong, one = Possible, CBA share 55%+ = Strong whatever the sheet says (`CLEAR_CBA_SHARE`; Sparrow 2026 was named INT: Strong after R4
  on last 3; 8 of 10 such calls right on last 5); left out: injury list in force, and in-season anyone who missed his club's last 3 games
  (`ABSENT_GAMES`, `app/trends.py`; Player trends' API applies both too, every view); outside mid never from stats alone; a sheet the stats contradict isn't called.
  Check: `python data_pipeline/validate_out_of_position.py` (read-only, ~5 s): AFL Fantasy's next DPP update gave the position to 62% of 163 Strong
  and 38% of 233 Possible calls on last 5 (last 3: 57% / 30%; last 8: 66% / 43%; 15 updates 2022–2026; some rules were refined on these); 45% of its
  420 additions were flagged (last 3: 50%, last 8: 30%). Computed per
  request (no table or pipeline step), so in 2027 it follows results and position updates. Seasons 2022+; pre-season = last season's finish
  against the new positions. `backend/app/out_of_position.py`, `/api/fantasy/out-of-position[/seasons]`; `frontend/lib/out-of-position.ts`,
  `components/out-of-position-{controls,table}.tsx`; `/about/fantasy#dpp-watch`
  - A round's board uses the positions in force for the next round, so "After round 5" already has that round's update applied
    (updates came after rounds 5, 11 and 17; 2024's first after 6). Playing as shows the position chip the role would earn, with Inside / Outside beside a MID chip (`ROLE_CHIP`)
  - Possible reason (2026-12-28; `backend/app/role_reasons.py`, `reason` on each watch list player): a teammate who did the job (35% of centre bounces and
    not a ruckman, 30% of ruck contests or 20% of kick-ins over his last 5 games) is out of the club's latest game (injured, left, or not picked; under
    50% TOG counts as missed), and the player's share since is up by 15 / 12 / 10 points on his games with him (3+ with, 2+ without, last 20 games).
    Otherwise "No clear reason in the team list", always for FWD and OUT, and DEF without kick-ins: named-position absences are near coincidence (37% vs 29%).
    Check `python data_pipeline/validate_role_reasons.py` (read-only, ~6 s): share up when a holder went out vs a non-holder: 86/74%, 84/68%, 49/34%; extra once
    he is back vs still out: centre bounces +27/+30, ruck +10/+27, kick-ins +11/+21 points. Reasons given to 59% of INS, 37% of RUC, 13% of DEF calls
  - Swaps (2026-12-28; `swap` beside `reason`): a teammate who went the other way (club's last 5 games vs the 10 before; 3+ and 4+ games), for new INS and
    DEF roles only: 17% / 20% of flagged players vs 8% / 8% for the same moves at other clubs (FWD 8/10, RUC 0/2: chance, not shown); never to or from OUT.
    25 player-seasons 2022–2026 (Greene–O'Halloran, Wanganeen-Milera–Windhager, Baker–Hough, Sheezel–Powell)
  - Position updates view (2026-12-28; `?view=updates`): every position AFL Fantasy added in a season, by update, beside our call: Strong / Possible
    (on the board just before the update), Earlier (only on a board since the previous update; its own label, not a hit, developer's call), Not flagged,
    or Not counted (no AFL Fantasy position on record before: 7 players 2022–2026); plus how many other calls weren't given the position. Last 5, 2026: 42 of 95
    flagged, 12 earlier, 42 other calls. Flagged players also get the possible reason, as at the board that flagged them (Hill 2026: Sinclair). `/api/fantasy/out-of-position/updates?season=&window=` (~0.5 s, no table); `check_update` in
    `out_of_position.py` is shared with the validation script; seasons gain `updates`. `components/position-updates-table.tsx`. Checked 2026-12-28:
    AFL Fantasy makes three updates a season and all 15 of 2022–2026 are held, every article row matched
  - Weak spot: the page's own 24 inside-mid-to-defence calls scored +4 a game afterwards, against −6.3 in the paired comparison (too few to change the rule)
  - Checks (whole branch): backend 192 tests; Vitest 702; lint/typecheck clean; Playwright out-of-position, fantasy-data, trends, about-text (desktop + phone)
- Small changes on the same branch: the tips page's record strip is two rows on phones (3 columns); Rankings is headed "Fantasy rankings"; new ratings-page intro
- Lineup-aware tipping (`tips-experimental`, phase 1; spec `docs/superpowers/specs/2026-12-18-lineup-tipping-design.md`):
  a player's value = shrunk, recency-weighted rating points (from `player_matches`); a lineup's strength vs the team's own
  recent baseline gives a delta; `beta` Elo points per unit shifts each side's Elo before the margin model and probability
  (`lineup_diff`; zero = plain Elo exactly). Next-round games with team sheets use the sheet; other unplayed games use an
  expected lineup (chance-weighted `fantasy_round_projections`). Substitute counts at W_SUB 0.4 (2021–2025 only; **2026 had
  no substitute: 23 full players**). Elo updates are unchanged (phase 2)
  - Settings (`data/lineup_report.json`): metric rating_points, half-life 50, shrink 10, replacement quantile 0.2 (both
    grid edges), baseline half-life 8; replacement 4.7. Live beta 5.495 Elo/unit (0.667 points/unit)
  - CV (validate 2014–2019, 2021; 1,426 games) MAE 28.897 -> 28.327 (−0.570, SE 0.192, z −2.97; the best of a 72-point
    grid, so optimistic), bits 0.1454 -> 0.1541 (+0.0087), tipping 67.7% -> 68.7%. Holdout 2022–2026 (look 1; 1,073 games):
    MAE 25.965 -> 25.692, tipping 70.27% -> 70.83%, bits 0.1805 -> 0.1873. Verdict ADOPT. Tips flip on 8.3% of holdout games
  - Absence effects (full-lineup value, points / Elo): Bontempelli −7.99 / −65.8, Gawn and Naitanui −6.61 / −54.5, Nick
    Daicos −6.51 / −53.6 (list includes retired players)
  - Expected-lineup bias (found on review): expected sides came out about 55 Elo low on average (lineup size 22.4 vs the 23
    the 2026 baseline measured; chance dilution; horizon). Fix A+B: fill an expected lineup to the size the baseline measured,
    and centre expected adjustments on each round's league mean (sheet sides and notes untouched). Live mean adjustment
    −54.7 -> 0.0 per round; home win prob moved at most 0.018; 3 of 207 close tips flipped
  - Stored per prediction: `home_lineup`/`away_lineup` (Elo points), `lineup_source` (sheet / expected / none),
    `lineup_notes` (live and backtest; a club's changes vs its last game, JSON `{team, player, change, elo, since}`).
    Tags: `out` (played the last game, not in this lineup, still on the club's list: elo −β(v−r)), `left` (played the last
    game, not on the club's list this season: −β(v−r)), `back` (in this lineup, not the last game, has played for the club
    before: +β(v−r)), `new` (never played for the club: +β(v−r)), `out_since` (not in the last game or this lineup, played
    ≥ 3 of the club's last 8, still listed: no elo, `since` = his last game's round label, "2026 R25" across seasons).
    Up to 3 elo notes per club (|elo| ≥ 1, largest first) then 2 `out_since`; `left`/list checks skipped when a club has
    no list that season. Values are as of the game (no future information); live uses β, backtest `holdout_beta`; backtest
    probabilities and margins unchanged by adding notes (re-seed checked: max abs diff 0). Counts after re-seed: all 1,073
    backtest and 207 live rows carry notes. `/api/tips` carries them; the Working panel shows "Ins and outs" lines per
    club; `/about` has a short section. `update_round.sh`, `update_lineups.sh` and `update_injuries.sh` re-run
    `predict_round.py` (and `project_brownlow.py` in two); ladder and Brownlow projection read the stored tips
  - Phase 2 (lineup-aware Elo updates: one shared β inside the engine's expected result; `train_elo_lineup.py`) tried
    2026-12-19, **not adopted** (`data/elo_lineup_model.joblib` has `adopted=False`; nothing reads it; phase 1 stays
    live). CV (1,426 games) MAE / tipping / bits: plain 28.897 / 67.74% / 0.1454, phase 1 28.327 / 68.65% / 0.1541,
    phase 2 28.294 / 68.79% / 0.1552; phase 2 vs phase 1 MAE −0.033 (SE 0.120, z −0.27), bits +0.0010 -> CV gate FAIL
    (per-fold β 5, 8, 8, 8, 8, 8, 6). Holdout 2022–2026 (1,073 games, β 5): plain 25.965 / 70.27% / 0.1805, phase 1
    25.692 / 70.83% / 0.1873, phase 2 25.808 / 70.55% / 0.1836 -> FAIL (holdout prefers phase 1). Reading: once the
    tip accounts for lineups, also crediting results for lineups adds nothing measurable. A live refit gave β 5 (unused);
    had it been used, end-2026 ratings would move Port Adelaide +39, Collingwood +17, Footscray +14; Brisbane −24,
    North Melbourne −19, Fremantle −15. Lineup holdout looks = 2: any further lineup holdout use is look 3 (or wait
    for 2027). Alternatives noted for later, now less promising given this result: (a) β plus the constants most likely
    to interact with lineups (`outcome_scale`, `k_early`, `tau`, `carryover`) re-tuned with lineups on (more
    overfit chances, bigger rating change); (b) a full re-run of the two-stage `tune_elo.py` search with lineup-aware
    updates (most compute, most holdout risk). Spec `docs/superpowers/specs/2026-12-19-lineup-elo-design.md`
  - Follow-ups: finals excluded from the baseline (CV only). Ladder sigma check (2026-12-23, one-off): re-simulating the live 2027 pre-season ladder
    with each tip's lineup term removed (the counterfactual dropped it from both the probability, an Elo logistic on the gap without lineups, and the margin, lineup Elo × `MARGIN_SLOPE`) moved finals chances by mean 4.39 pp, max 13.3 pp (GWS −13.3, Brisbane −11.4,
    Melbourne −10.9, West Coast +8.8) against the pre-set threshold (any club ≥ 5 pp or mean ≥ 2 pp): a sigma refit was worth testing.
    Refit done (see Projected ladder, Lineup refit): KEEP SIGMA 110 (the refit, with lineups on, chose larger sigmas, 120–150, and scored no better). Re-running `train_lineup.py` re-scores a holdout that now includes
    newer seasons: bump `HOLDOUT_LOOKS` and treat it as a new look (adoption was decided on look 1)
  - Watch (2027): if the first team sheets name a substitute, sheet sides read about −20 Elo against the 23-player baseline in
    mixed (sheet vs expected) games; check when sheets arrive
  - Run order: `update_round.sh` tips right after `load_player_matches.py` (needs `player_matches`); `predict_round.py` skips lineups
    (plain Elo, `lineup_source` null, no `+lineup` in `model_version`, warning on stderr) if `player_matches` is empty or older than
    the latest match, or if computing them fails. A side with no adjustment has source none; a game is labelled by its adjusted sides
- Cleanup tweaks (`cleanup`, 2026-12-25):
  - Wet weather (This round): `fetch_weather.R` (Open-Meteo, free non-commercial API, User-Agent with
    contact@behindtheposts.au; daily rain + max wind per open-air ground: observed archive for every game day since 2012,
    backfilled once (~2,440 days, pauses for the per-minute limit), forecasts for grounds with a fixture in the next 15
    days; Docklands has a roof: skipped; ground coordinates live in the R script) -> `raw_venue_weather` ->
    `load_weather.py` (`weather/link.py`: observed once the archive has the day, else forecast) -> `fixture_weather`.
    `fit_fantasy_wet.py` (`weather/wet.py`): per-stat multipliers by band (wet 5-15mm, very wet 15mm+ on the day) =
    game totals over their season's average game, fitted 2012-2021 without 2020 (118 wet, 32 very wet games); very wet:
    marks 0.747, tackles 1.222, goals 0.843, handballs 0.904, kicks 1.046. Check (preset z <= -2, clustered by game) on
    the 2022-2026 backtest next-game estimates with observed rain: 5,168 wet player-games in 113 games, MAE 16.096 ->
    15.983 (diff -0.113, SE 0.019, z -6.08), bias -1.56 -> -0.64 -> **ADOPTED** (`data/fantasy_wet.json`, wet look 1).
    Placebo: dry open-air games with the wet multipliers -0.032 (the backtest runs ~1.3 high everywhere), so about
    -0.08 is the rain; a level-only shift on wet games gives -0.074 (the stat mix adds the rest). Earlier the same day
    a scratch analysis had looked at the backtest's wet mark/tackle bias. `adjust_fantasy_weather.py` writes
    `fantasy_estimates.wet_expected_score` (backtest: observed rain; live: forecast, only until first bounce, so a locked
    row keeps its value; cleared if not adopted); the model's `expected_score` is untouched. Re-run it after
    `seed_fantasy_backtest.py` (the re-seed clears the column). `/api/fantasy/round` fixtures gain `weather`, estimates
    `wet_expected_score` (ordered by the score shown). This round: a "Wet · 12mm forecast" tag (drawn rain cloud, ink ring)
    on wet games, the cloud beside the opponent in Players, a one-line key linking to the About section; the tips page
    shows the cloud alone beside the venue (`/api/tips` games gain `weather`); the wet-adjusted score and range are shown (the
    model's in the tooltip; the player panel keeps the model's working). `/about/fantasy#wet-weather` (the page's last section). Tipping: no
    weather (the 2022-2026 backtest showed no tip/bits effect and at most 0.06 MAE from shrinking wet margins)
  - Ladder replays with lineups: `seed_ladder_backtest.py` shifts each checkpoint's remaining games by the lineups expected
    then (the refit's `lineup_checkpoint`: next round = the sides that played, later games = the fantasy replay's chances,
    centred per round, lineup `holdout_beta` 5.626), as the live ladder's tips are; `--no-lineups` gives the plain replay.
    Needs player_matches, the fantasy backtest season rows and `lineup_model.joblib`. Sides: 2,048 sheet, 24,494 expected,
    none without. The refit's leak is fixed (`ladder/lineup_checkpoints.py` `next_round_ids`: sheets only for next-round
    games within `SHEET_WINDOW_DAYS` 6 of the round's first remaining game). Against the plain replay: finals chances move
    2.2 pp on average (pre-season 4.7, max 18.9), expected points 0.9. Calibration evidence is unchanged from ladder look 2
    (lineups +0.0021 log loss vs none, z +0.49: no measurable gain); the point is that replays now match the live ladder.
    The page's line: "Reconstructed: past projections use ratings frozen at each round, with the team selections expected
    at the time."
  - Ladder movement: `/api/ladder` teams carry `rank_change` (places moved since the previous round, + up: the ladder as
    shown vs the same ladder without the latest round's results; null pre-season and until two rounds have results; replays
    compare with the round before). The ladder shows "▲2" / "▼1" beside the rank (`--up` / `--down` arrow, ink count)
  - Bookmakers' record (display only; odds stay out of the model): `fetch_market_tips.R` (Squiggle API source 5 "Punters",
    a consensus of bookmakers' head-to-head odds; User-Agent "Behind the Posts - contact@behindtheposts.au"; default the
    seasons that can still change, `--all` from 2022; a season is replaced only when Squiggle returns tips) ->
    `raw_squiggle_tips` -> `load_market_tips.py` (`market/`: Squiggle names, linked to fixtures by season, club pair either way
    round and nearest local date within 3 days) -> `market_tips`. Both run in `update_round.sh` after the fixture load.
    `/api/tips` games gain `market` (tip, chance, margin, outcome); `/api/accuracy` and its rounds gain `market` (the market's
    metrics on the same scored games it tipped). The record bar's Bookmakers group is hidden until its button is pressed (remembered per browser, localStorage `btp-record-bookmakers`; developer's call 2026-12-26; from 1024px How we measure over the button sit in the bar's last column so a collapsed bar is one line; bits per game is dropped at 640-767 and 1024-1439px (the `wide` breakpoint, 1440px, in globals.css) to make room; opening animates, 300ms); a game where the market tips the
    other club gets a "Bookmakers: GEE 54%" line under its tip; Working shows the market's tip for every game. Our scoring
    of the market matches Squiggle's own exactly. 2022–2026: market 754/1,073 (70.3%), bits 210.6, vs ours 760 (70.8%),
    201.0; it tips the other club on 89 games (8.3%). Squiggle and OddsPortal/OddsHistory/Betfair/AusSportsBetting were
    compared (2026-12-25): only Squiggle is free, has history and allows reuse on a public site
- Attack/defence ratings (`model-tweaks`, experiment, 2026-12-23; spec `docs/superpowers/specs/2026-12-23-offdef-ratings-design.md`,
  plan `docs/superpowers/plans/2026-12-23-offdef-ratings.md`): per-team attack and defence ratings in points (`offdef/`:
  expected score = league average + attack − opponent's defence ± home points; updated from scoring shots + score, variant B
  also inside 50s), blended into Elo + lineups (margin: linear on elo_diff, vai_diff, lineup_diff, od_margin; probability:
  the live gap shifted by the blend's margin change in Elo points, via the baseline's points per Elo). **Not adopted**:
  variant A chosen (B vs A MAE +0.012, SE 0.016); CV (1,426 games) vs Elo + lineups: MAE 28.327 -> 28.296 (−0.031,
  SE 0.058, z −0.53), bits 0.1541 -> 0.1512 -> CV gate FAIL; holdout not scored (no look used; lineup looks stay 2).
  od_margin correlates 0.94 with the baseline margin; on its own (linear margin on od_margin, probability from a fitted margin curve) MAE 28.75, bits 0.1355; bits by phase vs baseline:
  R0–5 +0.002, R6–12 −0.002, R13–18 −0.005, R19+ −0.007 (no help with the mid-season gap); tips flipped 2.7%. Per-fold
  tuning hit no grid edges. `data/offdef_model.joblib` has `adopted=False` (its `blend_beta` is not a lineup beta; baseline coefficients stored for `shifted_prob`); nothing reads it. Design note: shifting the
  gap by γ·od_margin with γ = od coef / elo coef of the blend fit double-counts Elo when the extra input is correlated
  with it (first run: bits 0.066); it worked for lineups only because lineup_diff is nearly independent of Elo
- Tip experiments (`tip-experiments`, 2027-01-01; spec `docs/superpowers/specs/2027-01-01-tip-experiments-design.md`, plan of the same name): list strength, travel and finals against the live
  model (Elo + lineups), run once (`train_tip_experiments.py`, `data/tip_experiments.json`). **Nothing adopted**; holdout not scored (lineup looks stay 2)
  - List strength (each off-season a rating is pulled towards 1500 + gamma x its late-season sides' strength, instead of 1500; `EloEngine(season_starts=)`, unused live): CV MAE -0.000 (SE 0.058), bits
    0.1541 -> 0.1526; Rounds 0-5, its target, no better (+0.104, SE 0.181; bits -0.0129). Every fold chose gamma 8-12 (12 = grid edge in 4 of 7) on past seasons, but it didn't carry over. The new side
    isn't the gap: the lineup adjustment already covers trades and returns
  - `finals_k` {17, 26, 34, 50, 70}: MAE -0.015 (SE 0.021), bits worse; folds disagreed (17 to 50). Keep 34
  - Effects 2002-2021 on plain Elo (pass |z| 2.5): long trip (1,300 km+) on 6 days or less +1.3 points (SE 2.1, 339 games), long trip after another interstate game -3.7 (SE 3.2, 125), home within 6
    days of a long trip -1.5 (SE 2.2, 320), home advantage in finals +0.046 per VAI point (SE 0.041, 172). Too small to measure, not proof of no effect: 2-3 points would be missed
- Predicted scores and margin ranges (`tip-experiments`, 2027-01-01; spec `docs/superpowers/specs/2027-01-01-predicted-scores-design.md`, plan of the same name): each tip shows "By 14 pts · 92–78"; Working adds the
  score and "8 times in 10 the margin lands between ...". Tips, win chances and margins unchanged
  - Total (`scores/totals.py`) = league's recent level + b x what the two clubs' attack/defence ratings (`offdef/`, tuned on totals) add; 2020 scores x 1.25. Run once (`train_scores.py`, `data/scores.json`): MAE
    23.43 -> 22.63 against the recent average in CV (z -4.3), 23.50 -> 22.90 on 2022–2026 (z -3.3, totals look 1) -> **ADOPTED**. A small gain. Ground effect left out (-0.22, z -1.7): re-check after 2027
  - `league_half_life` 100 (the lowest tried) and `k_early` 0.05 sit at grid edges: a faster league level could do slightly better. Totals are not lineup-aware
  - Rain (`scores/rain.py`; spec `2027-01-01-rain-in-scores-design.md`): a share off the total of wet games, live 6.6% (5mm+) and 8.4% (15mm+). Run once (`train_scores_rain.py`, `data/scores_rain.json`), wet games' MAE:
    27.05 -> 23.91 in CV (117 games, SE 0.88, z -3.6), 23.64 -> 22.22 on 2022–2026 (113 games, SE 1.17, z -1.2; 2023 and 2024 worse; totals look 2; mean error -9.4 -> +3.4, so the cut may be a little deep) -> **ADOPTED**;
    all 2022–2026 games 22.90 -> 22.75. Re-check after 2027. Measured on rain that fell; live uses the forecast. `predictions.rain_points` = points taken off `pred_total`, named in Working. Tips, margins and ranges don't use rain.
    `--save-model` puts the cuts in `scores_model.joblib`; `update_lineups.sh` tips again after its weather fetch
  - Range (`scores/ranges.py`): 80th percentile of |margin error| over the latest four scored seasons, the same width for every game (a width growing with the total was no better): 81.9% of 2022–2026 margins inside
    -> **ADOPTED**; live ±42.8 points, backtest ±44.3
  - Stored per tip (`predictions.pred_total`, `margin_spread`; lock with the tip) by `predict_round.py` / `seed_backtest.py` from `data/scores_model.joblib` (`scores/live.py`; missing or failing: a warning, nulls, tips still
    stored). The score is split in the site around the printed margin (`predictedScore` in `lib/format.ts`), so they always agree, home side first to match the bar (finished games too since 2027-01-01: "BRI won 89–96", `resultScore`); a near coin-flip reads "about 97 each". Not in the Squiggle feed
- Finals chances and quick wins (`finals-chances`, 2027-01-01; spec `docs/superpowers/specs/2027-01-01-finals-chances-design.md`, plan of the same name; backlog 1–5)
  - Premiership chances: each simulated season plays its finals (`ladder/finals.py`: top 10 with a Wildcard round from 2026, top 8 before; the higher finisher hosts at `host_ground`, MCG for Victorian clubs, Grand Final at the
    MCG; ratings + lineups + the season's strength offset; played finals fixed, drawn finals use their stored tips) -> `finals_projections` (`after_round` runs on past the last home-and-away round, one per finals week). Written by
    the same runs as the ladder (`predict_round.py`, `seed_ladder_backtest.py`); ladder rows unchanged. Nothing is fitted
  - Check (`check_finals_chances.py`, 15 seasons 2010–2026 without 2016 and 2020; `data/finals_chances_report.json`): log loss of the actual premier 2.40 pre-season, 2.02 R0–6, 1.76 R13–18, 1.38 final ladder (equal chances 2.88);
    his mean chance 15% -> 27%. Flag bands predicted / came true: 10–20% 14.3 / 12.5, 20–30% 24.1 / 28.7, 30%+ 36.8 / 45.2. Only 15 premiers: sensible, not proven. Live 2027: Geelong 21%, Sydney 16%, Hawthorn 16%
  - `/ladder` gains a Flag column (`premier`); `/ladder/chances` charts Premiers | Grand Final | Top 4 | Finals by round, 2022 on (`/api/ladder/chances[/seasons]`, `backend/app/chances.py`, `lib/chances.ts`,
    `components/{chances-view,club-line-chart}.tsx`; the line chart is shared with /ratings). Ladder now has sub-pages, so it unfolds in the phone menu
  - Where the tips differ from the bookmakers: `disagreed` on `/api/accuracy` and its rounds; a strip under ours when Bookmakers is open. 2022–2026: us 47, them 41, 1 draw
  - Game marks (`backend/app/highlights.py`, `highlights` on `/api/tips` games): game of the round = max (1 − 2|p − 0.5|) x (mean Elo with lineups − 1400), home-and-away rounds of 5+ games; upset watch = club 5+ ladder places
    lower (earlier rounds only, once 4 have results) with a 40%+ chance. 2022–2026: about one a round, the lower club won 57% against 51% predicted
  - Glossary: `/about/glossary` from `frontend/lib/glossary.ts`; **add a line for any new term** (a test checks the order and every link)
- Hosting stage 1 live (2026-12-26; `hosting-stage-1`, `hosting-aws`, `hosting-followups`): **www.behindtheposts.au**
  on Vercel, API at **api.behindtheposts.au** on AWS EC2 (Sydney) with the live database, `./prod.sh` as the PC's only
  door to live, nightly S3 backups (restore tested), GitHub Actions CI on pull requests. See Hosting below and
  `deploy/README.md`
- Hosting stage 2 live (2026-12-26; `hosting-stage-2`): the pipeline runs on the server in a container, by systemd
  timer (update-round Mon/Tue, injuries Wed, lineups Thu/Fri, pre-game runs 50 minutes before each first bounce), one
  job at a time under a lock, each with a Healthchecks check. A week of unattended runs to 2027-01-02. Vercel Web
  Analytics and Speed Insights on the site (`vercel-analytics`). Stage 3 below
- Squiggle tips feed (`squiggle-feed`, 2026-12-27; spec `docs/superpowers/specs/2026-12-27-squiggle-tips-feed-design.md`):
  `GET https://www.behindtheposts.au/api/squiggle/tips[?year=&round=]`, a Next.js route handler (not a page;
  `frontend/app/api/squiggle/tips/route.ts`, shaping in `frontend/lib/squiggle.ts`): one round of live tips in Squiggle's
  field names (`hteam`, `ateam`, `tip`, `hconfidence`, `hmargin`, `confidence`, `margin`, `date` UTC, `venue`, `locked`),
  Squiggle club names (GWS -> Greater Western Sydney, Footscray -> Western Bulldogs); default the API's current round;
  cached 5 min on Vercel (`s-maxage=300`); 400 bad query, 404 no live tips, 502 API down (never echoes the API address).
  For Squiggle's leaderboard (they haven't named a format yet)
- Phone scrolling (2026-12-27): the count sheet's cells are plain `<a data-sheet-link>` handled by one click handler
  (`components/sheet-links.tsx`), not `next/link`, which prefetched every cell that scrolled into view (262-459 requests
  in four swipes; now 3). Don't put a `next/link` in every cell of a big grid. `TopScrollbar` tells the mirrored bar's echo by
  position (it wrote old positions back into the table mid-swipe) and is hidden on touch screens. Pre-draft list rows are
  49px with 40px controls on touch screens (`pointer-coarse`)
  - Round 2: iPhones still stuttered on /brownlow (2,978 positioned elements against 588 on /fantasy/data). The sheet draws 25
    players (Show more: 50; `limit` in the URL, cut after sorting; `SHEET_PAGE`/`SHEET_MAX`); vote cells are unpositioned with no
    `sr-only` spans (link `title`, `role="img"` labels) and share the `vote-cell`/`vote-link`/`vote-box` utilities; no fill
    animation on touch screens: 278 positioned, HTML 3.1 -> 1.4 MB. Pre-draft list: "+ Tier" is its own unpinned column (gone from
    touch screens since hot / cold), phones show short names ("B. Smith") with a 44px rank column
- Hosting stage 3 live (2026-12-27; `hosting-stage-3`; spec `docs/superpowers/specs/2026-12-26-hosting-stage-3-design.md`, plan
  `docs/superpowers/plans/2026-12-27-hosting-stage-3.md`): a merge to `main` deploys itself
  (`.github/workflows/deploy.yml`: images to ghcr.io from an arm64 runner, `deploy/deploy.sh` on the server
  through AWS SSM with GitHub OIDC, Vercel deploy hook); any failure restores the previous release. Branch
  ruleset on `main`, UptimeRobot checks, Next.js 16.5.3 (two critical advisories fixed). First automated deploy
  2026-12-27 (build 6.5 min cold, deploy 2 min); a deliberately broken migration stopped the deploy and restored
  the previous release (runbook "Stage 3 proven")
---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React with Next.js (TypeScript, Tailwind CSS, App Router) |
| Schema & ORM | Prisma 7 (schema + migrations in `database/`; Prisma Client for the frontend later) |
| Backend API | Python FastAPI + uvicorn |
| ML / Data Pipeline | Python (scikit-learn, XGBoost, pandas, numpy) |
| Data Extraction | R + fitzRoy package |
| Database | PostgreSQL 16 (native WSL2 Ubuntu install); R writes via DBI/RPostgres, Python via psycopg2 |
| Environment | WSL2 Ubuntu 24.04, VS Code |
| Hosting | Vercel (website, Web Analytics, Speed Insights), AWS EC2 t4g.small Sydney + Docker Compose (Postgres, API, Caddy, pipeline image) + systemd timers, S3 backups, Healthchecks.io, GitHub Actions CI |

### Key Package Versions
- Next.js: 16.5.3 (exact pin; was 16.2.9)
- Python: system Python3 (WSL2 Ubuntu)
- R: 4.3.3 ("Angel Food Cake")
- fitzRoy: latest (installed via R console)
- Prisma: 7.10.1 (exact pin, in database/)
- Node: 24.x

---

## Repository Structure

```
afl-analytics-hub/
├── .gitignore                  # Main ignore file (covers venv/, .env, node_modules/, etc.)
├── README.md                   # Main project introduction
├── CLAUDE.md                   # Overall project development description, references & commands
├── .gitattributes              # Keeps LF (core.autocrlf): Prisma migrations, *.sh, *.env.example, deploy/**, .dockerignore, data_pipeline/Dockerfile
├── .dockerignore               # for any build with the repo root as context (the pipeline image): only the update scripts and data_pipeline/, no .env/venv/tests/data
├── .github/workflows/ci.yml    # CI on pull requests: pytest (both suites, Postgres service), lint/typecheck/Vitest, R lint, deploy-scripts
├── .github/workflows/deploy.yml # Deploy on merge to main: ghcr images, deploy.sh through AWS SSM, Vercel hook; rollback input
├── .github/scripts/ssm-deploy.sh # the Deploy workflow's server step (SSM send + wait)
├── .github/pull_request_template.md # migration / live models / one-off steps checklist
├── .github/FUNDING.yml         # the repo's Sponsor button (Ko-fi)
├── prod.sh                     # the PC's only door to live: release / record-models / run / upload-models / refresh-local / psql (see Hosting)
├── prod.env.example            # template for prod.env (gitignored; server address, no secrets)
│
├── deploy/                     # live server (AWS EC2): compose.yml (postgres, api, caddy, migrate, pipeline), Caddyfile,
│                               # .env.example, backup.sh (S3), rowcounts.sql, job_lib.sh + run_job.sh (pipeline jobs: lock,
│                               # Healthchecks), pregame_scheduler.sh, systemd/ (backup and pipeline timers), README.md (runbook),
│                               # deploy.sh (one deploy: code, images, migration, API; restores on failure), release_lib.sh + models.sha256 +
│                               # releases/*.steps (what ./prod.sh release still has to do on live), tests/ (stand-in tests)
│
├── backend/                    # FastAPI — serves predictions as JSON (read-only; no model code)
│   ├── Dockerfile              # API image for the server (python:3.12-slim, non-root); .dockerignore
│   ├── requirements.txt        # Backend python dependencies (incl. pytest, httpx2 for TestClient)
│   ├── pyproject.toml          # pytest config
│   ├── app/                    # main.py (routes), db.py, queries.py (SQL), schemas.py (Pydantic), metrics.py,
│   │                           # ratings.py (rating history slots), brownlow.py (count sheet shaping), fantasy.py (rankings, VORP), trends.py (player trends shaping), roles.py (role data grids),
│   │                           # dvp.py (defence vs position), out_of_position.py (DPP watch), role_reasons.py (its possible reasons), with_without.py (with / without), byes.py (bye planner; also the draft tools' byes), market.py (mock draft's market order)
│   └── tests/                  # API tests (FastAPI TestClient on the test database); fixtures/vorp_cases.json (VORP parity, shared with Vitest)
│
├── database/                   # Prisma: schema owner (Node package)
│   ├── package.json            # prisma 7.10.1; scripts migrate:dev / migrate:deploy / migrate:deploy:test / studio
│   ├── prisma.config.ts        # reads ../data_pipeline/.env; PRISMA_TARGET=test → TEST_DATABASE_URL
│   └── prisma/
│       ├── schema.prisma       # models mapped to snake_case tables
│       └── migrations/         # generated SQL migrations (committed)
│
├── data_pipeline/              # R extraction + Python processing + ML models
│   ├── .lintr.R                # Linter configuration for R scripts
│   ├── exploreFitzRoy.R        # R script exploring fitzRoy data endpoints (writes sample_*.csv)
│   ├── exploreSquiggle.py      # Empty placeholder: Squiggle exploration is paused
│   ├── .env.example            # template for data_pipeline/.env (DATABASE_URL, TEST_DATABASE_URL), the one secrets file
│   ├── Dockerfile              # the pipeline image btp-pipeline (Ubuntu 24.04, R 4.3.3 + fitzRoy 1.7.0, Python 3.12)
│   ├── pipeline_env.sh         # sourced by the update scripts: database check (DATABASE_URL, else local PostgreSQL), venv if present
│   ├── pregame_times.py        # today's pre-game run times (PREGAME_MINUTES 50 before each first bounce) for the scheduler
│   ├── db_connection.R         # R: shared connect_db() / replace_table_rows() / replace_season_rows() / fetch_seasons() for the fetch scripts
│   ├── fetch_results.R         # R: AFL Tables results 2000–present -> raw_afltables_results
│   ├── fetch_player_stats.R    # R: AFL Tables player stats 2000–present -> raw_afltables_player_stats
│   ├── fetch_fixture.R         # R: AFL fixture (AFL API) 2022–next season -> raw_afl_fixture
│   ├── fetch_player_stats_afl.R # R: AFL API player stats 2012–present -> raw_afl_player_stats
│   ├── fetch_coaches_votes.R   # R: coaches votes 2012–present (per played round) -> raw_coaches_votes
│   ├── load_player_matches.py  # raw AFL API stats + coaches votes + AFL Tables Brownlow votes -> players, player_matches
│   ├── train_brownlow.py       # Brownlow model: CV + single holdout + final refit -> data/brownlow_*.joblib (~7.5 min)
│   ├── seed_brownlow_backtest.py # honest 2022–2026 backtest estimates -> brownlow_estimates
│   ├── estimate_brownlow.py    # live Brownlow estimates for played games (written once coaches votes are in, then locked)
│   ├── project_brownlow.py     # live Brownlow count projection (rest of season) -> brownlow_projections
│   ├── replay_brownlow.py      # projection fit (--fit, --fit-sigma) and 2022–2026 replay -> data/brownlow_projection_report.json
│   ├── load_matches.py         # raw_afltables_results -> teams/venues sync + clean matches
│   ├── load_team_stats.py      # raw_afltables_player_stats -> team_match_stats (summed per team per match)
│   ├── load_fixture.py         # raw_afl_fixture -> fixtures (AFL Tables names), linked to played matches
│   ├── validate_role_reasons.py # read-only: DPP watch's possible reasons against unrelated absences, and what happens when the teammate returns
│   ├── validate_out_of_position.py # read-only: DPP watch calls against AFL Fantasy's position updates 2022–2026 (last 3/5/8 games)
│   ├── report_features.py      # Layer 2 feature report on 2010–2021 (coverage, corr with margin, corr after Elo)
│   ├── train_layer2.py         # Layer 2: CV + single holdout + final refit -> data/layer2_model.joblib
│   ├── predict_round.py        # live tips for unplayed fixtures (locked at first bounce) + elo_current
│   ├── seed_backtest.py        # honest 2022–2026 backtest tips (Stage A Elo + 2010–2021 margin model)
│   ├── run_elo_history.py      # Runs EloEngine over all results, prints sanity-check report
│   ├── tune_elo.py             # Two-stage constant tuning (Stage A holdout gate, Stage B refit)
│   ├── fetch_lineups.R         # R: next round's team sheets (AFL API) -> raw_afl_lineups (fully replaced)
│   ├── fetch_market_tips.R     # R: bookmakers' tips (Squiggle "Punters") -> raw_squiggle_tips (display only)
│   ├── fetch_weather.R         # R: Open-Meteo daily rain/wind per open-air ground -> raw_venue_weather
│   ├── load_weather.py         # raw_venue_weather -> fixture_weather
│   ├── fit_fantasy_wet.py      # wet multipliers (2012-2021) + backtest check -> data/fantasy_wet.json (adopted)
│   ├── adjust_fantasy_weather.py # fantasy_estimates.wet_expected_score
│   ├── load_market_ranks.py    # by hand: a rankings list -> fantasy_market_ranks (mock draft)
│   ├── load_market_tips.py     # raw_squiggle_tips -> market_tips, linked to fixtures
│   ├── train_elo_lineup.py     # Phase 2 lineup-aware Elo (shared β): CV + holdout -> data/elo_lineup_model.joblib, elo_lineup_report.json (not adopted)
│   ├── train_offdef.py         # Attack/defence ratings blended with Elo + lineups: CV + holdout (only if CV passes) + refit -> data/offdef_model.joblib, offdef_report.json (not adopted)
│   ├── train_scores_rain.py    # Rain's cut to predicted totals: run once -> data/scores_rain.json, cuts in scores_model.joblib (adopted)
│   ├── train_scores.py         # Predicted totals and margin range: run once -> data/scores.json, scores_model.joblib (adopted)
│   ├── train_tip_experiments.py # List strength, travel, finals: run once -> data/tip_experiments.json (not adopted)
│   ├── train_lineup.py         # Lineup model: grid CV + single holdout + refit -> data/lineup_model.joblib, lineup_report.json
│   ├── train_fantasy.py        # Fantasy model: CV + single holdout + final refit -> data/fantasy_*.joblib, fantasy_report.json
│   ├── fit_fantasy_absences.py # Teammate-absence parts: gate + holdout, run once -> data/fantasy_absences.json, both fantasy models (adopted)
│   ├── fit_fantasy_ruck.py     # Ruckmen's own model set: one holdout test, run once -> data/fantasy_ruck.json, both fantasy models (adopted)
│   ├── fit_fantasy_availability.py # Chance of playing v4: choice, one test, run once -> data/fantasy_availability_v4.json (adopted)
│   ├── fit_fantasy_season_model.py # Season model test, run once -> data/fantasy_season_model.json (adopted)
│   ├── fit_fantasy_level.py    # League level and half-weight low-minutes games, run once -> data/fantasy_level.json (not adopted)
│   ├── fit_fantasy_between.py  # Between-season correction re-test, run once -> data/fantasy_between_retest.json (not adopted)
│   ├── fit_fantasy_ramp.py     # Fantasy return ramp-up factors on out-of-fold scores -> data/fantasy_ramp.joblib
│   ├── fit_fantasy_ranges.py   # Fantasy per-game 10/50/90% ranges from out-of-fold errors by band -> data/fantasy_ranges.joblib
│   ├── seed_fantasy_backtest.py # honest 2022–2026 fantasy backtest rows -> fantasy_estimates
│   ├── train_trends.py         # Player trends: gate of the lasting-impact model (adopted, holdout look 1) -> data/trends_*.joblib, trends_report.json
│   ├── project_trends.py       # live player trends (pre-season or after a round) -> player_trends
│   ├── seed_trends_backtest.py # 2021–2026 trends backtest rows -> player_trends
│   ├── project_fantasy.py      # live fantasy projections for the next round (locked at first bounce) -> fantasy_estimates
│   ├── fetch_squads.R          # R: AFL API club lists (latest season; --all 2012 on) -> raw_afl_squads
│   ├── fetch_fantasy_players.R # R: AFL Fantasy player file (positions, status, projection) -> raw_afl_fantasy_players
│   ├── fetch_fantasy_position_lists.R # R: yearly "every player, every position" articles (2022+) -> raw_fantasy_position_lists
│   ├── load_fantasy_lists.py   # squads + Fantasy file -> club_lists, fantasy_positions, fantasy_benchmarks, players columns
│   ├── fetch_injury_list.R     # R: AFL.com.au injury list (live; --backfill from the Wayback Machine) -> raw_afl_injury_list
│   ├── load_injury_list.py     # injury list snapshots -> injury_reports (matched players, parsed returns)
│   ├── project_fantasy_season.py # live season projection (pre-season or after a round) -> fantasy_season/round_projections
│   ├── replay_fantasy_season.py # projection fit (--fit) and 2022–2026 replay -> data/fantasy_projection_report.json
│   ├── compare_live.py         # live projections, tips and ladder against local (end of ./prod.sh release)
│   ├── project_ladder.py       # ladder projection for the latest fixtured season -> ladder_projections
│   ├── seed_ladder_backtest.py # 2022–2026 ladder and finals replays (backtest rows in ladder_projections, finals_projections)
│   ├── check_finals_chances.py # read-only: finals and flag chances against 15 past seasons -> data/finals_chances_report.json
│   ├── calibrate_ladder.py     # ladder strength-offset fit: backtest 2010–2026 -> data/ladder_calibration.json
│   ├── calibrate_ladder_lineups.py # ladder sigma refit with lineup-adjusted tips, 2022–2026 (not adopted) -> data/ladder_lineup_calibration.json
│   ├── data/                   # Local outputs (gitignored): tuned_config.json, layer2_model.joblib, ladder_calibration.json, ladder_lineup_calibration.json,
│   │                           # brownlow_model.joblib, brownlow_holdout_model.joblib, brownlow_report.json,
│   │                           # brownlow_projection_report.json, lineup_model.joblib, lineup_report.json, elo_lineup_model.joblib, elo_lineup_report.json, fantasy_model.joblib, fantasy_holdout_model.joblib,
│   │                           # fantasy_report.json, fantasy_absences.json, fantasy_ruck.json, fantasy_projection_fit.joblib, fantasy_projection_live.joblib, fantasy_ramp.joblib, fantasy_ranges.joblib, trends_model.joblib, trends_holdout_model.joblib, trends_report.json,
│   │                           # fantasy_projection_report.json, fantasy_between_report.json, fantasy_between_retest.json, fantasy_between_rows.pkl, offdef_model.joblib, offdef_report.json
│   ├── pyproject.toml          # pytest config (pythonpath=".", testpaths="tests")
│   ├── requirements.R          # R package dependencies installer script
│   ├── requirements.txt        # Python data processing & modeling dependencies (incl. pytest)
│   ├── elo/                    # Layer 1 Elo engine package
│   │   ├── models.py           # MatchResult dataclass
│   │   ├── config.py           # EloConfig: all Tier-0 constants
│   │   ├── k_factor.py         # continuous K decay + fixed finals K
│   │   ├── scoring.py          # conversion rate, scoring-shot/actual-score blend
│   │   ├── mov.py              # margin-of-victory multiplier (winner-side dampening, floor)
│   │   ├── engine.py           # EloEngine: chronological rating updates, season carryover, predict()
│   │   ├── adapters.py         # AFL Tables DataFrame -> list[MatchResult] (Opening Round, Wildcard handling)
│   │   ├── evaluation.py       # tipping accuracy, bits, per-season metrics
│   │   ├── venues.py           # team/venue home-state tables (AFL Tables names)
│   │   ├── vai.py              # Venue Adjustment Index: base value + learned per team-venue tweak
│   │   ├── history.py          # build_history: engine run + scoreboard scores
│   │   ├── tuning.py           # grids, scoring rules, coordinate search
│   │   └── tuned.py            # TUNED_CONFIG (Tier-1 values) + provenance
│   ├── db/                     # psycopg2 access: connection, reference sync, matches, team stats, Elo runs,
│   │                           # ratings.py (rating scale, season ratings), player_matches.py, lineups.py, brownlow.py,
│   │                           # brownlow_projections.py, fantasy.py, fantasy_lists.py, fantasy_projections.py
│   ├── features/               # Layer 2 features (pure): rest.py, form.py, build.py (build_features)
│   ├── layer2/                 # margin models: splits, calibration, estimators, evaluate, artifact
│   ├── fixture/                # AFL API name mapping (names.py) and cleaning (clean.py)
│   ├── brownlow/               # Brownlow vote model: names/load (linking), features, scaling/plackett_luce/ordinal,
│   │                           # evaluate/training/artifact, estimates
│   ├── fantasy/                # Fantasy projection (pure): scoring, load, features, tog, rates, direct, simulate,
│   │                           # evaluate, artifact, training, roster, estimates, ramp, ranges, absences (teammates in and out), absence_gate
│   ├── fantasy_projection/     # season projection (pure): lists, upcoming, availability, simulate, aging, season, replay,
│   │                           # between (season-to-season correction, not adopted), calibration, position_lists, expected, injuries, injury_effect, development, ramp_season, season_model (second model for season averages), level + low_minutes + level_gate (not adopted)
│   ├── trends/                 # player trends (pure): measures.py (windows, gaps), model.py (movers ranking, gate), rows.py
│   ├── brownlow_projection/    # count projection: form.py, simulate.py, season.py, eligibility.py (INELIGIBLE),
│   │                           # calibration.py (SETTINGS), debias.py, replay.py, run.py
│   ├── lineups/                # lineup-aware tipping (pure except run.py, which reads the database): values, strength (sub weight), baseline, model (beta, folds, artifact), elo_link.py + elo_model.py (phase 2, not adopted),
│   │                           # live (sheet/expected sides, centring), notes, run (live adjustments)
│   ├── weather/                # pure: link.py (fixture weather), wet.py (bands, multipliers, adjusted score, clustered check)
│   ├── market_ranks/           # mock draft rankings lists (pure): parse, match to players
│   ├── market/                 # bookmakers' tips (pure): names.py (Squiggle -> AFL Tables), link.py (to fixtures)
│   ├── offdef/                 # attack/defence ratings (pure, not adopted): config, engine, tuning, blend (shifted_prob), artifact
│   ├── scores/                 # predicted totals and margin ranges: totals, ranges, artifact, live.py (fills stored tips)
│   ├── tip_experiments/        # list strength, travel and finals tests (pure, not adopted): distance, travel, list_strength, frames, effects, gate, artifact
│   ├── predictions/            # prediction rows from Elo + margin model (build.py); rating_scale.py (points per Elo)
│   ├── ladder/                 # ladder rules (standings.py), simulation (simulate.py), finals (finals.py, finals_state.py), runner (run.py),
│   │                           # strength-offset calibration (calibration.py, backtest.py, fitting.py); lineup refit (lineup_checkpoints.py, lineup_gate.py; not adopted)
│   └── tests/                  # pytest: elo/ and features/ (pure), db/ (integration; needs TEST_DATABASE_URL)
│
├── docs/superpowers/           # Design specs (specs/) and implementation plans (plans/)
│                               # NOTE: currently gitignored. See "Known housekeeping" below
│
└── frontend/                   # Next.js application (no club logos: codes on club colours, chips with a guernsey tag)
    ├── DESIGN.md               # Design system rules (tokens live in app/globals.css)
    ├── app/                    # page.tsx (home), api/squiggle/tips/route.ts (public tips feed, JSON), about/ (model; ladder/, brownlow/, fantasy/, glossary/, changelog/, support/ sub-pages), ladder/ (chances/), ratings/, brownlow/ (count sheet),
    │                           # fantasy/ (layout.tsx sub-nav; list/ pre-draft list page + loading; trends/ page + loading; data/ fantasy data page + loading (/fantasy/roles redirects); dpp-watch/ DPP watch page + loading; with-without/ with / without page + loading; byes/ bye planner page + loading; mock-draft/ mock draft setup; scoresheet table + loading; export/route.ts: CSV download), about/fantasy/ (method), draft-room/ (the mock draft itself, no site header), style-guide/, loading.tsx, layout.tsx, globals.css (tokens)
    ├── components/             # game-row, team-fields (the seam), tip-marker, working-panel, record-bar, club-swatch,
    │                           # fantasy-{board,settings,round-games,round-strip,player-panel,panel-shell,working,history-chart,range-bar} ...,
    │                           # roles-grid, roles-controls, list/ (pre-draft list table, rows, toolbar, tier rules), draft/ (draft-board, draft-bar, draft-my-team, draft-import, draft-source-chooser, use-draft), mock/ (mock draft setup and room), site-chrome (header and footer, off in the draft room)
    ├── lib/                    # api.ts (typed client), squiggle.ts (tips feed shaping), fantasy.ts, adp.ts (ADP platforms), download.ts, roles.ts (role data: sort, shading), list/ (pre-draft list: pure), mock/ (mock draft engine: pure), teams.ts, format.ts, home.ts, working.ts, color.ts, samples.ts,
    │                           # draft/ (vorp port, pool, team, state, storage, csv, csv-import, csv-export: pure)
    ├── __tests__/              # Vitest + React Testing Library
    ├── checks/                 # `npm run mock:check`: mock drafts simulated on the real market order
    ├── e2e/                    # Playwright smoke tests (need the API running)
    ├── public/                 # Static SVG assets (file, globe, next, vercel, window)
    ├── .gitignore              # Frontend-specific gitignore rules
    ├── AGENTS.md               # Frontend AI Agent collaboration guidelines
    ├── CLAUDE.md               # Frontend development references & commands
    ├── README.md               # Frontend local setup guide
    ├── eslint.config.mjs       # Linting configurations
    ├── next.config.ts          # Next.js compiler settings
    ├── package-lock.json
    ├── package.json            # Script definitions and npm dependencies
    ├── postcss.config.mjs      # Tailwind CSS styling setup
    ├── vercel.json             # Vercel: functions in syd1 (Sydney, next to the API)
    └── tsconfig.json           # TypeScript compilation configurations
```

### Important Directory Rules
- All ML model logic lives in `data_pipeline/` — NOT in `backend/`
- `backend/` is only for FastAPI routes that serve already-computed predictions
- R scripts live in `data_pipeline/` — the R venv concept does not apply (R packages are system-wide)
- Never commit `venv/`, `.env`, `node_modules/`, `*.csv`, `*.png`, `*.db`, `*.sqlite`

### Known housekeeping (open items)
- `.gitignore` excludes `docs/superpowers/*`, so the Elo spec and plan referenced throughout this file are **not version-controlled**. Consider removing that ignore line
- The tips page scrolls sideways by 18px on a 320px-wide screen (seen 2026-12-27; not from the record strip)

---

## Python Virtual Environments

There are two separate venvs. Always activate the correct one before installing packages or running scripts.

```bash
# Data pipeline (pandas, scikit-learn, ML packages)
cd ~/PersonalProjects/afl-analytics-hub/data_pipeline
source venv/bin/activate

# Backend (FastAPI, uvicorn, psycopg2)
cd ~/PersonalProjects/afl-analytics-hub/backend
source venv/bin/activate
```

R packages are system-wide (not in a venv). R package dependencies are documented in `data_pipeline/requirements.R`.

### Running tests
```bash
cd ~/PersonalProjects/afl-analytics-hub/data_pipeline
source venv/bin/activate
pytest            # config in pyproject.toml; tests live in tests/
```
```bash
cd ~/PersonalProjects/afl-analytics-hub/backend
source venv/bin/activate
pytest            # API tests; they also empty the shared test database
uvicorn app.main:app --reload   # run the API; docs at http://localhost:8000/docs
```
```bash
cd ~/PersonalProjects/afl-analytics-hub/frontend   # with the API running (API_URL, default http://localhost:8000)
npm run dev        # http://localhost:3000 (style guide at /style-guide)
npm test           # Vitest
npm run test:e2e   # Playwright, desktop + phone (stop `npm run dev` first: one Next dev server per folder)
npm run lint && npm run typecheck
# A globals.css change not showing up: Turbopack's dev cache can serve a stale stylesheet. Stop the site,
# rm -rf .next/dev, start again
```

### Running the data pipeline
After a round: `./update_round.sh` runs the after-results steps below in order (fetch results, AFL Tables player stats, fixture and AFL API player stats, all before the loads that empty the player tables; load matches, team stats, fixture; market tips; weather; Elo history; fetch coaches votes; load player matches; tips + ladder; Brownlow steps; fetch club lists; load lists; injury list; "Project fantasy (pre-lineups)"; wet adjustment; "Project fantasy season"; then tips again with expected lineups, the Brownlow projection again and player trends) and stops at the first failure (`--dry-run` lists them; `--full` re-fetches every season of AFL API player stats and coaches votes, once each off-season). `./dev.sh` starts PostgreSQL,
the API and the website for local development; `./stop.sh` stops any API or website left running (ports 8000, 3000,
3200).
`./update_lineups.sh` (fetch lineups, tip with the sheets, project fantasy, fetch the weather, tip again with the forecast) runs after Thursday's extended squads and Friday's final teams.
`./update_injuries.sh` (fetch + load the injury list, project fantasy season, tip, project Brownlow, project fantasy next round) runs on Wednesday evenings
(AFL.com.au usually updates the list Wednesday afternoon AWST).
On the live site these run on the server by timer (see Hosting); the commands below are for the local sandbox or `./prod.sh run`.
```bash
cd ~/PersonalProjects/afl-analytics-hub/database && npm run migrate:deploy   # apply schema migrations
cd ~/PersonalProjects/afl-analytics-hub
Rscript data_pipeline/fetch_results.R          # AFL Tables -> raw_afltables_results (network, ~1 min)
Rscript data_pipeline/fetch_player_stats.R     # AFL Tables player stats -> raw_afltables_player_stats (~1 min)
source data_pipeline/venv/bin/activate
python data_pipeline/load_matches.py           # raw -> clean matches (clears team stats + Elo ratings, unlinks fixtures)
python data_pipeline/load_team_stats.py        # player stats -> team_match_stats
Rscript data_pipeline/fetch_fixture.R          # AFL fixture 2022–next season -> raw_afl_fixture (~5 s)
python data_pipeline/load_fixture.py           # fixture -> fixtures, linked to played matches
python data_pipeline/run_elo_history.py        # Elo runs "tier0"/"tuned" -> DB + report
python data_pipeline/report_features.py        # Layer 2 feature report (2010–2021 only)
python data_pipeline/train_layer2.py           # Layer 2 CV + holdout + final model (~20 s)
python data_pipeline/seed_backtest.py          # 2022–2026 backtest tips (re-run after load_matches.py + load_fixture.py)
python data_pipeline/predict_round.py          # live tips + current ratings: run before each round and after results
Rscript data_pipeline/fetch_player_stats_afl.R # AFL API player stats, latest season -> raw_afl_player_stats (~30 s; --all: 2012 on, ~8 min)
Rscript data_pipeline/fetch_coaches_votes.R    # coaches votes, latest season -> raw_coaches_votes (per played round; --all: 2012 on)
python data_pipeline/load_player_matches.py    # players + player_matches with coaches and Brownlow votes (~16 s)
python data_pipeline/estimate_brownlow.py      # live Brownlow estimates for played games (locked once written)
python data_pipeline/project_brownlow.py       # live Brownlow count projection for the latest season (replaces that round only)
python data_pipeline/train_brownlow.py         # by hand, once a season after the count: Brownlow CV + holdout + final model (~7.5 min)
python data_pipeline/seed_brownlow_backtest.py # by hand: 2022–2026 Brownlow backtest estimates (after load_player_matches.py)
python data_pipeline/replay_brownlow.py --fit  # by hand: fit projection form settings (~20 min)
python data_pipeline/replay_brownlow.py --fit-sigma # by hand: fit the strength-offset sigma (~13 min)
python data_pipeline/replay_brownlow.py        # by hand: 2022–2026 projection replay + report (~12 min)
Rscript data_pipeline/fetch_lineups.R          # next round's team sheets -> raw_afl_lineups (Thu 4:20pm / Fri AWST)
python data_pipeline/train_trends.py          # by hand, once a season: trends gate; a run that passes scores the 2024–2026 holdout (look 1 done; a re-run is look 2)
python data_pipeline/seed_trends_backtest.py   # by hand: 2021–2026 trends backtest rows -> player_trends
python data_pipeline/project_trends.py         # live player trends (run by update_round.sh)
python data_pipeline/project_fantasy.py        # live fantasy projections for the next round (locked at first bounce)
python data_pipeline/train_lineup.py           # by hand: lineup model CV + holdout + refit (minutes); a re-run re-scores the 2022+ holdout, so bump HOLDOUT_LOOKS and treat it as a new look; update_round/update_lineups/update_injuries re-run predict_round.py (and project_brownlow.py) so tips use lineups
python data_pipeline/train_elo_lineup.py      # by hand: phase 2 lineup-aware Elo (shared β) CV + holdout; not adopted; re-running re-scores the holdout (a new lineup look)
python data_pipeline/train_offdef.py          # by hand: attack/defence ratings CV (~4 min); scores the 2022+ holdout only if CV passes (that would be attack/defence look 1, lineup look 3); not adopted
python data_pipeline/train_scores_rain.py      # done once 2027-01-01 (refuses to re-run): rain in predicted totals, adopted
python data_pipeline/train_scores.py           # done once 2027-01-01 (refuses to re-run): predicted totals and margin range, adopted
python data_pipeline/train_tip_experiments.py  # done once 2027-01-01 (refuses to re-run): list strength, travel, finals, nothing kept
python data_pipeline/train_fantasy.py          # by hand, once a season: fantasy CV + holdout + final model (keeps the adopted absence parts and ruckmen's set; was ~45 min, now fits 6 at a time: not re-timed)
python data_pipeline/fit_fantasy_absences.py    # done once 2026-12-28 (refuses to re-run): teammate-absence parts, retrained models
python data_pipeline/fit_fantasy_ruck.py        # done once 2026-12-28 (refuses to re-run): ruckmen's model set
python data_pipeline/fit_fantasy_availability.py # done once 2026-12-30 (refuses to re-run): chance of playing v4, adopted
python data_pipeline/fit_fantasy_season_model.py # done once 2026-12-30 (refuses to re-run; needs data/fantasy_level_rows.pkl): season model, adopted
python data_pipeline/fit_fantasy_level.py       # done once 2026-12-30 (refuses to re-run): league level, low-minutes games, nothing kept
python data_pipeline/fit_fantasy_between.py     # done once 2026-12-29 (refuses to re-run): between-season correction re-test, nothing kept
python data_pipeline/fit_fantasy_ramp.py         # by hand, after train_fantasy.py, before replay_fantasy_season.py --fit: return ramp-up on out-of-fold scores (fit 2015-2018, gate 2019/2021) -> data/fantasy_ramp.joblib (~25 s)
python data_pipeline/fit_fantasy_ranges.py       # by hand, after fit_fantasy_ramp.py, before seed_fantasy_backtest.py: per-game ranges from out-of-fold errors (fit 2015-2018, check 2019/2021) -> data/fantasy_ranges.joblib (~25 s)
python data_pipeline/seed_fantasy_backtest.py  # by hand: 2022–2026 fantasy backtest rows (~1 min)
Rscript data_pipeline/fetch_squads.R           # AFL API club lists, latest season (--all: 2012 on)
Rscript data_pipeline/fetch_fantasy_players.R  # AFL Fantasy player file -> raw_afl_fantasy_players
Rscript data_pipeline/fetch_fantasy_position_lists.R # by hand, each December: pre-season positions articles (add the new season's URL)
python data_pipeline/load_fantasy_lists.py     # club lists, Fantasy positions, benchmarks, player columns (seconds)
python data_pipeline/project_fantasy_season.py # live fantasy season projection (~1 min)
python data_pipeline/replay_fantasy_season.py --fit # by hand: availability half-life, age curve, sigma (~20 min)
python data_pipeline/replay_fantasy_season.py  # by hand: 2022–2026 season replay + report (~6 min)
python data_pipeline/replay_fantasy_season.py --rows # in a release: the replay's backtest rows only (live model file and report untouched)
python data_pipeline/replay_fantasy_season.py --final # by hand: only each replay season's after-final-round rows (seconds)
Rscript data_pipeline/fetch_injury_list.R      # AFL.com.au injury list -> raw_afl_injury_list (--backfill 2020: Wayback, ~3.5 h)
python data_pipeline/load_injury_list.py       # injury list snapshots -> injury_reports (seconds)
Rscript data_pipeline/fetch_market_tips.R      # bookmakers' tips (Squiggle "Punters") -> raw_squiggle_tips (--all: 2022 on; seconds)
python data_pipeline/load_market_ranks.py --season 2027 --source source1 --as-of 2026-12-29 data_pipeline/data/market/source1.txt # by hand, for each new copy: mock draft rankings
python data_pipeline/load_market_ranks.py --season 2027 --source source2 --as-of 2026-12-22 data_pipeline/data/market/source2.csv
python data_pipeline/load_market_tips.py       # raw_squiggle_tips -> market_tips, linked to fixtures (display only)
Rscript data_pipeline/fetch_weather.R          # Open-Meteo daily rain/wind per open-air ground -> raw_venue_weather (first run backfills 2012 on, ~10 min)
python data_pipeline/load_weather.py           # raw_venue_weather -> fixture_weather (observed, else forecast)
python data_pipeline/fit_fantasy_wet.py        # by hand: wet multipliers (2012-2021) + check on the 2022-2026 backtest -> data/fantasy_wet.json (wet look 3 done)
python data_pipeline/adjust_fantasy_weather.py # wet-adjusted next-game scores (backtest + live still to start); run by update_round/lineups/injuries
python data_pipeline/project_ladder.py         # optional: ladder only (predict_round.py already runs it)
python data_pipeline/seed_ladder_backtest.py  # by hand: 2022-2026 ladder replays with lineups (backtest rows; re-run after load_matches.py; --no-lineups: plain Elo; ~30 s)
python data_pipeline/check_finals_chances.py    # by hand: finals and flag chances against past seasons (read-only)
python data_pipeline/calibrate_ladder.py       # optional: re-fit the ladder's strength spread (several minutes)
python data_pipeline/calibrate_ladder_lineups.py # by hand: ladder sigma refit with lineups (2022-2026, ~2 min; look 2 done, a re-run is look 3)
python data_pipeline/tune_elo.py               # optional: re-run tuning (~1 min)
```
Integration tests use `afl_analytics_test` and empty it on each run. After adding a migration, also run
`npm run migrate:deploy:test` in `database/`.

---

## Hosting (stages 1–3)

Spec: `docs/superpowers/specs/2026-12-26-hosting-design.md`; plans `docs/superpowers/plans/2026-12-26-hosting-stage-1.md`, `…-stage-2.md`,
`docs/superpowers/plans/2026-12-27-hosting-stage-3.md`; server runbook: `deploy/README.md`.
- **Website:** Vercel, Hobby plan (project `behind-the-posts`, root `frontend/`, functions in `syd1`, env `API_URL`
  = `https://api.behindtheposts.au` and `API_KEY` for Production and Preview). `www.behindtheposts.au` is the main
  address; `behindtheposts.au` redirects to it (308). Vercel's own deploys of
  `main` are off (`vercel.json` `git.deploymentEnabled`); the Deploy workflow calls its deploy hook once the server is
  updated. Branch previews deploy as before (and read the live API). Vercel Web Analytics and Speed Insights
  (`@vercel/analytics`,
  `@vercel/speed-insights`, in `app/layout.tsx`; cookieless; enabled in the Vercel dashboard; report only on Vercel)
- **Vercel usage** (free plan: 10 GB Fast Origin Transfer, 4 h Active CPU per 30 days; over both on 2026-12-27, mostly full
  page loads, GPTBot: 58k of 66.5k requests a day; block it in Vercel's Firewall > Bot Management > AI Crawlers: Deny): `next.config.ts` `CACHED_PAGES` lets the CDN keep each data page's URL for 5 minutes (these
  pages must never read cookies or headers; add new data pages to the list, never static ones); links are
  `components/link.tsx` (no prefetch), only the main menu and section tabs prefetch; `app/robots.ts` keeps crawlers off `?`
  URLs. Checked live 2026-12-27: `x-vercel-cache: HIT` on repeat visits and hard refreshes
- **Website standby** (`aws-standby`): the site can run on the AWS server if Vercel goes down; **off** by default.
  `deploy/standby.sh test | on | off | status`; `frontend/Dockerfile` (`NEXT_OUTPUT=standalone`) -> `btp-web` image built and
  pulled by each deploy (non-fatal), nginx page cache in front (`deploy/standby/nginx.conf`), Caddy serves it only while
  `deploy/sites/www.caddy` exists. Steps: `deploy/README.md` "Website standby"
- **DNS:** Porkbun: A `@` 216.198.79.1 and CNAME `www` (Vercel's values), A `api` 3.105.63.128; MX/SPF are Porkbun's
  email forwarding (contact@behindtheposts.au): keep them
- **Server:** AWS EC2 t4g.small (arm64, Ubuntu 24.04 LTS), Sydney `ap-southeast-2`, Elastic IP `3.105.63.128`,
  `deploy@3.105.63.128` (SSH key; port 22 from the developer's IP only), IAM role `btp-server` (S3 backups; SSM agent,
  `AmazonSSMManagedInstanceCore`), budget alert US$20. Code at `/srv/behindtheposts` (a clone, moved to each deployed
  commit by `deploy.sh`), `deploy/compose.yml`: `postgres`
  (`afl_analytics_live`, loopback only), `api` (needs `X-API-Key` except `/health`; no key set = check off, but
  compose refuses an empty key), `caddy` (HTTPS for `api.behindtheposts.au`, Let's Encrypt), `migrate` (profile
  `tools`); images `ghcr.io/alexphillips05/btp-api|btp-pipeline:${IMAGE_TAG}` (`IMAGE_TAG` in `.env`, set by
  `deploy.sh`; `:local` = built on the server). Secrets only in `/srv/behindtheposts/deploy/.env`; models in
  `/srv/behindtheposts/models`
  (`./prod.sh upload-models`). AWS account: Paid plan (upgraded 2026-12-26; US$120 credits to 2027-12-26), monthly spend
  limit US$50 (at the limit AWS **pauses the whole project**, site included: raise it before it's ever close; only
  the "stop new resource launches" cost control is on, since "pause idle" would catch this mostly idle server)
- **Live vs local:** the PC's `data_pipeline/.env` points at local `afl_analytics` only; the live connection string is
  never stored on the PC. Reach live only with `./prod.sh release` / `run <cmd>` / `upload-models` / `refresh-local` (drops and
  replaces the LOCAL database with a copy of live) / `psql` (read-only); each asks you to type `live`, opens an SSH
  tunnel to local port 15432 for that one command and reads the password from the server. `EXPECTED_DATABASE` guards
  every `DATABASE_URL` connection (Python `db/connection.py`, R `db_connection.R`; default `afl_analytics`).
  `prod.env` (gitignored) holds `PROD_SSH=deploy@3.105.63.128`. The SSH key has a passphrase: `eval "$(ssh-agent -s)"
  && ssh-add` once per terminal. `PROD_DRY_RUN=1` prints the commands
- **Pipeline (stage 2, on the server since 2026-12-26):** image `ghcr.io/alexphillips05/btp-pipeline:<IMAGE_TAG>`
  (pulled by `deploy.sh`; `:local` = built on the server; `data_pipeline/Dockerfile`:
  Ubuntu 24.04, R 4.3.3 + fitzRoy 1.7.0, Python 3.12; models mounted read-only from `/srv/behindtheposts/models`),
  run by `deploy/run_job.sh <job>` under the lock `/srv/behindtheposts/pipeline.lock` with a Healthchecks check per
  job (`HC_<JOB>_URL` in `deploy/.env`; email + ntfy). Timers (AWST): `update-round` Mon and Tue 20:00,
  `update-injuries` Wed 19:00, `update-lineups` Thu and Fri 17:00, `pregame-scheduler` daily 06:00 (and 2 min after
  boot), which refreshes the fixture and sets `pregame` runs (`update_lineups.sh`) 50 minutes before each first bounce
  (`data_pipeline/pregame_times.py`, `PREGAME_MINUTES`). A job waits up to 2 h for the lock (pre-game 40 min).
  `update_round.sh` takes 5 min 28 s on the server, peak memory 908 MiB (resize to t4g.medium if a peak passes
  1.5 GiB); the AFL API player stats and coaches votes fetch only the latest season (`--full` / `--all` for every
  season: 11 min 27 s; once each off-season), and a fetch never empties a season the table holds. The fetches run
  before `load_matches.py` empties the player tables (empty from "Load matches" to "Load player match stats", no
  longer during the big fetches; was ~12 min over the tunnel). By hand:
  `sudo ./run_job.sh <job> [command...]` on the server. `./prod.sh run` is the fallback and holds the same lock
  (it refuses while a job runs). Pause the `btp pregame` check in the off-season
- **Backups:** nightly 03:00 AWST to `s3://btp-backups-xzrymn` (`deploy/backup.sh`, `btp-backup.timer`; `daily/` 15
  days, `weekly/` 57, `pre-migrate/` 31 by lifecycle rules; versioned, old versions kept 7 days; the role can't delete).
  Healthchecks.io check "btp backup" (1 day + 2 h grace) alerts by email and ntfy. Restore tested 2026-12-26 (40 tables
  matched)
- **Releases (stage 3):** a merge to `main` runs `.github/workflows/deploy.yml`: build `btp-api` and `btp-pipeline`
  on `ubuntu-24.04-arm`, push to ghcr.io tagged with the commit; role `btp-deploy` (GitHub OIDC, environment
  `production`, deployments from `main` only; trust policy `sub` = `repo:AlexPhillips05@167852656/behind-the-posts@1278978104:environment:production` (GitHub's immutable subject with owner and repo IDs, used since the 2026-12-27 rename; check `gh api repos/AlexPhillips05/behind-the-posts/actions/oidc/customization/sub` if AWS ever refuses the login); SSM `SendCommand` on this instance only) runs `deploy.sh <commit>` as root: under the pipeline
  lock (waits up to 2 h), code reset to the commit, images pulled, `IMAGE_TAG` set, pre-migrate backup + `prisma
  migrate deploy`, API restart, `/health` within 60 s; any failure restores the previous commit, tag and API.
  Then the Vercel deploy hook (main only). Rollback: Run workflow with `rollback_to` (no build, no migration) +
  Vercel Instant Rollback (Hobby: previous deployment only). Migrations are additive only (a column or table is
  dropped only in a later release, once nothing reads it). Failed migration: mark it rolled back in `_prisma_migrations` (runbook). By hand: see
  `deploy/README.md`. The PR template asks about migrations, live models and one-off steps. Model changes only
  between the Grand Final and Round 1
- **Releasing models and data (`release-command`, 2027-01-01):** a deploy moves code only. A change that retrains a model needs
  `./prod.sh record-models` (writes `deploy/models.sha256`, the checksums of the files live jobs read); one that needs live data
  recalculated needs a `deploy/releases/<date>-<name>.steps` file (format: `deploy/releases/README.md`; use the replay's `--rows`,
  the plain replay rewrites `fantasy_projection_live.joblib`). Both go in the same pull request. After the merge the developer runs
  `./prod.sh release` on `main`: waits for the deploy, shows the plan, asks for `live` once, uploads differing models, runs the steps
  live hasn't had (recorded in `/srv/behindtheposts/release-steps.done`, so a re-run carries on), compares with local. Each deploy
  warns on its GitHub run ("Live needs a release") when live's models or steps are behind. A new model file read by a live job needs a
  line in `models.sha256`
- **CI:** `.github/workflows/ci.yml` on pull requests: data_pipeline and backend pytest (Postgres service,
  `migrate:deploy:test`), frontend lint + typecheck + Vitest, R lint of changed R files, deploy-scripts
  (stand-in tests of deploy.sh, ssm-deploy.sh and prod.sh release, shellcheck, actionlint). Branch ruleset on `main`: pull request required, checks python / frontend / r-lint /
  deploy-scripts required, no force-push or deletion, admin bypass for emergencies
- **Uptime:** UptimeRobot (free) checks the site and `/health` (keyword `"database":"ok"`) every 5 minutes; email +
  the UptimeRobot phone app (webhooks, e.g. to ntfy, need a paid plan)

---

## Database

- **Engine:** PostgreSQL running natively in WSL2 Ubuntu
- **Database name:** `afl_analytics`
- **User:** `afl_user`
- **Connection string:** `postgresql://afl_user:<password>@localhost:5432/afl_analytics`
- **Test database:** `afl_analytics_test` (integration tests; emptied on every test run)
- Connection strings live in ONE gitignored file, `data_pipeline/.env` (template: `.env.example`), read by Python, R
  and Prisma — never hardcoded

### Starting PostgreSQL
```bash
sudo service postgresql start
```

### Schema
Owned by Prisma (`database/prisma/schema.prisma`); change it with `npm run migrate:dev -- --name <change>` in `database/`
(needs CREATEDB for the shadow database, already granted to `afl_user`). Tables:

| Table | Written by | Notes |
|---|---|---|
| `teams`, `venues` | `load_matches.py` | Synced from `elo/venues.py` (the source of truth) |
| `raw_afltables_results` | `fetch_results.R` | Raw fitzRoy rows, snake_case; fully replaced each fetch; no FKs |
| `matches` | `load_matches.py` | Clean, official round numbers; fully rebuilt each load (cascades to `elo_ratings`) |
| `elo_runs`, `elo_ratings` | `run_elo_history.py` | One run per config name ("tier0", "tuned"); per-match engine output |
| `raw_afltables_player_stats` | `fetch_player_stats.R` | Raw fitzRoy player-match rows, snake_case; fully replaced each fetch; no FKs |
| `team_match_stats` | `load_team_stats.py` | Player stats summed per team per match (exactly 2 per match); cascades from `matches` |
| `raw_afl_fixture` | `fetch_fixture.R` | Raw AFL API fixture rows (incl. placeholder finals); fully replaced each fetch; no FKs |
| `fixtures` | `load_fixture.py` | Upserted, never deleted; AFL Tables names; `match_id` links played games (nulled when matches are rebuilt, re-linked by `load_fixture.py`) |
| `predictions` | `predict_round.py`, `seed_backtest.py` | One per fixture per source (`live` / `backtest`); a live row locks at first bounce (or when its result arrives) and never changes; also lineup adjustment per side (`home_lineup`/`away_lineup`, Elo points), `lineup_source` (sheet/expected/none) and `lineup_notes` (live only); `pred_total`, `margin_spread` and `rain_points` (predicted points, margin range, points taken off for rain; null without the scores model, or without rain) |
| `elo_current` | `predict_round.py` | Each team's Elo rating (TUNED_CONFIG) after the latest match |
| `ladder_projections` | `predict_round.py`, `project_ladder.py`, `seed_ladder_backtest.py` | One row per season × `after_round` (−1 pre-season) × `source` (`live` / `backtest`) × club: expected wins/points/percentage, finals/top-4/first chances, finishing-place shares; a live run replaces only its round; `seed_ladder_backtest.py` replaces every backtest row |
| `finals_projections` | `predict_round.py`, `project_ladder.py`, `seed_ladder_backtest.py` | One row per season × `after_round` (past the last home-and-away round: one per finals week) × `source` × club: chances of finals, top 4, last 8 (= finals before 2026), last 6, preliminary final, Grand Final, flag |
| `rating_scale` | `predict_round.py` | One row: points of predicted margin per Elo point (margin model's `elo_diff` slope, or Elo's own scale) |
| `elo_season_ratings` | `predict_round.py` | Each club's rating for its next game in the latest fixtured season (carried over before it starts) |
| `raw_afl_player_stats` | `fetch_player_stats_afl.R` | AFL API player stats per player per match, 2012 onwards (incl. `kick_ins_play_on` 2021+, `ruck_contests` 2012+); values untouched apart from renaming; latest season replaced each fetch (`--all`: every season); refuses to empty a stored season; no FKs |
| `raw_coaches_votes` | `fetch_coaches_votes.R` | AFL Coaches Association votes (5-4-3-2-1) for home-and-away games as fitzRoy returns them; `round_index` = position in the season; latest season replaced each fetch (`--all`: every season); refuses to empty a stored season; no FKs |
| `players` | `load_player_matches.py`, `load_fantasy_lists.py` | AFL API players; upserted, never deleted (estimates reference them); the lists load adds `date_of_birth`, `debut_year`, `draft_year` (the AFL position stays in `raw_afl_squads`) |
| `player_matches` | `load_player_matches.py` | One row per player per played match (2012+) with coaches and Brownlow votes, and role stats (CBAs, kick-ins and `kick_ins_play_on` 2021+, `ruck_contests` 2012+); rebuilt each load; cascades from `matches` |
| `brownlow_projections` | `project_brownlow.py`, `replay_brownlow.py` | One row per season x round x source x player (contenders with p_win > 0 plus the top 30): votes so far, expected total, 10th/90th pct, p_win (null if ineligible), p_top3; live re-run replaces that round only, replay replaces all backtest rows |
| `raw_afl_lineups` | `fetch_lineups.R` | Next round's team sheets (AFL API); fully replaced each fetch; no FKs |
| `fantasy_estimates` | `project_fantasy.py`, `seed_fantasy_backtest.py`, `adjust_fantasy_weather.py` | One per player per fixture per source (`live` / `backtest`); live rows rewritten until first bounce, then locked; keyed by fixture; `wet_expected_score` = the wet-adjusted expected score (5mm+ rain; null otherwise) |
| `raw_afl_squads` | `fetch_squads.R` | AFL API club lists per season; the latest season replaced each run (`--all`: 2012 on); no FKs |
| `raw_afl_fantasy_players` | `fetch_fantasy_players.R` | The AFL Fantasy player file (positions, status, projection); fully replaced each fetch; no FKs |
| `club_lists` | `load_fantasy_lists.py` | Who is on each club's list each season (2012–2027); replaced per season |
| `fantasy_positions` | `load_fantasy_lists.py` | AFL Fantasy positions (1–3 of DEF/MID/RUC/FWD); a row only when a player's positions change; `fallback` = our line, not AFL Fantasy's |
| `raw_fantasy_position_lists` | `fetch_fantasy_position_lists.R` | AFL Fantasy's pre-season positions per season from the yearly articles (AFL.com.au 2024+, DreamTeamTalk 2022–2023), as printed; a season's rows replaced when fetched; no FKs |
| `raw_afl_injury_list` | `fetch_injury_list.R` | The AFL.com.au injury list as printed, per snapshot ("Updated:" date) and source (live / wayback capture); replaced per date and source; no FKs |
| `injury_reports` | `load_injury_list.py` | Injury list rows matched to players, estimated return parsed (kind test/tbc/weeks/season, weeks_lo/hi); a snapshot's rows replaced when reloaded |
| `fantasy_benchmarks` | `load_fantasy_lists.py` | AFL Fantasy's own projection and status per player, one snapshot per season x next round |
| `fantasy_season_projections` | `project_fantasy_season.py`, `replay_fantasy_season.py` | Per player per after-round (−1 = pre-season) x source: expected season average and total, 10–90% ranges, games, chance of playing, `p_avg_100` (chance of a 100+ season average); home-and-away games only |
| `fantasy_round_projections` | `project_fantasy_season.py` | Live per-round projections for the rest of the season (replaced each run); a bye has no fixture |
| `brownlow_estimates` | `estimate_brownlow.py`, `seed_brownlow_backtest.py` | One per player per home-and-away game per source (`live` / `backtest`): p3/p2/p1, expected votes; keyed by fixture (not match) so rebuilding matches keeps locked live rows; a live row is written once and never changed |
| `raw_squiggle_tips` | `fetch_market_tips.R` | Squiggle API tips from source 5 "Punters" (bookmakers' consensus), as returned; a season's rows replaced when fetched; no FKs |
| `market_tips` | `load_market_tips.py` | One per fixture per source (`punters`): the market's home win chance and margin; rebuilt from the raw rows each load; display only |
| `raw_venue_weather` | `fetch_weather.R` | Daily rain (mm) and max wind (km/h) per open-air ground (AFL Tables name) per local date, `kind` observed (archive) / forecast; a ground's forecast rows replaced per fetch, observed upserted; no FKs |
| `fixture_weather` | `load_weather.py` | One per fixture at an open-air ground with weather: observed once the archive has the day, else the forecast; rebuilt each load |
| `fantasy_market_ranks` | `load_market_ranks.py` | Rankings lists for the mock draft, per player per source (`source1` / `source2`) per season and `as_of`; only the blend with our average is served (`market_rank`) |
| `fantasy_adp` | (none yet: empty) | ADP per player per platform (`afl` / `keeper`) per `as_of`; the latest `as_of` per platform is served as `adp` on `/api/fantasy/players` |
| `player_trends` | `project_trends.py`, `seed_trends_backtest.py` | Per season x after-round (−1 = pre-season) x window (`window_games`) x source (`live` / `backtest`) x listed player: games, season/recent fantasy points, every measure's season and recent values (`measures` jsonb), `unusual` (largest standardised gap, signed; in the impact's direction when the model is used), `drivers` (jsonb), `impact` (lasting impact; filled in-season, null pre-season), `prior_games` (last-season games in the baseline), `last_round`, `games_missed`; the "model agrees" cue is computed in `frontend/lib/trends.ts` (`agrees`), not stored; live re-run replaces that round only |

R and Python never create or alter tables. R must never use `dbWriteTable(overwrite = TRUE)`.

---

## Data Sources

| Source | Access Method | Used For | Notes |
|---|---|---|---|
| fitzRoy (R package) | `library(fitzRoy)` | Historical match results, player stats, fixtures, ladder | Primary extraction tool (see the coaches-votes note below) |
| Fryzigg API | via fitzRoy `fetch_player_stats_fryzigg()` | Rich historical player stats (81 columns) | Does NOT update in-season — training data only |
| Open-Meteo | direct HTTP (`fetch_weather.R`, httr2): archive + forecast APIs by ground coordinates | Daily rain and wind at each open-air ground (wet tags, wet-adjusted fantasy scores) | Free for non-commercial use, no key; a per-minute limit weighted by the data asked for (the backfill pauses between grounds) |
| Squiggle API | direct HTTP (`fetch_market_tips.R`, httr2) | The bookmakers' tips ("Punters", source 5) shown beside ours | Free; commercial use allowed. Rules: a User-Agent with a contact (contact@behindtheposts.au), cache, no polling. Fixtures, scores and ladder still come from fitzRoy/AFL API |
| AFL official API | `aflapi.afl.com.au/afl/v2/` | Fixtures, results, ladder | Undocumented, can break without notice, could be used for live data? |
| AFL Fantasy player file | `fantasy.afl.com.au/data/afl/players.json` (via `fetch_fantasy_players.R`) | Fantasy positions, status, AFL Fantasy's own projection | Public, undocumented. **Treated as dead** (not updated at all in 2026; no known replacement): don't plan on it for positions, injuries or benchmarks |
| FootyWire | Previously via fitzRoy | Player stats | **BLOCKED** — FootyWire now blocks automated scraping via ModSecurity/Cloudflare. Do not attempt. |
| Champion Data API | Commercial only | Full live player stats | Restricted to AFL-accredited organisations — not accessible |

### Coaches votes note
`fetch_coaches_votes()` mislabels rounds above 23 since 2023, so `fetch_coaches_votes.R` calls
`fitzRoy:::scrape_coaches_votes(season, round, "AFLM", FALSE)` per played round. An unpublished round returns the latest
published round's page, so a round repeating the previous round's games is dropped as not published. Linking quirks
(team pair either way round, Opening Round postponements, duplicate names, source corrections) live in
`brownlow/names.py`.

Source and timing: fitzRoy scrapes the AFL Coaches Association leaderboard (aflcoaches.com.au) live on each run, so
there is no lag beyond the AFLCA's own posting. The developer believes a round's votes are usually posted on the Monday
evening after it (unconfirmed). Live Brownlow estimates and the projection need them, so run `./update_round.sh` after
that (a run before it leaves the round's games "awaiting" and the /brownlow page on the previous round).

### FootyWire Note
All FootyWire-based fitzRoy functions are **non-functional** due to Cloudflare blocking. These include:
- `fetch_fantasy_scores()`
- `fetch_supercoach_scores()`
- `fetch_betting_odds_footywire()`
- `fetch_awards_brownlow()`
- `fetch_rising_star()`
- `fetch_outofcontract()`

These are commented out in `exploreFitzRoy.R` with explanation.

---

## Git Branching Strategy

Solo project, so there's no `dev` integration branch: feature branches come off `main` and merge back into `main`.

```
main        — always working; merge a feature branch in once its tests pass
├── elo-engine-core                  ✅ merged (core Elo engine)
├── elo-historical-run               ✅ merged (AFL Tables adapter, historical run)
├── elo-venue-hga                    ✅ merged (Venue Adjustment Index)
├── elo-optimisation                 ✅ merged (two-stage constant tuning)
├── db-schema                        ✅ merged (Prisma schema, PostgreSQL pipeline)
├── rolling-features                 ✅ merged (team stats + Layer 2 features)
├── xgboost-model                    ✅ merged (Layer 2 model evaluation; verdict: keep Elo baseline)
├── versus-elo-expectation           ✅ merged (form_vs_elo_diff + separate probability source)
├── predictions-api                  ✅ merged (fixtures, locked live tips, backtest, FastAPI)
├── frontend-home                    ✅ merged (home, About, style guide: The Guernsey design)
├── frontend-improvements            ✅ merged (colour mode, clash colours, round score, Behind the Posts logo)
├── future-planning                  ✅ merged (Ladder, Brownlow, Fantasy menu items as coming soon pages)
├── frontend-ladder                  ✅ merged (projected ladder)
├── ladder-calibration               ✅ merged (projected ladder calibration)
├── frontend-polish                  ✅ merged (colours, byes, tip markers, logo)
├── ratings-page                     ✅ merged (team ratings page + ladder rating column)
├── frontend-polish-2                ✅ merged (ladder Points/Elo switch, ink focus ring, About sub-pages)
├── brownlow-votes                   ✅ merged (Brownlow vote model: player data, per-game vote estimates)
├── brownlow-projection              ✅ merged (Brownlow projection: count simulation, replay, API)
├── frontend-brownlow                ✅ merged (/brownlow count sheet, /about/brownlow, sheet and games API routes)
├── fantasy-model                    ✅ merged (lineups, per-game AFL Fantasy projection)
├── fantasy-projections              ✅ merged (season projection, chance of playing, positions, draft-league rankings API)
├── fantasy-frontend                 ✅ merged (/fantasy scoresheet table, player panel, /about/fantasy, round API additions)
├── fantasy-polish                   ✅ merged (season positions from the yearly articles, position chip colours)
├── tips-experimental                ✅ merged (lineup-aware tipping)
├── fantasy-draft-mode               ✅ merged (draft mode, your rankings CSV, export CSV)
├── fantasy-improvements-2           ✅ merged (spec 5 ramp-up; development adjustment not adopted; last-season column; player trends)
├── model-tweaks                     ✅ merged (Squiggle comparison; mid-season K, margin shrink and attack/defence ratings tried, none adopted)
├── fantasy-pre-draft-list           ✅ merged (pre-draft list, ADP table, My list in draft mode)
├── fantasy-role-data                ✅ merged (/fantasy/data: fantasy points, CBAs, kick-ins, ruck contests; two new player_matches columns)
├── cleanup                          ✅ merged (ladder movement markers; bookmakers' record; ladder replays with lineups; wet weather on This round)
├── hosting-stage-1                  ✅ merged (API key, name guard, Dockerfile, compose, prod.sh, backups, CI)
├── hosting-aws                      ✅ merged (backups to S3 through the server's IAM role)
├── hosting-followups                ✅ merged (site live; migrate image node:24, LF line endings, server runbook, Hosting section)
├── hosting-stage-2                  ✅ merged (pipeline on the server: image, timers, pre-game scheduler, latest-season fetches)
├── vercel-analytics                 ✅ merged (Vercel Web Analytics + Speed Insights; stage 2 docs)
├── hosting-stage-3                  ✅ merged (deploy workflow, deploy.sh through SSM, Next.js 16.5.3, branch ruleset, uptime)
├── stage-3-proven                   ✅ merged (stage 3 live proof notes; second automated deploy)
├── hosting-tidy                     ✅ merged (rollback rehearsal noted; GitHub actions on Node 24 majors)
├── readme                           ✅ merged (README for the repo's front page)
├── repo-rename                      ✅ merged (repo renamed behind-the-posts; OIDC trust uses GitHub's immutable subject)
├── squiggle-feed                    ✅ merged (public tips feed for Squiggle: /api/squiggle/tips)
├── backlog-implementation           ✅ merged (backlog ideas: defence vs position, DPP watch; phone Fantasy menu; Player trends leaves out injured players)
├── backlog-implementation-2         ✅ merged (fantasy teammates in and out; between-season correction not adopted; with / without)
├── fantasy-mock-draft               ✅ merged (mock draft against computer teams)
├── general-refinements              ✅ merged (club guernseys and colours, This round table, mock draft sounds, changelog, support page)
├── general-refinements-2            ✅ merged (bye planner, byes in the draft tools, colour switch without the device icon, wider jerseys on the tip bars)
├── fantasy-projection-level         ✅ merged (season model for averages, chance of playing v4, chance of averaging 100+; league level and low-minutes weight not adopted)
├── release-command                  ✅ merged (./prod.sh release: models and live data after a deploy; the deploy warns when live is behind)
├── fantasy-average-noise            ✅ merged (projected averages without simulation noise, the same on live and local)
├── tip-experiments                  ✅ merged (list strength, travel and finals tested, none adopted; predicted scores, with rain, and margin ranges; tablet tips layout; hot / cold on the pre-draft list)
├── finals-chances                   ← CURRENT (premiership chances, season chances, tips that differ from the bookmakers, game marks, glossary)
└── ...
```

### Rules
- Never commit directly to `main`
- After every change, update the changelog (`frontend/lib/changelog.ts`) if it added a feature or changed a model, and check its date is the day of the merge
- Branch naming: `feature/`, `fix/`, `chore/`
- Each branch = one discrete unit of work (1-3 days max)
- Branch off `main`, merge back to `main` when the work is tested
- **The developer stages and commits manually.** Don't `git add` or `git commit` unless asked

---

## Model Architecture

### Game Outcome Model (in progress)

This is WIP and flexible to change, values are just suggestions and subject to change

Two-layer architecture:

**Layer 1 — Elo Engine** (`data_pipeline/elo/` package; `EloEngine` in `engine.py`)
- `EloConfig.lineup_beta` and `MatchResult.lineup_diff` (both default 0, so the engine is unchanged) let the expected result include a lineup gap; phase 2 tested them and did not adopt (see Lineup-aware tipping)
- Single Elo rating per team (split offensive/defensive later)
- Starting rating: 1500
- Season carryover: 72% of deviation from 1500 carries over; 28% reverts to mean — *(Tier-0 placeholder; see rationale below)*
- Variable K-factor via continuous decay curve, not stepwise bands — see K-Factor Schedule
- Venue-specific HGA (not flat) — **Venue Adjustment Index (VAI)** per team per venue
- Margin of victory multiplier with diminishing returns + autocorrelation correction — see MoV Dampening
- Scoring shots weighted more than final score (accuracy is partially random)
- **Match outcome for rating updates is judged on the adjusted margin (not the scoreboard), and is continuous.** It isn't a
  hard win/draw/loss. See Soft Match Outcome below. The scoreboard's influence is set by one dial only, `actual_score_weight` in
  the scoring-shot blend. Don't add a separate scoreboard-based W/L rule
- Input must be in chronological order. The engine doesn't sort, but it raises on out-of-order seasons or dates
- Exclude: Essendon 2016 (doping), COVID-affected 2020 rounds from *parameter optimisation* only. The engine still
  processes those matches, because other teams' ratings depend on them

> **Note on Tier-0 constants:** every numeric constant in this section is an independently-reasoned
> starting value, not an empirically fitted one. Each is tagged **Tier-0** with its own rationale.
> Real calibration against historical data happens on `feature/elo-optimisation`. See
> `docs/superpowers/specs/2026-07-11-elo-engine-differentiation-design.md` for the full reasoning
> and how these differ from the source models studied (below in Prior Art & Differentiation).

**Layer 2 — Margin model** (`layer2/`, evaluated 2026-11-18)
- Inputs: `build_features` (Elo/VAI, rest/bye, season-reset rolling form); target `target_home_margin`
- Contenders: Elo baseline (linear on elo_diff + vai_diff), Ridge, XGBoost (xgboost-cpu 3.4.1)
- **Margin and win probability are chosen separately** (decided 2026-11-18):
  - Margin: the candidate (Ridge or XGBoost, lower CV MAE) must beat the Elo baseline in CV by ≥ 2 standard errors of
    the per-game paired difference in absolute error (`MIN_Z`), and still be lower on holdout MAE. Noise-level wins go
    to the simpler model
  - Probability: default is the Elo engine's own `elo_home_win_prob` (tuned directly on bits). A margin curve
    `1 / (1 + exp(-margin / s))` (`s` fitted on out-of-fold predictions) replaces it only if better on bits in CV and holdout
- Protocol: Stage A Elo features; walk-forward CV (validate 2014–2019, 2021); the 2022–2026 holdout only confirms. It has
  been looked at twice (`holdout_looks` in `layer2_report.json`); the next unseen season is the real test
- **xgboost-model:** KEEP ELO BASELINE. Holdout MAE 25.98 / 26.06 / 25.93 (baseline / Ridge / XGBoost); the Elo engine's
  probability scored best on bits (0.1805 vs 0.1776 for the best margin curve)
- **versus-elo-expectation** (adds `form_vs_elo_diff`): margin KEEP ELO BASELINE (XGBoost CV MAE −0.048, SE 0.164,
  z −0.30; holdout 25.92 vs 25.98); probability KEEP ELO ENGINE (holdout bits 0.1805). The feature improves Ridge and
  XGBoost CV MAE by only ~0.02. Next ideas: information beyond results (team selection; player data is currently
  excluded; built since as lineup-aware tipping, see Current Status), or improving Elo itself, which under-reacts early in the season
- Temporal cross-validation only (never shuffle — must train on past, predict future)

### Tuned values (Tier-1) — `elo/tuned.py`
Tuned 2026-11-18 by `tune_elo.py` (coordinate search on bits/game). Stage A: 2010–2021, holdout 2022–2026
bits 0.1713 → 0.1805. Stage B (these values): 2010–2026; no setting drifted from Stage A. Use `TUNED_CONFIG` for real
predictions; the Tier-0 sections below document the reasoned baseline (`EloConfig()` defaults).

| Setting | Tier-0 | Tuned | Sensitivity (bits range) |
|---|---|---|---|
| outcome_scale | 6 | **18** | 0.053 (largest) |
| k_late | 22 | **26** | 0.017 |
| tau | 7 | **2** | 0.013 |
| k_early | 38 | **88** | 0.007 |
| carryover | 0.72 | **0.80** | 0.006 |
| mov_scale | 6 | **4.5** | 0.005 |
| mov_correction | 0.0012 | **0** (off) | 0.005 |
| scoring_shot_weight | 0.65 | **0.80** | 0.003 |
| home_state_bonus | 45 | **55** | 0.003 |
| vai_learning_rate | 0.10 | **0.075** | 0.003 |
| vai_carryover | 0.9 | **1.0** (no fade) | 0.001 |
| mov_floor | 0.5 | unchanged | 0.003 |
| home_label_bonus | 20 | unchanged | 0.002 |
| finals_k | 34 | unchanged | < 0.001 |

**Reading it:** the data prefers softer outcomes (`outcome_scale` 18) with a big early-season K that decays fast
(`k_early` 88, `tau` 2): ratings re-sort hard in the first rounds, then settle. The winner-side autocorrelation
correction adds nothing on bits (`mov_correction` → 0), and scoring shots deserve even more weight (80/20).

**Against the Squiggle leaderboard (2026-12-23; backtest vs live models, all games incl. finals):** bits rank 1, 2, 10,
16, 23 for 2022–2026 (ours 45.9 / 34.5 / 28.8 / 46.0 / 45.9; field median 36.4 / 27.5 / 27.5 / 46.7 / 49.6); MAE ranks
1, 13, 13, 15, 17; 2026 tips 161 (rank 4) vs 153.8 expected from our own probabilities (luck). Probabilities are well
calibrated (best pooled temperature 1.06: +0.5 bits over five seasons, not worth fitting). The 2026 bits gap to the
Aggregate (−5.5, SE 3.0) came mostly from games where we were more confident than the field (−4.3 bits on 55 games,
rounds 6–18). Bookmakers (Squiggle "Punters") over 2022–2026: bits 210.6 vs ours 201.0 (we led 2022–23, they led
2025–26); a 50/50 blend 209.3. Odds stay excluded (model independence).

**Tried and not adopted (2026-12-23, walk-forward CV on the usual 1,426 games, K settings re-tuned per fold):**
- Higher mid-season K: a second, slower decay `k_mid·exp(−r/tau_mid)` added to the curve. Training data chose
  `k_mid` = 0 in 6 of 7 folds; CV bits −0.0005/game (z −2.4, worse), MAE +0.003. A full grid (k_mid 8–32, tau_mid
  6–40, `k_late` re-tuned) made rounds 6–18 worse even in-sample (−0.002 to −0.005 bits/game). Elo already reacts to
  results about as well as it can; the field's mid-season edge is information beyond results
- Margin shrink: out-of-fold actual-on-predicted slope 0.91 in CV (0.79–1.02 by season; holdout 0.88–0.97), but a
  shrink fitted on earlier folds only gives MAE −0.022 (SE 0.061). Not adopted

### Season Carryover — Tier-0
```python
carryover = 0.72   # 72% of deviation from 1500 carries into next season
reversion = 0.28   # 28% reverts to mean
```
**Rationale:** AFL list turnover between seasons is comparatively low, multi-year player contracts
and a trade/draft period that typically reshapes only a minority of any club's senior list each
off-season so a higher-than-generic carryover fraction is defensible on its own terms.

### K-Factor Schedule — Tier-0 (continuous decay, not stepwise bands)
```python
def k_factor(round_number: int) -> float:
    K_EARLY, K_LATE, TAU = 38.0, 22.0, 7.0
    return K_LATE + (K_EARLY - K_LATE) * exp(-round_number / TAU)

FINALS_K = 34.0  # fixed, not part of the decay curve
```
- `K_EARLY = 38`: round-1 reactivity — off-season roster/coaching uncertainty is high
- `K_LATE = 22`: settled, late-season value — ratings have converged
- `TAU = 7`: decay constant — curve reaches ~`K_LATE` by round 20-21
- `FINALS_K = 34`: finals sample size per team is tiny (1-4 games), so we don't want round-1-level
  reactivity, but stakes/intensity justify more than the fully-settled late-season value

### Scoring Shots Adjustment — Tier-0
```python
expected_points_per_shot = league_avg_conversion * 6 + (1 - league_avg_conversion) * 1
adjusted_score = 0.65 * (scoring_shots * expected_points_per_shot) + 0.35 * actual_score
# league_avg_conversion: fraction of scoring shots that are goals, computed by the engine
# from this project's own data, using COMPLETED PRIOR SEASONS ONLY (no look-ahead leakage).
# NOT hardcoded from a published figure. Fallback 0.50 until one season has been processed;
# can be pinned via EloConfig(league_avg_conversion=...).
# scoring_shots = goals + behinds
```
**Rationale for 65/35 (vs. an even split or heavier scoring-shot weighting):** conversion (set-shot
accuracy) has a real skill component — it isn't purely random variance — so actual score deserves
meaningful weight, not just a quarter.

**Unit note:** `league_avg_conversion` is a goal-conversion *fraction* (~0.5), not a points value, so
it's converted to `expected_points_per_shot` (goal=6, behind=1) before blending with `actual_score` —
both terms must be in points for the blend weights to mean what they say.

### Soft Match Outcome — Tier-0
```python
actual_home = 1 / (1 + exp(-adjusted_margin / outcome_scale))   # replaces hard 1 / 0.5 / 0
outcome_scale = 6.0   # one goal: ±6pt adjusted margin ≈ 0.73/0.27, ±18pt ≈ 0.95/0.05
rating_change = K * mov_multiplier * (actual_home - expected_home)
```
**Rationale:** with a hard win/loss, two near-identical close games either side of zero swing ratings in
opposite directions (about ±16 points). A logistic outcome makes close games, where scoreboard and scoring
shots most often disagree, move ratings only slightly. Example: 12.2 (74) d. 9.14 (68) has adjusted margin
−18.4, which gives an outcome of ≈0.04, so it's rated a clear loss for the scoreboard winner (9 fewer scoring shots).
**To check once real data is loaded:** how often the scoreboard winner and the adjusted-margin winner disagree.

### Venue Adjustment Index (VAI) — Tier-0
```python
VAI(team, venue) = base + tweak(team, venue)
base  = home_label_bonus (20) if listed home team
      + home_state_bonus (45) if venue is in the team's home state   # elo/venues.py tables
tweak += 0.10 * rating_change after each match (home +, away −); tweaks × 0.9 between seasons
effective_diff = (R_home + VAI_home) − (R_away + VAI_away)   # used for win prob and MoV dampening
```
**Rationale:** from this project's 2000–2026 data, same-state home teams win 53.2% (≈ +22 Elo, the label effect) and
interstate home teams win 59.6% (≈ +67 Elo). Most team–venue pairs are sparse (median 11 games), so the learned
tweak is small and the base value carries rarely seen pairs. Unknown venue (`None`) → no VAI. Unknown venue or
team *name* → `ValueError`: add new grounds and teams to `elo/venues.py` (e.g. Tasmania from 2028).

### MoV Dampening + Autocorrelation Correction — Tier-0
```python
winner_elo_diff = elo_diff_pre_game * sign(margin)   # +ve = favourite won; 0 for a draw
mov_multiplier = (ln(1 + |margin| / S) + F) / (1 + C * max(0, winner_elo_diff))
S = 6      # AFL goal value — scales margin in "goals-equivalent" units
C = 0.0012 # autocorrelation correction strength
F = 0.5    # floor ≈ log term for a ~4pt margin, so draws/narrow results aren't weighted zero
```
Diminishing returns on margin size, plus a correction so an "expected" blowout (large pre-game Elo
gap) moves ratings less than an upset margin of the same size. Only favourite wins are dampened, and the
clamp keeps the denominator at 1 or more. The floor means a favourite held to a draw still loses rating.
(Revised 2026-11-14: the earlier `abs(elo_diff)` version dampened upsets too, and gave draws zero weight.)

**Calibration note:** resolved on `elo-optimisation`. Tuning set `mov_correction` to 0 and softened outcomes instead
(see Tuned values above).

Deliberately not the well-known
FiveThirtyEight NFL Elo shape (`ln(|MOV|+1) * 2.2/(elo_diff*0.001+2.2)`) — same principle, different
scaling basis and constants, derived independently for AFL.

### Rest Feature — Tier-0
```python
# Do NOT treat rest linearly
# Any break > 10 days = is_off_bye = True (binary flag)
# Not "extra rest" — teams often come out sluggish after a bye
rest_diff = home_days_rest - away_days_rest  # both capped at 9 days
```
**Rationale for >10 (not >9):** ordinary AFL round-to-round gaps already vary between 4 and 8 days
depending on Thursday/Friday/Sunday scheduling. A >9-day cutoff risks catching normal weekend-to-weekend
gaps that aren't bye-affected; >10 days more cleanly isolates genuine bye-round gaps (typically 13+
days). The separate 9-day cap on `rest_diff` is unchanged — it limits outlier influence on the
differential feature, a different concern from identifying bye rounds.

### Features for Layer 2 (`features/build.py`; home minus away; pre-match information only)
| Feature | Definition / source |
|---|---|
| `elo_diff`, `vai_diff`, `elo_home_win_prob` | EloEngine run with a chosen config (`build_features(..., elo_config)`) |
| `home_days_rest`, `away_days_rest`, `rest_diff` | Days since previous game **this season** (first game: empty); diff of rests capped at 9 |
| `home_off_bye`, `away_off_bye` | Rest > 10 days |
| `form_<v>_diff` | Weighted average (5-game half-life) of v over the team's **earlier games this season**, home − away; v = margin, win, inside_50s_net, contested_poss_net, clearances_net, i50_efficiency (scoring shots / inside 50s), kicking_efficiency (goals / scoring shots) |
| `form_vs_elo_diff` | Same rolling form of `vs_elo` = adjusted margin − Elo's expected margin (`outcome_scale × logit(expected win prob)`): how much a team has recently beaten Elo's expectation. Strongest feature after Elo (+0.098 on 2010–2021; +0.15 in rounds 0–5) |
| `home_games_this_season`, `away_games_this_season`, `is_final` | Context |

**Rolling form resets each season** (decided 2026-11-18): over 2010–2021, last season's closing form correlates +0.24
with early-season margins on its own, but −0.03 once Elo is accounted for (−0.21 in Round 1), because Elo already carries
team strength over. "I50/R50 efficiency" became `i50_efficiency` (rebound 50s largely mirror the opponent's inside 50s).
Team stats come from AFL Tables player stats (`fetch_player_stats.R`), not `fetch_team_stats()` (season totals only).
For an honest Layer 2 holdout, build features with the Stage A Elo settings (`TUNED_CONFIG` with `home_label_bonus=15`),
since `TUNED_CONFIG` itself was refitted on 2022–2026.

### Exclusions (deliberate)
- **No bookmaker odds as inputs** — model independence (the tips page shows the market's tips beside ours for comparison only)
- **Individual player stats in the tipping model: lineup adjustment only** (decided 2026-12-18, `tips-experimental`; Elo and the margin model stay team-level, the lineup shifts each side's Elo) — team aggregates are otherwise more robust and available earlier
- **No weather data in the tipping model** — checked 2026-12-25 on the 2022-2026 backtest: no tip/bits effect, at most 0.06 MAE from shrinking wet margins. Fantasy This round does use it (wet adjustment, adopted), and so do the predicted scores (the total only)

### Evaluation Metrics
- The values are subject to change and are placeholder for now
- MAE (target: < 28 points)
- Tipping accuracy (target: > 67%)
- Bits score (Monash probabilistic metric — rewards calibrated probabilities)
- Benchmarked against Squiggle leaderboard

### Historical Data Range
- **Elo initialisation:** Pull data from 2000 to warm up ratings
- **Model training:** 2010 to present
- **Rationale:** Ratings well-calibrated by 2010; avoids cold-start noise
- This might not be possible depending on data sources and how far back they have data

---

## Future Models (not started)

### Brownlow Vote Projections
- Spec 1 built (`brownlow-votes`; see Current Status and `docs/superpowers/specs/2026-12-12-brownlow-votes-design.md`):
  per-game 3-2-1 estimates from a Plackett–Luce ranking model, not regression
- Spec 2a built (`brownlow-projection`: rest-of-season projection, count simulation, replay, API)
- Spec 2b built (`frontend-brownlow`: the `/brownlow` count sheet, `/about/brownlow`, sheet and games API routes)
- Next ideas (not started): live count-night mode, a full race chart
- Note: umpire biases are significant (2026 was the first season umpires saw stats)

### AFL Fantasy / SuperCoach Projections
- Spec 1 built (`fantasy-model`: lineups + per-game fantasy projection, backtest); spec 2 built (`fantasy-projections`: season projection, rankings API); spec 3 built (`fantasy-frontend`: `/fantasy` page, `/about/fantasy`); draft mode built (`fantasy-draft-mode`: mark taken / your team, your rankings CSV, export); pre-draft list built (`fantasy-pre-draft-list`); mock draft built (`fantasy-mock-draft`); next: model follow-ups (availability random effect, stats-based role, per-game range width)
- Estimate per-player statistical output per game
- Apply Fantasy/SuperCoach scoring formula to projected stats
- Requires: player-level historical stats, opposition matchup data, team game plan model
- Data source: Fryzigg (historical), AFL API (in-season), DFS Australia or other similar fan websites (in-season)

---

## Key Design Principles

1. **Data never goes to GitHub** — PostgreSQL is the source of truth; ingestion scripts recreate it
2. **R extracts, Python processes** — R writes to PostgreSQL via RPostgres; Python reads for ML
3. **Separate venvs** — `backend/` and `data_pipeline/` have independent Python environments
4. **No data leakage** — all EWMA features use `.shift(1)` / computed strictly from prior games
5. **Schema first** — always design the database schema before writing ingestion scripts
6. **Temporal CV only** — never shuffle data when cross-validating; always train on past, predict future
7. **Holdout, then refit** — Development (tuning, feature and model selection) uses 2010–2021 only, with temporal
   CV inside it. 2022–2026 is scored once to give the honest performance estimate and to decide adoption. Models are
   then refit on all seasons for live use; the next unseen season is the real test
8. **Tips are a permanent record** — a live tip is re-predicted until first bounce (or until its result arrives), then
   locked and never changed. Season accuracy counts locked tips only; backtest tips are stored and labelled separately

---

## Prior Art & Differentiation

Ideas below were studied to learn the domain. Each row states the concept taken and specifically how
this project's implementation differs — different constants (independently reasoned, not copied),
different naming, or a different formula shape. Full reasoning in
`docs/superpowers/specs/2026-07-11-elo-engine-differentiation-design.md`.

| Model | Concept Studied | How This Project Differs |
|---|---|---|
| MatterOfStats (MoSHBODS) | Separate offensive/defensive ratings; scoring shots > final score; VPVs; variable k; 6-year window | Renamed VPV → Venue Adjustment Index (VAI); own scoring-shot blend (65/35 vs. their split) and a computed-not-hardcoded conversion constant; K-factor is a continuous decay curve, not a variable-k lookup |
| Waynealytics | Two-layer Elo + XGBoost architecture; exclude bookmaker odds; venue-specific HGA | Same two-layer shape (standard, not source-specific) and same exclusion of odds; venue HGA renamed and computed independently |
| The Footycast | Pure Elo with Occam's Razor philosophy; margin → probability via calibrated sigmoid | Retained the sigmoid-calibration approach for win probability; MoV dampening formula built independently rather than adapted from any single source |
| Betfair Data Scientists | EWM rolling averages; head-to-head form; efficiency features; feature differential approach | Rolling-feature technique kept (EWMA differentials are a standard approach), specific features/half-life chosen for this project's Layer 2 |
| Betfair Brownlow Tutorial | Brownlow as ranking problem, not regression | Framing adopted; not yet designed in detail (future model) |

---

## Developer Notes

- Developer is based in Perth, WA — time zone AWST (UTC+8)
- AFL season runs approximately March to September
- "AFLM" is the competition code for AFL Men's used in fitzRoy
- Round numbers in AFL go 1-24 (home & away) + finals (QF, EF, SF, PF, GF)
- Since 2024 there is an Opening Round before Round 1. Represent it as `round_number = 0` (the K-factor curve starts at round 0)
- Note for season 2026 and onwards there is a wildcard round WC before the first week of finals. Treat it as a final (`is_final = True`)
- Finals are not numbered rounds — handle separately in all round-based logic (`MatchResult.is_final`)
- Essendon 2016 and COVID 2020 are known data anomalies — exclude from parameter optimisation
- FootyWire is blocked — do not suggest FootyWire-based solutions
- Champion Data API is not accessible — do not suggest it

### Brownlow ineligible players
- Suspended players still poll votes but can't win. Add one line per confirmed suspension to `INELIGIBLE` in
  `data_pipeline/brownlow_projection/eligibility.py`, `from_round` = round of the incident; delete it if overturned
