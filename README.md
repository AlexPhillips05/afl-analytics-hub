<h1>
  <a href="https://www.behindtheposts.au"><img src="branding/readme-banner.png" alt="Behind the Posts" width="100%"></a>
</h1>

**AFL tips, ratings, a projected ladder, the Brownlow count and fantasy projections, from models built and tested
in the open.** Live at **[www.behindtheposts.au](https://www.behindtheposts.au)**.

[![CI](https://github.com/AlexPhillips05/behind-the-posts/actions/workflows/ci.yml/badge.svg)](https://github.com/AlexPhillips05/behind-the-posts/actions/workflows/ci.yml)
[![Deploy](https://github.com/AlexPhillips05/behind-the-posts/actions/workflows/deploy.yml/badge.svg?branch=main)](https://github.com/AlexPhillips05/behind-the-posts/actions/workflows/deploy.yml)

Most tipping sites show a pick. This one shows the working: every tip opens up to the ratings, venue effects and
team changes behind it, and every model on the site is scored on seasons it never saw while it was being built.

---

## What's on the site

| Page | What it shows |
|---|---|
| **Tips** | Each game's win probability, predicted margin and predicted score, the season's record (tipping %, bits, MAE), the bookmakers' record beside ours for comparison, and a "Working" panel per game: ratings, venue adjustment, ins and outs, and the range the margin should land in 8 times in 10 |
| **Ladder** | The actual ladder for any season since 2000, plus a projected ladder from 10,000 simulated seasons (finals, top-4 and minor-premiership chances), replayable round by round |
| **Ratings** | Every club's rating after each game of a season, in points or Elo |
| **Brownlow** | A count sheet: expected 3-2-1 votes per player per game, a projected final count with ranges, and each player's chance of winning |
| **Fantasy** | AFL Fantasy rankings with tiers and VORP for draft leagues, per-game projections with 10–90% ranges, player trends, DPP watch (who could gain a position), fantasy data (points, defence vs position, CBAs, kick-ins, ruck contests), a live draft-day mode and a pre-draft list builder |
| **About** | The method and the evidence for each model, in plain language |

Tips are re-predicted until the first bounce, then **locked for good**: the season record only counts locked tips.

## The models, and how well they do

Every model follows the same rules: tuned and chosen on **2010–2021** only, with walk-forward (time-ordered)
cross-validation; scored **once** on the **2022–2026** holdout to decide whether it's adopted; then refit on all
seasons for live use. The next unseen season is the real test.

### Game tips: Elo with venue and lineup adjustments

- A single Elo rating per club, with a continuous K-factor that's high early in the season and decays fast, a
  season carryover, and a margin-of-victory multiplier with diminishing returns.
- Results are judged on an **adjusted margin** that weights scoring shots over the scoreboard (accuracy in front of
  goal is partly luck), turned into a soft outcome rather than a hard win/loss.
- A **Venue Adjustment Index** per club per ground: a base for the listed home side and for playing in your home
  state, plus a small learned tweak for each club–venue pair.
- A **lineup adjustment**: each named side's strength (from players' recency-weighted rating points) against the
  club's own recent baseline shifts its rating before the tip.
- Constants tuned by a coordinate search on bits per game. An XGBoost / Ridge margin model on rolling-form features
  was tested and **not adopted**: its gain over the Elo baseline was within noise.

**2022–2026 backtest (1,073 games, honest holdout):** 70.8% tipped correctly, 0.187 bits per game, mean absolute
margin error 25.8 points. Against the [Squiggle](https://squiggle.com.au) model leaderboard on bits, that ranks
1st, 2nd, 10th, 16th and 23rd across those five seasons. Bookmakers' odds stay out of the model on purpose
(independence); the site shows the market's record beside ours, and over 2022–2026 the market edges us on bits.

### Projected ladder

10,000 simulated seasons from the stored tips, with one random strength offset per club per simulated season so
the uncertainty is honest. The spread was fitted by backtesting projections made at every round of 2010–2021;
on the 2022–2026 holdout its log loss is 0.334 against 0.368 for a fixed-strength simulation.

### Brownlow votes

Each game's 3-2-1 is modelled as a ranking (Plackett–Luce) on game-relative player stats, coaches votes and the
result, rather than as a regression. A season projection simulates the rest of the count, with form, each
player's chance of playing, and suspended (ineligible) players who can poll but not win.

**2022–2026 holdout:** the predicted 3-vote player polled the 3 in 53–71% of games each season (coaches'-votes
order alone: 50–64%); the eventual winner was ranked 3rd, 4th, 2nd, 8th and 1st by the vote model.

### AFL Fantasy

Per game: expected time on ground × nine per-stat rates (kicks, handballs, marks, tackles, hitouts, frees for and
against, goals, behinds), a return-from-injury ramp, wet-weather multipliers from the forecast, and 10–90% ranges calibrated on
real errors. Per season: a chance-of-playing model (with the AFL injury list), an age curve and a season
simulation.

**2022–2026 holdout:** per-game mean absolute error 16.5 points against 17.3 for a recent-form baseline, with 80% of
scores inside the 10–90% range; rest-of-season average error 9.7 against 10.3 for the naive projection.

The full write-ups, including what was tried and didn't make the cut, are on the site's About pages and in
[CLAUDE.md](CLAUDE.md).

## How it fits together

```mermaid
flowchart LR
  subgraph sources["Data sources"]
    AT["AFL Tables<br/>(via fitzRoy)"]
    API["AFL API<br/>fixture, player stats,<br/>team sheets, club lists"]
    OTHER["Coaches votes, injury list,<br/>Squiggle, Open-Meteo"]
  end
  subgraph server["AWS EC2 (Sydney), Docker Compose"]
    R["R fetch scripts"]
    PG[("PostgreSQL")]
    PY["Python models<br/>Elo, ladder, Brownlow,<br/>fantasy, trends"]
    FAPI["FastAPI<br/>(read-only JSON)"]
    T["systemd timers<br/>+ pre-game runs"]
  end
  WEB["Next.js website<br/>on Vercel"]
  sources --> R --> PG
  PG <--> PY
  T -. schedule .-> R
  T -. schedule .-> PY
  PG --> FAPI --> WEB
```

- **R extracts, Python processes.** R scripts (fitzRoy, httr2) write raw tables to PostgreSQL; Python cleans them,
  runs the models and writes predictions back. Prisma owns the schema and migrations.
- **The backend only serves.** FastAPI reads already-computed predictions; no model code runs per request.
- **The pipeline runs itself.** On the server, timers run the after-round update (Monday and Tuesday nights), the
  injury list (Wednesday), team sheets (Thursday and Friday) and a run 50 minutes before every first bounce, one
  job at a time under a lock, each reporting to Healthchecks.io.
- **Merges deploy themselves.** A merge to `main` builds the API and pipeline images on GitHub's arm64 runners,
  runs the database migration, switches the server to the new images, health-checks the API, and only then
  rebuilds the website. Any failure puts the previous release back. Rollback is one workflow run.

## Tips feed

The live tips are also published as JSON for other sites (for example the [Squiggle](https://squiggle.com.au) model
leaderboard): **`GET https://www.behindtheposts.au/api/squiggle/tips`** for the current round, or
`?year=2027&round=3` for another live round.

```json
{ "source": "Behind the Posts", "year": 2027, "round": 1, "round_name": "Round 1",
  "tips": [ { "date": "2027-03-17T08:30:00Z", "venue": "S.C.G.", "hteam": "Sydney", "ateam": "Geelong",
              "tip": "Sydney", "hconfidence": 57.44, "hmargin": 5.33, "confidence": 57.44, "margin": 5.33,
              "locked": false } ] }
```

Field names follow Squiggle's own tips data: `hconfidence` is the home side's win chance (%), `hmargin` the predicted
home margin, `confidence` and `margin` the same for the tipped team, `date` the first bounce in UTC. A tip is
`locked` from first bounce and never changes. Responses are cached for 5 minutes.

## Tech stack

| Layer | Technology |
|---|---|
| Website | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4; Vercel (Analytics, Speed Insights) |
| API | Python, FastAPI, uvicorn |
| Models and pipeline | Python 3.12: pandas, NumPy, scikit-learn, XGBoost, SciPy |
| Data extraction | R 4.3: fitzRoy, DBI/RPostgres, httr2 |
| Database | PostgreSQL 16, schema and migrations with Prisma 7 |
| Hosting | AWS EC2 (t4g.small, arm64, Sydney), Docker Compose (Postgres, API, Caddy for HTTPS, pipeline image), systemd timers, S3 backups |
| Delivery | GitHub Actions: CI on every pull request; deploys through AWS SSM with GitHub OIDC (no stored keys); images on GitHub Container Registry |
| Monitoring | Healthchecks.io (every scheduled job and the backup), UptimeRobot (site and API) |
| Testing | pytest (pipeline and API, against a real test database), Vitest + React Testing Library, Playwright (desktop and phone), shellcheck, actionlint |

## Repository layout

```
behind-the-posts/
├── frontend/        Next.js site (pages in app/, components/, pure logic in lib/, tests in __tests__/ and e2e/)
├── backend/         FastAPI app: routes, SQL and response shaping (read-only)
├── data_pipeline/   R fetch scripts, Python loaders, models and their tests
│   ├── elo/         the Elo engine: K-factor, scoring shots, margin of victory, venue index, tuning
│   ├── lineups/     lineup-aware tipping
│   ├── ladder/      ladder rules, simulation and calibration
│   ├── brownlow/    the vote model; brownlow_projection/ the count simulation
│   ├── fantasy/     per-game projections; fantasy_projection/ the season projection
│   └── ...          features, layer-2 models, trends, weather, market tips, database access
├── database/        Prisma schema and migrations
├── deploy/          the server: Compose file, deploy and job scripts, backups, systemd units, runbook
├── .github/         CI and Deploy workflows, the pull request template
├── update_round.sh  the after-round pipeline (also update_lineups.sh, update_injuries.sh)
├── dev.sh           start the database, API and site locally
└── prod.sh          the PC's only route to the live database (asks for confirmation every time)
```

## Running it locally

Developed on WSL2 Ubuntu 24.04. You'll need **PostgreSQL 16**, **R 4.3**, **Python 3.12** and **Node 24**.

1. **Database.** Create a user and two databases (the second is emptied by the test suites):
   ```bash
   sudo -u postgres createuser --createdb --pwprompt afl_user
   sudo -u postgres createdb -O afl_user afl_analytics
   sudo -u postgres createdb -O afl_user afl_analytics_test
   cp data_pipeline/.env.example data_pipeline/.env   # then fill in the password: the one secrets file
   ```
2. **Schema.**
   ```bash
   cd database && npm ci && npm run migrate:deploy && npm run migrate:deploy:test && cd ..
   ```
3. **Dependencies.** R packages are installed system-wide; Python uses two separate virtual environments.
   ```bash
   Rscript data_pipeline/requirements.R
   python3 -m venv data_pipeline/venv && data_pipeline/venv/bin/pip install -r data_pipeline/requirements.txt
   python3 -m venv backend/venv && backend/venv/bin/pip install -r backend/requirements.txt
   cd frontend && npm ci && cd ..
   ```
4. **Data and models.** Trained models aren't in the repo (`data_pipeline/data/` is gitignored). Fetch the data,
   train each model once and seed the backtests; the full ordered list of commands is in
   [CLAUDE.md](CLAUDE.md#running-the-data-pipeline). After that, one command brings everything up to date:
   ```bash
   ./update_round.sh --full     # every season of player stats and coaches votes; later runs: ./update_round.sh
   ```
5. **Run it.**
   ```bash
   ./dev.sh                     # PostgreSQL, the API on :8000 (docs at /docs) and the site on :3000
   ```

### Tests

```bash
cd data_pipeline && source venv/bin/activate && pytest     # models and pipeline (+ database integration tests)
cd backend && source venv/bin/activate && pytest           # API, against the test database
cd frontend && npm test && npm run lint && npm run typecheck
cd frontend && npm run test:e2e                            # Playwright, with the API running (stop `npm run dev` first)
bash deploy/tests/deploy_test.sh && bash deploy/tests/ssm_deploy_test.sh   # deploy scripts, with stand-ins
```

CI runs all of these except Playwright (which needs the real data) on every pull request.

## Data sources and thanks

- **[fitzRoy](https://github.com/jimmyday12/fitzRoy)** (R) for AFL Tables results and player stats, the AFL fixture
  and coaches votes, and **[AFL Tables](https://afltables.com)** for decades of careful records.
- The **AFL's own API** for fixtures, player stats, team sheets and club lists, and **AFL.com.au** for the injury
  list.
- **[Squiggle](https://squiggle.com.au)** for the bookmakers' consensus tips shown beside ours, and for the model
  leaderboard this project measures itself against.
- **[Open-Meteo](https://open-meteo.com)** for rain and wind at each ground (CC BY 4.0).
- The AFL modelling community, especially MatterOfStats, The Footycast, Waynealytics and the Betfair data
  scientists, whose published work shaped the ideas here. The constants and formulas in this project were derived
  independently; [CLAUDE.md](CLAUDE.md#prior-art--differentiation) lists what was learned from whom and how this
  project differs.

## Notes

- Behind the Posts is an independent project and isn't affiliated with or endorsed by the AFL or any club. Clubs
  appear as names, codes and colours; there are no club logos.
- The tips and projections are for interest and footy conversation, not betting advice.
- Project documentation: [CLAUDE.md](CLAUDE.md) (the full technical record), [PRODUCT.md](PRODUCT.md) (who the
  site is for), [frontend/DESIGN.md](frontend/DESIGN.md) (the design system) and
  [deploy/README.md](deploy/README.md) (the server runbook).
- Contact: contact@behindtheposts.au
