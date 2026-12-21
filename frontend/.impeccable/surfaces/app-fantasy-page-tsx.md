---
version: 1
slug: "app-fantasy-page-tsx"
primary_target: "app/fantasy/page.tsx"
related_targets: ["app/about/fantasy/page.tsx"]
---

# Surface: Fantasy (`/fantasy`), the draft board

## Scope and mode
Operate. Also governs `/about/fantasy` (Read, inherits this world and the /about pages' layout).

## Audience, job, constraints
The developer (plays AFL Fantasy draft) and model/stats readers first, then portfolio viewers and fans on phones; laptop
and phone equally (draft prep on a laptop, checks on a phone). Job: rank every listed player for the season, see where
the real drop-offs are, and see each player's uncertainty, under the reader's own draft-league settings; check this
round's next-game projections; open any player for his stat breakdown and round-by-round path. Read-only by default; draft
mode (`draft=1`: mark picks Taken/Draft, My team, Best tags; built 2026-12-19, see DESIGN.md "Draft Mode") is opt-in. Backtest seasons labelled backtest. No betting framing. Must not feel sparse or hide
the uncertainty. Users always see "Western Bulldogs" (code WBD, as elsewhere on the site) for the internal key "Footscray".
Data: /api/fantasy/seasons, /api/fantasy/players, /api/fantasy/player, /api/fantasy/round.

## Direction contract
THESIS: The scoresheet table. Every listed player is one dense ruled row with his season-average range drawn on one
shared scale, and the board's tiers are heavy ink rules where the projected average genuinely drops away; refuses the
category default of player cards, badges and green/red arrows, and refuses a single projection without its range.

OWN-WORLD: The Guernsey, unchanged: chalk ground, ink header band, Archivo condensed black caps for ranks, numerals,
tier heads and titles, hairline row rules, 20x36 club code chips, outlined position tags, no cards, radius or shadow.
Fluoro #edff33 is the model's voice only: each row's projection mark on its range bar (6x14, ink edge). Tier rules are
3px ink (`rule-strong`) with a condensed caption. AFL Fantasy's own projection is ink/graphite, never fluoro.

STORY: The visitor reads the top tier and where it ends, scans down to see each drop-off, compares ranges to see who is
safe and who is volatile, narrows by position, changes sort (average, total, VORP) and league settings to see value
over replacement shift, opens a row to see that player's next-game stat breakdown and round-by-round path, and switches
to This round for the coming games.

FIRST VIEWPORT: Ink site header. Title "Fantasy · 2027" + status chip (LIVE / BACKTEST), one-line graphite subline,
Season select at right. View switch "Rankings | This round". A settings strip: position filter (All, DEF, MID, RUC,
FWD), Sort select, league settings (teams, DEF/MID/RUC/FWD starters, bench). Then ~20 dense rows (~34px): rank,
club chip, name, position tags, projected average (condensed 18px), range bar on a shared scale, expected games,
expected total, VORP, AF projection, next-game chance; heavy tier rules where the average drops. Primary actions: the
filters/sort/settings and a row tap.

FORM: Scoresheet table (dealt lead, position 7 of 7 on the ranked list), seed:0fa377fa974eb3d3. Chosen sketch:
.impeccable/mocks/decision/assigned.html (code-led build).

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
