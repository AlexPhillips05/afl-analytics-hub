---
version: 1
slug: "app-brownlow-page-tsx"
primary_target: "app/brownlow/page.tsx"
related_targets: ["app/about/brownlow/page.tsx"]
---

# Surface: Brownlow (`/brownlow`), the projected count

## Scope and mode
Operate. Also governs `/about/brownlow` (Read, inherits this world and the /about pages' layout).

## Audience, job, constraints
Model/stats readers first (check the projection against the real count), portfolio viewers, then fans on phones.
Job: see who the model thinks will win and how sure it is, see where each player's votes came from game by game,
replay any past season round by round against the actual count, open any game's likely 3-2-1. Backtest seasons are
labelled backtest (PRODUCT.md). No betting framing. Off-season (until Round 1, 2027) the page opens on the 2026 replay.
Data: /api/brownlow/seasons, /api/brownlow (leaderboard), plus new /api/brownlow/sheet (grid) and /api/brownlow/games.

## Direction contract
THESIS: The count sheet. The season is one players x rounds grid: every played cell is a game's likely votes, every
row ends in the projected total, so the leaderboard, the race and the per-game votes are one object. Refuses the
category default of a ranked list of names with a single "predicted votes" number.

OWN-WORLD: The Guernsey, unchanged: chalk ground, ink header band, Archivo (wdth 62 black for numerals, round numbers,
titles), hairline row rules, 14px club swatches beside names, no cards, radius or shadow. Fluoro #edff33 is the model's
voice: vote cells shaded by expected votes (solid fluoro with ink edge at 2.5+, lighter steps below), the expected
mark on each range bar, the leader's win chip. Actual counted votes are ink, never fluoro. Rounds after the chosen
round are projected: hatched cells behind a heavy 3px ink rule labelled "AFTER R16".

STORY: The visitor reads the leader and his chances in the first rows, scans across a row to see how a player's total
was built, scans down a column to see who polled that round, moves the round picker to replay the season (the rule
moves and the totals change), taps any cell to see that game's likely 3-2-1 below, and follows "How the count is
projected" to the method.

FIRST VIEWPORT: Ink site header. Title "Brownlow · 2026" + status chip (BACKTEST / LIVE / FINAL), one-line subline
(simulations, as-of round, counted note), Season select at right. A round-button row (0..24) aligned to the grid
columns, chosen round inked. Then the grid of the top 20: sticky rank + swatch + name, 25 round cells (~26px), the
AFTER rule, then summary columns: votes so far, expected with 10-90% range bar, win % with a trend sparkline, top 3 %,
actual (counted seasons). Primary actions: the round buttons and cell taps. On phones the grid scrolls sideways with
the name pinned and the summary columns placed straight after the name.

FORM: The count sheet, candidate 3 of 7 on the grounded list (dealt lead); seed:43d40260c4d6f5a4. Signature move:
fluoro vote cells up to a heavy AFTER rule, hatched projections beyond it. Signature interaction: stepping the round
picker re-draws the sheet as of that round. Motion: on round change the fluoro cells fill left to right (~300ms total,
ease-out quart, 8ms stagger per column); reduced motion swaps instantly.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Memorable moment
A column of fluoro squares stopping dead at the AFTER rule, the season's remaining rounds hatched to its right.

## Unresolved
Cell treatment of actual votes in counted seasons (pips vs number). Whether a full race chart is needed beyond the
per-row win sparklines.
