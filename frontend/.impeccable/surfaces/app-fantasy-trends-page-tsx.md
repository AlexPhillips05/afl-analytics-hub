---
version: 1
slug: "app-fantasy-trends-page-tsx"
primary_target: "app/fantasy/trends/page.tsx"
related_targets: ["components/trends-table.tsx", "components/trends-controls.tsx", "components/fantasy-nav.tsx"]
---

# Surface: Player trends (`/fantasy/trends`), the movers list

## Scope and mode
Operate. A second page of the Fantasy section, reached by the Fantasy sub-nav (Rankings | Player trends; the same
`SubNav` component as About's). Inherits the Fantasy page's world and its scoresheet table (`app-fantasy-page-tsx.md`).

## Audience, job, constraints
The developer (AFL Fantasy draft and in-season trades) and model/stats readers first; laptop and phone equally (a
phone check after the weekend's games). Job: spot lasting role changes early: who is rising or falling over his last
3/5/8 games against his season average, and what is driving it (centre bounce share, kick-in share, ruck hitout share,
time on ground, points, stats). Default view Biggest movers; Points, Role and Stats narrow to one measure. Every
control is a URL. A player's name opens his panel on Rankings. Backtest seasons are labelled. No betting framing, no
green/red arrows. Users always see "Western Bulldogs" (code WBD) for the internal key "Footscray".
Data: /api/fantasy/trends/seasons, /api/fantasy/trends.

## Direction contract
THESIS: The movers list. One dense ruled row per player, ranked, with the reason for the move written out in words
and numbers ("CBA share 43% → 68%") beside how big it is; refuses trend arrows, sparklines and red/green deltas.

OWN-WORLD: The Guernsey, unchanged: chalk ground, ink header band, Archivo condensed caps for the title, hairline row
rules, 20x36 club code chips, filled position chips, ink tabs (current = solid ink), no cards, radius or shadow.

FLUORO: The model's voice only. Fluoro marks the lasting impact number, and only when the board's ranking is the
model's lasting impact (`ranking === "impact"`). The lasting-impact model was not adopted (2026-12), so real boards
rank by **size of change** (how unusual the change is for that measure, in multiples of its usual swing: "13.1×") in
plain ink, and the intro copy says so. The fallback must never be drawn in fluoro. The "agrees / doesn't" cue beside
Projected avg is graphite text.

COLUMNS: Biggest movers: #, Player (pinned), Driver, Size of change (or Lasting impact), Season avg, Last N,
Projected avg. Measure views: #, Player, Change, Season: {measure}, Last N, Games, Projected avg (+ Lasting impact
only when the model has a call).

PHONE: The Player cell is pinned and narrow (7.25rem): the name on line one (short form "J. De Goey" when long, whole
name for assistive tech), club chip and position chips under it. Driver comes straight after (measure label, then
"season → recent" beneath), then the ranking, all on the first screen at 375px; the rest scrolls sideways. Long
column heads wrap on phones.

STORY: The visitor reads the top movers and why each moved, flips Rising/Falling, changes the window (3/5/8), narrows
by position, switches to Role to see centre bounce share movers, searches a player, and opens a name on Rankings.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict and a
DESIGN.md "Player trends" section.
