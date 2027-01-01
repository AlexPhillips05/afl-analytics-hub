# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
In priority order (confirmed 2026-12-09):
1. **Model and stats people**: the Squiggle / MatterOfStats crowd. They compare AFL models on tipping %, bits and MAE,
   care about calibration and method, and read numbers closely.
2. **Portfolio viewers**: recruiters and engineers judging the project as a showcase of full-stack, data and ML work.
3. **Tipping-comp fans**: footy fans checking this round's tips before the round starts, mostly on a phone.

## Product Purpose
An AFL analytics site that publishes its own model's outputs: per-game tips with win probability, predicted margin and score,
the model's season accuracy, and (later) team ratings, a projected ladder, Brownlow and fantasy projections. Success
is a model people can follow round by round, check against reality, and understand.

## Positioning
**A transparent model.** The site shows how each tip is made (Elo ratings with a Venue Adjustment Index, scoring shots
weighted over final score, a separately chosen margin model) and why a tip is what it is. The method is the product;
other tipping sites show a pick, this one shows the reasoning and the evidence behind it.

## Operating Context
- The AFL season runs March to September: Opening Round, Rounds 1–24, a Wildcard round from 2026, then finals.
- Tips are re-predicted until first bounce, then locked for good. Results arrive after each game; the pipeline is run
  before each round and after results.
- Model people benchmark against the Squiggle leaderboard (tips, bits, MAE, % correct).
- Developer and first user is in Perth (AWST); most fixtures are scheduled in Melbourne time.

## Capabilities and Constraints
- Data served read-only by a FastAPI backend: `/api/tips`, `/api/accuracy`, `/api/seasons`, `/api/rounds`,
  `/api/ratings`. Live tips from 2027; an honest 2022–2026 backtest (tuned on 2010–2021 only).
- Frontend: Next.js 16 App Router, React 19, TypeScript, Tailwind CSS v4.
- The model deliberately excludes bookmaker odds, player data and weather.
- No club logos (AFL trademarks): clubs appear as names, codes and club colours, with a small guernsey drawing on the chips (Carlton, Gold Coast,
  Sydney, GWS, Brisbane and West Coast: a simplified emblem, developer's call 2026-12-30).
- Champion Data and FootyWire are unavailable; nothing may imply data from them.
- Site name: **Behind the Posts** (decided 2026-12-09): behind the scenes of the model, and the behinds/scoring shots
  it weighs over the scoreboard. Logo: the four posts mark plus a condensed wordmark (`frontend/components/logo.tsx`).

## Brand Commitments
- Plain language: every metric is explained in one line somewhere a visitor can reach.
- Backtest numbers are always labelled as backtest and kept apart from the live record.
- Times show their zone (AWST, AEDT); Australian date style ("Sat 26 Sept").
- Not betting advice; no odds, no gambling framing.

## Evidence on Hand
- Real model output in PostgreSQL: 2027 Round 1 live tips (9 games), 2022–2026 backtest (2026: 157/218, 72.0%,
  MAE 25.8, 0.216 bits per game), current Elo ratings for 18 clubs.
- Method write-up on the site's About pages (ratings, VAI, model evaluation verdicts).
- No testimonials, users, press or leaderboard rankings exist; none may be invented.

## Product Principles
1. **Show the working.** A number is accompanied by what produced it or a route to that explanation.
2. **The record is permanent.** Locked tips and their results are shown as they were, right or wrong.
3. **Honest labels over flattering ones.** Backtest vs live, provisional times, coin-flip margins are all said plainly.
4. **Dense for experts, legible for fans.** The phone-checking fan gets the tip in one glance; the stats reader can
   go deeper without leaving the page.

## Accessibility & Inclusion
WCAG AA contrast (4.5:1 body, 3:1 large); 14px minimum UI text, 12px captions; club colour never the only carrier of
meaning (codes and names always accompany it); follows the device's light/dark setting.
