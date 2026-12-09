---
version: 1
slug: "frontend-app-page-tsx"
primary_target: "frontend/app/page.tsx"
related_targets: ["frontend/app/about/page.tsx","frontend/app/style-guide/page.tsx","frontend/app/layout.tsx"]
---

# Surface: home (`/`), this round's tips

## Scope and mode
Operate. Also governs the shared shell (header, footer) and `/about`, `/style-guide`, which inherit this world.

## Audience, job, constraints
Model/stats readers first, portfolio viewers, then tipping-comp fans on phones. Job: see this round's tip for every
game at a glance, trust the record, open the working on demand, move to any season/round. Function from
`docs/superpowers/specs/2026-12-09-frontend-home-design.md` is kept (tips first, record strip, URL round picker, states,
light + dark); its navy/cobalt card look is discarded. Must not read as a generic SaaS dashboard.

## Direction contract
THESIS: Club colour is the material: every game is two club colour fields meeting at the model's seam, all seams on
one shared 50% axis. Refuses the category default of white cards, stat tiles, pill badges and thin probability bars.

OWN-WORLD: Chalk ground #f2f2ee, ink #141414 header band, full-bleed club colour fields with no radius, shadow or card.
A fluoro #e4ff3a marker is the model's voice only: the tip, a correct result, the record's ticks. Wrong is a hollow
struck-through marker, never red. Archivo variable: wdth 62 black caps for codes, numerals and titles; wdth 100 for UI.
Hairline rules separate rows.

STORY: The visitor reads each game's tip in one glance (code + win chance on the fluoro marker, margin beside it), sees
the season record beside its round-by-round proof strip, opens any game to see the working (Elo + venue adjustment =
gap, then the 400-point logistic that gives the percentage, then the margin), and changes season or round in the URL.

FIRST VIEWPORT: Ink header (wordmark, Tips/About) running into an ink record bar (season label, tips, %, MAE,
bits/game, per-round strip, "How we measure"). Below on chalk: round monogram (R1) at ~96px, h1 "Round 1, 2027",
status, subline, season/round selects at right. Column labels, then nine ~60px rows on a dashed 50% axis: when/where |
home field, seam, away field | fluoro tip marker + "by N". All nine rows fit 1440x900. Primary actions: a row's
"Working" disclosure and the round picker.

FORM: The Guernsey, candidate 3 of 7 on the grounded list; seed:9a80eceb03244585. Signature move: the seam (a fluoro
bar outlined in ink at the win-probability point). Signature interaction: opening a row's working, which draws both
teams' Elo + venue stacks and the equation. Motion: seams slide out from the 50% axis on load (~400ms, ease-out
quart, 25ms stagger); reduced motion shows them static.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Memorable moment
Nine seams stepping left and right of one dashed line: the whole round's confidence readable as a single shape.

## Unresolved
Site name (placeholder wordmark). Per-round strip on live seasons with few rounds.
