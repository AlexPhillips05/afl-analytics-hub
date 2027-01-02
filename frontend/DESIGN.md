---
name: Behind the Posts
description: A transparent AFL tipping model, every game two club colour fields meeting at the model's seam.
colors:
  ground: "light-dark(#f2f2ee, #1d1d1a)"
  surface: "light-dark(#fbfbf8, #272723)"
  ink: "light-dark(#141414, #ecece6)"
  muted: "light-dark(#55554f, #a5a59d)"
  rule: "light-dark(#d6d6cf, #34342f)"
  rule-strong: "light-dark(#141414, #ecece6)"
  band: "#141414"
  band-ink: "#f2f2ee"
  band-muted: "#a8a8a0"
  band-rule: "#34342f"
  marker: "#edff33"
  marker-ink: "#141414"
  field-edge: "light-dark(transparent, rgb(255 255 255 / 0.18))"
  field-edge-pale: "light-dark(#141414, rgb(255 255 255 / 0.18))"
  focus: "light-dark(#141414, #edff33)"
  ball: "var(--marker)"
  pos-def: "#f18485"
  pos-mid: "#ebf0a0"
  pos-ruc: "#a7a5f5"
  pos-fwd: "#a2eac2"
  pos-flex: "#d4d4d4"
  pos-edge: "light-dark(#141414, transparent)"
  share-1: "light-dark(#f4b3a8, #7a2e24)"
  share-2: "light-dark(#f6cf9a, #7a5524)"
  share-3: "light-dark(#f2e58a, #6f6a22)"
  share-4: "light-dark(#9fd8a4, #2d6a37)"
typography:
  display:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "6rem"
    fontWeight: 850
    lineHeight: 0.78
    letterSpacing: "-0.01em"
    fontVariation: "'wdth' 62"
  display-phone:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "4rem"
    fontWeight: 850
    lineHeight: 0.78
    letterSpacing: "-0.01em"
    fontVariation: "'wdth' 62"
  headline:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "3.5rem"
    fontWeight: 850
    lineHeight: 1
    letterSpacing: "0.01em"
    fontVariation: "'wdth' 62"
  headline-phone:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "2.75rem"
    fontWeight: 850
    lineHeight: 0.95
    letterSpacing: "0.01em"
    fontVariation: "'wdth' 62"
  title:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "2rem"
    fontWeight: 850
    lineHeight: 1
    letterSpacing: "0.01em"
    fontVariation: "'wdth' 62"
  title-phone:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 850
    lineHeight: 1
    letterSpacing: "0.01em"
    fontVariation: "'wdth' 62"
  figure:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 850
    lineHeight: 1
    letterSpacing: "0.01em"
    fontFeature: "'tnum'"
    fontVariation: "'wdth' 62"
  wordmark:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "2rem"
    fontWeight: 850
    lineHeight: 1
    letterSpacing: "0.025em"
    fontVariation: "'wdth' 62"
  wordmark-phone:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 850
    lineHeight: 0.9
    letterSpacing: "0.025em"
    fontVariation: "'wdth' 62"
  code:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.625rem"
    fontWeight: 850
    lineHeight: 1
    letterSpacing: "0.01em"
    fontFeature: "'tnum'"
    fontVariation: "'wdth' 62"
  code-lane:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 850
    lineHeight: 1
    letterSpacing: "0.01em"
    fontVariation: "'wdth' 62"
  title-small:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 850
    lineHeight: 1.25
    letterSpacing: "0.01em"
    fontVariation: "'wdth' 62"
  body-reading:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.75
    fontVariation: "'wdth' 100"
  body:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "'tnum'"
    fontVariation: "'wdth' 100"
  meta:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.25rem
    fontFeature: "'tnum'"
    fontVariation: "'wdth' 100"
  label:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1rem
    letterSpacing: "0.025em"
    fontVariation: "'wdth' 100"
rounded:
  none: "0px"
spacing:
  gutter-phone: "16px"
  gutter-tablet: "32px"
  gutter-desktop: "48px"
  row-gap: "16px"
  section-gap: "32px"
  max-width: "1440px"
components:
  tip-marker:
    backgroundColor: "{colors.marker}"
    textColor: "{colors.marker-ink}"
    typography: "{typography.code}"
    rounded: "{rounded.none}"
    padding: "0 8px"
    height: "36px"
  tip-marker-wrong:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.code}"
    rounded: "{rounded.none}"
    padding: "0 8px"
    height: "36px"
  team-field:
    rounded: "{rounded.none}"
    typography: "{typography.code}"
    padding: "0 14px"
    height: "44px"
  team-field-phone:
    padding: "0 10px"
    height: "48px"
  field-lane:
    textColor: "{colors.ink}"
    typography: "{typography.code-lane}"
    width: "40px"
  select:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.none}"
    padding: "0 36px 0 12px"
    height: "40px"
  select-hover:
    backgroundColor: "{colors.ground}"
  site-header:
    backgroundColor: "{colors.band}"
    textColor: "{colors.band-ink}"
    height: "56px"
    padding: "0 48px"
  logo:
    textColor: "{colors.band-ink}"
    typography: "{typography.wordmark}"
    height: "40px"
  logo-phone:
    typography: "{typography.wordmark-phone}"
    height: "34px"
  nav-link:
    textColor: "{colors.band-muted}"
    typography: "{typography.body}"
  nav-link-active:
    textColor: "{colors.band-ink}"
  theme-switch:
    textColor: "{colors.band-muted}"
    rounded: "{rounded.none}"
    size: "36px"
  theme-switch-phone:
    size: "32px"
  theme-switch-active:
    textColor: "{colors.band-ink}"
  record-bar:
    backgroundColor: "{colors.band}"
    textColor: "{colors.band-ink}"
    padding: "12px 48px"
  record-figure:
    textColor: "{colors.band-ink}"
    typography: "{typography.figure}"
  status-chip:
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "2px 6px"
  backtest-chip:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ground}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "2px 6px"
  round-score-chip:
    backgroundColor: "{colors.marker}"
    textColor: "{colors.marker-ink}"
    rounded: "{rounded.none}"
    padding: "2px 6px"
  working-panel:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    padding: "16px 24px"
  vote-cell:
    backgroundColor: "{colors.marker}"
    textColor: "{colors.marker-ink}"
    rounded: "{rounded.none}"
    width: "22px"
    height: "24px"
  round-button:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    width: "27px"
    height: "24px"
  round-button-active:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ground}"
  leader-chip:
    backgroundColor: "{colors.marker}"
    textColor: "{colors.marker-ink}"
    rounded: "{rounded.none}"
    width: "48px"
  position-chip:
    backgroundColor: "{colors.pos-mid}"
    textColor: "{colors.marker-ink}"
    rounded: "{rounded.none}"
    padding: "0 4px"
  club-chip:
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    width: "36px"
    height: "20px"
  segment:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.none}"
    padding: "0 14px"
    height: "40px"
  segment-hover:
    backgroundColor: "{colors.ground}"
  segment-active:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ground}"
  tier-rule:
    backgroundColor: "{colors.rule-strong}"
    textColor: "{colors.ink}"
    height: "3px"
  tier-rule-soft:
    backgroundColor: "{colors.rule}"
    textColor: "{colors.muted}"
    height: "1px"
  range-mark:
    backgroundColor: "{colors.marker}"
    rounded: "{rounded.none}"
    width: "6px"
    height: "14px"
  working-total:
    backgroundColor: "{colors.marker}"
    textColor: "{colors.marker-ink}"
    typography: "{typography.title-small}"
    rounded: "{rounded.none}"
    padding: "2px 6px"
  strip-cell:
    backgroundColor: "{colors.marker}"
    textColor: "{colors.marker-ink}"
    rounded: "{rounded.none}"
    height: "64px"
  player-panel:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    padding: "16px 24px"
---

# Design System: Behind the Posts

## Overview

**Creative North Star: "The Guernsey"**

Club colour is the material. Every game is two full-bleed club colour fields, home from the left and away from the right, meeting at a fluoro seam placed at the model's win probability. Every seam in a round sits on one shared dashed 50% axis, so a round's confidence reads as a single stepped shape before any number is read. Around that, the page is a scoresheet: a chalk ground, an ink band carrying the wordmark and the season record, hairline rules between rows, and condensed black caps for codes and numerals, like the number on a jumper.

The system is dense and flat. There are no cards, no rounded corners and no drop shadows; separation comes from rules, the ink band and the club fields themselves. One colour belongs to the model: a fluoro marker that appears only where the model speaks (its tip, a tip that came in, the record's round-by-round proof). Everything else is ink on chalk, so the fluoro is never confused with decoration and club colours are never confused with outcomes.

The page follows the device's light or dark setting by default; a three-way switch on the ink band (match device, light, dark) can force either, remembered per browser. Dark mode is the same world at night: a charcoal ground (#1d1d1a) under the same ink band as light mode, one step darker, so the band still reads as a band and black and navy clubs stand clear of the page, and a faint edge on club fields so navy and black clubs hold their shape.

**Key Characteristics:**
- Two club colour fields per game, meeting at a fluoro seam on a shared dashed 50% axis.
- Chalk ground, ink band header running into the season record bar.
- Fluoro (#edff33) is the model's voice only.
- Archivo variable: condensed black caps (wdth 62, weight 850) for codes, numerals and titles; normal width (wdth 100) for everything read as text.
- Square corners, no cards, no shadows; hairline rules separate rows.
- Light and dark from one set of `light-dark()` tokens.

## Colors

A neutral scoresheet palette (chalk, ink, graphite rules) with one fluoro voice, set against the clubs' own colours.

### Primary
- **Fluoro Marker** (`marker`): the model's voice. It fills the tip marker (tipped club's code and win chance), stays on a tip that came in, fills the round bars in the record strip, outlines the seam between two club fields, and highlights the resulting percentage in the Working panel. Text on it is always `marker-ink` (16.6:1). Its slight lemon lean is capped by Richmond: #edff33 is Delta E 30.4 from Richmond's #FFD200, just outside the clash line; any warmer and the seam would merge into a Richmond field.

### Neutral
- **Chalk** (`ground`): the page ground in light mode; near-black in dark mode.
- **Scoresheet Paper** (`surface`): one step lighter than the ground (one step up in dark). Used for the open Working panel and the select boxes.
- **Ink** (`ink`): all body text, the hollow wrong-tip marker, status chip outlines, and the strong rules (`rule-strong`, same value) above notices and under the Working sums.
- **Graphite** (`muted`): secondary text: venue names, sublines, column labels, row meta. 6.7:1 on chalk, 7.6:1 on the dark ground.
- **Hairline** (`rule`): the 1px rules between game rows and the dashed 50% axis on chalk. Default border colour for every element.
- **Round strip tracks** (`band-track`, `band-slot`): translucent chalk on the ink band (24% for a played round's track, 7% for a round to come), so played and upcoming slots stay clearly apart in both modes.
- **Ink Band** (`band`, `band-ink`, `band-muted`, `band-rule`): the header and season record bar. It is #141414 in both modes; in dark mode the ground (#1d1d1a) sits one step above it, so the band still separates. Its text stays chalk (16.4:1) and its secondary text #a8a8a0 (6.3:1 or better).
- **Field Edge** (`field-edge`): transparent in light mode; a 1px white edge at 18% in dark mode, inset on every club field and swatch.
- **Focus** (`focus`): ink in both modes (near-black on chalk, chalk on the dark ground); `band-ink` on the ink band. Never fluoro.

### Club colours
Club colours are data, not tokens: each club's primary colour lives in `lib/teams.ts` (chosen by the developer 2026-12-30; an unknown club falls back to a neutral grey). Text on a club colour is chosen by contrast (`readableTextOn`: white from 4:1 up, otherwise white or near-black, whichever reads better; Port Adelaide's teal is 4.0 and St Kilda's red 4.4, short of AA's 4.5 for small text, accepted for the clubs' own colours). Each club also has a **clash colour** (its second colour). Like the AFL's clash guernseys, when two clubs' primaries are within CIE76 Delta E 30 of each other (navy v navy, red v red, blue v blue), the away club's field wears its clash colour; the home club always keeps its primary (`fieldColours` in `lib/teams.ts`; a test checks every possible pairing ends up at least Delta E 30 apart, and every club colour is at least 4:1 with its text). Pale fields (the white clash colours) get a 1px ink edge in light mode so they hold against chalk (Richmond's yellow and the gold clash colours hold on their own and take none); in dark mode they take the same faint edge as every club.

**Guernsey tags.** Every Club Swatch and Club Chip starts with a small drawing of the club's guernsey (Geelong's hoops, Essendon's sash, Port Adelaide's chevrons), 11px of the 36px chip and 15px of the 48px one, then the code centred on the primary colour, so clubs in the same colour are told apart (developer's design, 2026-12-30). Six carry a simplified emblem: Carlton's monogram, Gold Coast's sun, Sydney's sails, and, traced from their jerseys, the Giants' G, Brisbane's lion and West Coast's eagle under its gold shoulders (developer's call). Drawings live in `lib/guernsey.ts` on an 11 x 20 grid, in the club's own colours (`colour`, `clash`, `third`), and reach the page as one CSS rule per club from the root layout (`data-guernsey`), so a chip stays a single element. A club with no drawing gets a plain chip. Chips never wear the clash colour. Team Fields wear the same drawing as a 24px cap at each outer end (see Team Fields).

A club's code is always visible: inside its field when the field is at least 5.25rem wide, otherwise in ink in the lane just outside the bar, so colour is never the only carrier of who is who.

### Named Rules
**The Model's Voice Rule.** Fluoro marks only what the model says: the tip, a tip that came in, the record strip, the round score chip, the finish strip, the seam, the Working result, the ratings chart's hovered reading, and on the Brownlow page the count sheet's vote cells (stepped by expected votes; solid at 2.5+), the projected washes, the range bar's expected mark, the leader's win chip, and each game's 3-vote call; on the Fantasy page each row's projected season average mark on its range bar, the next game's expected score (the Working total block and This round's range marks), the rest-of-season round cells washed by chance of playing, and the history chart's projected-average step line with its 10–90% band. Counted (actual) votes are never fluoro: they are ink pips on the sheet and ink numerals in the games list. Likewise on the Fantasy page, scores that happened (an ink line and dots, ink numerals), VORP, totals and the next-game chance column are never fluoro. The only other uses are the logo's ball (the site's brand is the model, so its mark wears the model's colour; `ball`) and text selection (a system affordance). Never use it for links, buttons, headings or decoration.

**The Fluoro Edge Rule.** Solid fluoro blocks (tip markers, the round score chip, the Working result, the range bar's expected mark, the Brownlow leader's win chip, a game's 3-vote call, the Fantasy range marks, the Working total and a 90%+ round strip cell) carry a 1px inset `marker-ink` edge (`marker-edge`), so fluoro reads as a stamped block, not a glow. On the dark ground that edge all but vanishes, which is intended: a near-white edge there read as a halo. Every finish-strip fill takes a finer 0.5px hairline edge in light mode only (`marker-edge-bar`). The record's round strip takes no edge (it would thin its 5px bars). The vote cells (every step, the 2.5+ solid included: in dark mode an inset edge made those boxes look smaller than the washes beside them), the projected washes and the Fantasy round strip's lighter steps take a 1px ink edge in light mode only (`--marker-edge-bar`), so a faint 15% tint still reads as a box against chalk, and the seam keeps its own 1.5px `marker-ink` outline in both modes. A fluoro line is edged the same way: the Fantasy history chart's 3px step line runs over a 5px `marker-edge` stroke.

**The Hollow Miss Rule.** A wrong tip loses its fluoro: the marker becomes hollow (1.5px ink outline), its text is struck through and it gains a cross. A tip that came in keeps its fluoro and gains a tick; a draw gains an equals sign. Outcomes are never red or green; club colours own those hues.

**The Club Colour Is Material Rule.** Club colours appear only as fields: the team fields, the club swatches (including the 36x20px chips of the Brownlow and Fantasy pages, all drawn by `components/club-swatch.tsx`), and the 3px club-coloured rule atop each side of the Working panel (which uses the same, possibly clash, colour as the row; a pale colour falls back to an ink rule). Never use a club colour as text on chalk, and never put text on one without `readableTextOn`.

## Typography

**Display Font:** Archivo, variable width axis at wdth 62, weight 850, uppercase (with ui-sans-serif, system-ui)
**Body Font:** Archivo at wdth 100 (with ui-sans-serif, system-ui)

**Character:** One family, two widths. The condensed black caps are the jumper number: codes, percentages, round marks and titles. The normal width is the reading voice for sentences, labels and controls. Every number in the app uses tabular figures so scores, percentages and margins line up in columns.

### Hierarchy
- **Display** (condensed 850, 96px; 64px on phones; line-height 0.78): the round mark ("R1") beside the round heading. One per page.
- **Headline** (condensed 850, 56px, line-height 1; 44px at line-height 0.95 on phones): page titles on About and the style guide.
- **Title** (condensed 850, 32px; 28px on phones; line-height 1): the round heading ("Round 1, 2027").
- **Code** (condensed 850, 26px, line-height 1): club codes on the fields, the tip marker, About section headings, club swatches.
- **Figure** (condensed 850, 24px, line-height 1): the record bar's four figures and the Notice title.
- **Wordmark** (condensed 850, 32px, line-height 1, 0.025em tracking): "Behind the Posts" in the header from 640px; on phones 24px on two lines at line-height 0.9.
- **Code Lane** (condensed 850, 20px, line-height 1, ink): a club code that has stepped out of a field too narrow for it into the lane beside the bar.
- **Title Small** (condensed 850, 18px): club names atop the Working stacks, the Working gap figure, style guide section headings.
- **Body Reading** (400, 16px, line-height 1.75, max 68ch): About prose. Its lead paragraph is 18px on a 32px line.
- **Body** (400 or 600, 14px, line-height 1.5): UI text: navigation, selects, the Working panel, notices, sublines.
- **Meta** (400 or 600, 13px, line-height 20px): a game row's time and venue, and the line under the tip marker. A caption step, not a UI step.
- **Label** (600, 12px): select labels, record bar stat labels, footer. The table's column labels add uppercase and 0.025em tracking. The condensed voice at 12px with wider tracking marks the ladder's status and Coming soon chips; beside a round's title the status and Backtest chips keep 12px text on a 24px block, matching the round score chip (figures at 16px, "correct" at 12px).

### Named Rules
**The Jumper Number Rule.** Condensed black caps (`cond`: wdth 62, weight 850, uppercase) are for codes, numerals and titles only. Anything read as a sentence, and every control label, is normal width.

**The Floor Rule.** UI text is 14px or larger; 12px is the minimum for captions and labels; nothing smaller ships.

## Layout

A single 1440px column (`max-width`) with gutters of 16px on phones, 32px from 640px and 48px from 1024px. The ink band runs full width; its content aligns to the same column.

The home page is a ruled table of games. From 1024px each game is one row on a three-column grid: when and where (184px), the club fields (flexible), and the tip with its Working toggle (384px: the tip 288px, 16px, the toggle 80px), with 16px between columns and roughly 60px per row, so a nine-game round fits a 1440x900 viewport. Column labels sit above the first rule: "When" in ink (matching the bold date) and "where" in graphite; "Tip" over the markers and, beside it, "Margin · Score" (upcoming round), "Result" (completed) or "Margin · result" (in progress) over the detail line. The dashed 50% axis runs behind every row at the centre of the fields column, so all seams share it. On phones and tablets each game stacks (one row squeezed the bar to 104px at 768px): when and where on one line with the Working toggle at its right, then the fields at full width (48px tall), then the tip and its detail line, inset 40px so the marker lines up with the bar's left edge (the fields' lane).

The bar reserves a 40px lane on each side (always, so the 50% axis stays centred). Each field is a size container: the guernsey cap shows from 38px wide, the club code inside from 92px and the short name from 136, 168 or 184px by its length; a field narrower than 92px puts its code in the lane beside the bar instead, in condensed ink at 20px. A name is dropped whole, never truncated, and GWS, whose short name would repeat the code, reads "Giants" in the bars only (`barName`). Names drop out gracefully on narrow screens and lopsided games; codes never do.

The Brownlow page is a count sheet, then its key, then the chosen round's games. The sheet is a wide ruled table that scrolls sideways (bleeding to the screen edge on phones) with the player column pinned: one 26px column per home-and-away round, 44px rows, and the totals and chances after the rounds from 1024px, or straight after the name below it so a phone shows the leader's chances first. The games sit in two columns from 1024px (40px apart), one below.

The Fantasy page is a draft board: the title row (title; a status chip saying where the projection stands as the ladder's does, "Pre-season" or "After Round 5", or the filled "Backtest" chip for a past season; then a line on how to use the view, ending with "How the projections work"; Season and After round selects at the right), a settings strip ruled top and bottom, then one wide ruled table of 34px rows in tiers, with its key at the foot so the first screen is rows. The player column is pinned (rank, club chip, name: 176px on phones, 208px from 640px, at least 240px from 1024px) and the range column is 110px on phones, 144px from 640px and 256px from 1024px (320px until the 100+ % column, which follows last season's average and shows only when the board has chances), and position tags sit straight after the name at every width (position matters most in fantasy), so a phone's first screen holds name, positions and average and the range scrolls in; the remaining columns scroll sideways (the table bleeds to the screen edge on phones, and every pinned cell paints the 16px strip to its left in its own background, `components/pin-edge.ts`, so scrolled columns never show beside it). Each row stays one line. This round's games are ruled blocks with the two clubs' players in two columns from 640px (40px apart), one below. Each block's club fields carry the game's tip beside them from 640px (below, inset 40px, on phones): the tipped club and chance on a fluoro marker as the tips page's, then the predicted margin ("By 17 pts") in 13px 600. Once played, the result sits at the right of the time line in condensed 18px ("CAR won 92–80", as on the Brownlow page's games), and the marker shows the outcome as the tips page's does: a tick on fluoro when the tipped club won, an equals sign for a draw, and outlined and struck through with a cross when it lost. Each player shows his AFL Fantasy position chips (the board's), never his team-sheet spot. A game with 5mm or more of rain at the ground on the day carries a wet tag on its time line, after the venue: a 12px drawn rain cloud (`RainCloudIcon`: the cloud on the grid's upper two thirds, three slanted 2px strokes of rain below with round caps, the one exception to the square caps so the rain reads as falling drops) and "Wet · 12mm forecast" ("Very wet" from 15mm; "on the day" once the rain is observed) in 12px 600 ink inside a 1px ink ring. On the Players view the cloud alone sits after the opponent chip, its forecast as title and screen-reader text. The tips page puts the cloud alone (12px, ink) straight after the venue name in the When · Where column, the amount in its title and screen-reader text. Ink only: never fluoro (a forecast is not the model's voice) and never blue (club colours own the hues). Docklands has a roof and never carries one. When any game in view is wet, This round's key adds one line: the cloud, "Wet: 5mm or more of rain at the ground on the day (forecast before the game)." and the link "Read about weather effects on fantasy" (/about/fantasy#wet-weather), where the effects are explained (the page's last section: it is a minor adjustment).

Spacing follows a 4px rhythm. Rows have 8-12px vertical padding; page sections are 32px apart; About sections 40px apart. Reading text is capped at 68ch.

### Named Rules
**The Shared Axis Rule.** Every probability in a list is drawn on the same 50% line. Never give a row its own scale or centre a field independently.

## Elevation & Depth

Flat. Nothing lifts off the page: depth comes from the ink band against chalk, the surface step of the open Working panel, and the weight of rules (1px hairlines between rows, 1.5px ink outlines on controls and chips, 3px ink or club rules above blocks). The one box-shadow in the system is not elevation: an inset 1px edge on club fields and swatches, transparent in light mode and white at 18% in dark mode, so dark club colours hold their edge against a dark ground; a pale field takes an ink edge instead in light mode.

### Shadow Vocabulary
- **Field Edge** (`box-shadow: inset 0 0 0 1px var(--field-edge)`): club fields only.
- **Chip Edge** (`box-shadow: inset 0 0 0 1px var(--chip-edge)`): every club swatch and chip: black at 28% in light mode, so white in a guernsey tag holds against chalk; white at 18% in dark mode.
- **Pale Field Edge** (`box-shadow: inset 0 0 0 1px var(--field-edge-pale)`): replaces the field edge on a pale field (`isPale` in `lib/color.ts`: relative luminance above 0.8, so the white clash colours; Richmond's yellow, about 0.67, is not pale): ink in light mode, so it holds against chalk; the ordinary faint edge in dark mode, where a pale field needs no help. In the Working panel a pale club's 3px rule is likewise ink in light mode and its own colour in dark.

### Named Rules
**The Flat Field Rule.** No drop shadows, glows or blurs. If something needs separating, rule it.

## Shapes

Square everything (0px radius): fields, markers, chips, selects, panels, focus rings. Icons are drawn on a 16px grid with 2px square-capped, mitred strokes in `currentColor` (tick, cross, equals, lock, chevron, arrow, and the sun and moon of the colour mode switch); no icon fonts or glyphs stand in for them. Outlines are drawn inset (1.5px ring) so a hollow marker is the same size as a filled one. The logo's posts mark follows the same geometry: four flat square-cut bars, the goal posts tall and the behind posts short, in front of a flat fluoro footy (`ball`, the marker colour; tilted 12 degrees, pointed at the left with its right tip just softened). Each post carries a 1-unit band-coloured outline under its fill, so a small gap separates post from ball. Rules carry the structure: hairline between rows, dashed for the 50% axis and About's definition list, 3px heavy rule above a block's title. The one round form is a data point on a chart (the ratings chart's hovered reading, the Fantasy history chart's score dots); no surface, control or chip is ever round.

### Named Rules
**The Square Corner Rule.** Radius is 0 throughout. A rounded corner reads as a SaaS card, which this is not.

## Components

### Team Fields (signature)
Two full-bleed club fields in one 44px row (48px on phones), inside a 40px lane each side: home from the left at its win-probability width, away filling the rest, each in the colour `fieldColours` gives it (the away club wears its clash colour when the primaries clash). At the boundary a 6px fluoro seam, outlined 1.5px in `marker-ink` (near-black in both modes), overhangs the row by 4px top and bottom. A 2px dashed line at 50% sits over the fields in a difference blend so it shows on any club colour. Each side starts, at its outer end, with the club's guernsey as a 32px full-height cap (`lib/guernsey.ts`, chip edge; still taller than wide, as a jersey is; stripes and hoops fill it, emblems keep their proportions), always in the club's own colours, so a club in its clash colour is still known; a field under 38px has none (it would make a tiny chance look bigger). The rest of the field stays plain, so its length reads as the win chance. Then the club code (Code style, from a 92px-wide field) and short name (14px, 600, from 136, 168 or 184px by its length; dropped whole, never truncated) in `readableTextOn` text; a narrower field's code sits in the lane in the Code Lane style. A pale field takes the Pale Field Edge. The whole bar is one labelled image ("Sydney Swans 62%, Geelong Cats 38%").
- **Motion:** on load each home field slides out from the 50% axis to its probability (520ms, ease-out-quart, 28ms stagger per row), once. Under reduced motion the fields render in place.

### Tip Marker
The model's voice in one block: the tipped club's code and win chance in the Code style, 36px tall, 8px either side of its content, text centred. A round's markers share one minimum width so they line up as a column: 108px before any result (the widest content, "GWS 99%", plus padding) and 130px once results bring a tick, cross or equals (`tipColumnWidth`).
- **Pending / Correct:** fluoro fill, marker-ink text; correct adds a 16px tick, a draw adds an equals sign.
- **Wrong:** no fill, 1.5px inset ink outline, struck-through text and a cross.
- **Detail line:** beside the marker in the Meta style: the predicted margin ("By 9 pts", 600 ink) and the predicted score ("· 101–92", graphite, home first so each score sits on its club's side of the bar; "about 97 each" when the margin reads "A point either way") before the game (with a lock icon once locked at first bounce); the score wraps under the margin, without its dot, when the column is too narrow; the score (home first too: "BRI won 89–96"), margin error and bits after it. When the betting market tips the other club, one more line under it in 12px graphite: "Bookmakers: GEE 54%" before the game (club code and chance in 600 ink), "Bookmakers: GEE" with a 12px ink tick or cross once played (the column, 138px beside the marker, has no room for both; the Working panel keeps the chance). Never fluoro, never red or green: the market is not the model's voice. Games where the market agrees carry nothing. The Working panel adds a line for every game the market tipped: "Bookmakers (Squiggle's consensus of the odds): Geelong 54%, by 3 pts", then correct or wrong once played.

### Buttons
There is one button: the row's "Working" disclosure. It is a text button, not a filled block: 36px tall, 600 weight, graphite text turning ink on hover or when open, with a chevron that turns 180 degrees (200ms). Colour transitions are 150ms. Links are underlined text (0.2em offset, 1.5px thick); "How we measure" on the band adds an arrow.

### Chips
- **Status:** the round's status in the condensed voice, 1.5px inset ink outline, 2px by 6px padding, square. Beside a round's title it is 24px tall to match the round score chip, its text still 12px; elsewhere (the ladder's status, Coming soon) it is 20px tall.
- **Backtest:** the same shape filled ink with chalk text, at the status chip's size. Backtest numbers are always labelled with it.
- **Round score:** on a round with results, "6/9 correct" in the condensed voice on fluoro (the model's record), after the status chips; the subline adds the round's MAE and bits per game.
- **Fantasy position:** each of a player's AFL Fantasy positions as its own 12px condensed tag on a pastel fill, the same in both modes: DEF `pos-def` #f18485, MID `pos-mid` #ebf0a0, RUC `pos-ruc` #a7a5f5, FWD `pos-fwd` #a2eac2, with `marker-ink` text. A fifth chip, FLEX `pos-flex` #d4d4d4 (neutral grey), marks a My team flex slot only: no player ever has FLEX as a position. A 1px inset ink edge in light mode holds the pale fills on chalk (`pos-edge`, transparent in dark mode). Not fluoro: the mid's pale yellow sits well off the marker.

- **Game marks:** "Game of the round" (star) and "Upset watch" (bolt) under the venue on the tips page: 12px 600 text beside a drawn icon in a 1px ink ring, never fluoro (they describe the fixture, they aren't a tip). A one-line key under the games explains only the marks in that round and links to `/about#game-marks` (`components/game-tags.tsx`).

### Byes
Below a round's last game, a 12px uppercase graphite "Bye" label then each club on a bye as its Club Swatch (the ladder's 48x28px chip: guernsey tag and code; `components/club-swatch.tsx`), sorted by club name, with the names for screen readers and in each swatch's tooltip. The season's clubs come from its ladder. Home-and-away rounds and the Opening Round show byes; finals show none, since clubs sitting those out aren't on a bye.

### Inputs / Fields
Native selects, so phones get their own picker. Each is 40px tall, square, a 1.5px ink border on the surface colour, 14px 600 text, a drawn chevron at right, and a 12px graphite label above. Hover steps the fill to the ground (150ms). Choosing a season or round updates the URL.

### Navigation
The ink band header is 56px: the logo (the posts mark, four flat bars like the goal and behind posts in front of a fluoro footy, then "Behind the Posts" in the condensed voice at 32px beside a 40px mark, so the name outranks the 28-32px page titles; on phones still one line, beside a 34px mark, sized to the room left by the Menu button: about 21px at 320, 29px at 375, 32px from about 400), then Tips and About in 14px 600, and at the right the colour mode switch: two 36px square icon radios (sun, moon; 32px on phones; the mode in use is marked, the device's until the other is chosen, and choosing the device's own goes back to following it), band-muted, the chosen one band-ink with a 1.5px inset band-ink ring. The browser tab icon is the same mark, chalk posts and fluoro ball, on an ink tile (`app/icon.svg`). The active item is band-ink with a 3px band-ink underline flush with the band's bottom; inactive items are band-muted, turning band-ink on hover. Below 1024px the band is one 56px row holding only the logo and a Menu button (colour mode moves into the menu: it is a rare setting, and the menu is the row's one control): the button is a drawn three-bar icon and "Menu" in 14px 600 band-ink, 32px tall on phones and 36px from 640px, a 1.5px inset band-rule ring turning band-ink on hover and while open, when it shows a cross and "Close"). The menu opens in the band below that row, in the page rather than over it (no overlay, no scroll lock), growing and fading in by height and closing the same way, as the Working panel does (300ms ease-out-quart; instant under reduced motion; `components/reveal.tsx`; its sections and the folded sub-navigation move the same way): every section as a 48px row in 16px 600 on band-rule hairlines, each section's sub-pages (Fantasy: Rankings, Fantasy data, Player trends, DPP watch, With / without, Pre-draft list, Mock draft, Bye planner; Ladder: Ladder, Season chances; About: its seven pages) indented 16px beneath it, folded away until the section's row is tapped (the row is a button with a chevron at its right; the current section starts unfolded; developer's call, 2026-12-30), in 14px 600 rows (one column on phones, a wrapping row from 640px), then a "Colour mode" row (band-muted label beside the same two icon radios as the band, on a band-rule hairline), then "Contact" in band-muted beside the email address underlined in band-ink. The current page and its section are marked as in the row above: band-ink with a 3px band-ink underline, the rest band-muted. Escape or Close shuts it (focus returns to the button), and choosing a page closes it. New pages go in `NAV` in `components/site-header.tsx` (sub-pages from each section's own list, `FANTASY_PAGES`, `LADDER_PAGES`, `ABOUT_PAGES`). The footer carries the disclaimer with "How it works", a "Contact:" line with the address (`CONTACT_EMAIL` in `lib/site.ts`: contact@behindtheposts.au), and the data sources. The season record bar continues the band directly below on the home page: its label, four figures (tips, % correct, MAE, bits per game) as 24px condensed figures with 12px labels, the round strip (one 5px bar per round, filled fluoro to that round's share correct over a band-rule track, 28px tall), and "How we measure". The first line holds our record and its round strip, then "How we measure" with, under it, the "Bookmakers" button. The bookmakers' record is hidden by default: the button (the record label's style, band-muted turning band-ink on hover, a chevron that turns up when open in 200ms, `aria-expanded`) shows the same figures as ours in the same columns as a second row under a plain "Bookmakers" label, never fluoro (the market's record is data, not the model's voice); the choice is remembered per browser (`btp-record-bookmakers`). From 1024px the bar is one grid and the link-over-button stack sits in its last column, so a collapsed bar is one line at every desktop width; the button stays where it was pressed. Phones and tablets put the button and "How we measure" on a line of their own under the strip, the figures revealing under them. Bits per game shows on phones, at 768-1023px and from 1440px (the `wide` breakpoint, `--breakpoint-wide: 90rem`); 640-767px drops it (five figures don't fit one line) and so does 1024-1439px (its room goes to the stack), in both records. Between 1024 and 1279px the bar tightens: 20px figures, 16px gaps, the heading on two lines ("2026 season ·" / "Backtest"), "MAE" without "(pts)", 4px strip bars with 2px gaps; "Correct by round" breaks as "Correct" / "by round" (16px leading) when the line is short. Both placements of the button are rendered and CSS shows one (`components/record-market.tsx`). Opening and closing animate as the Working panel does (300ms ease-out-quart; none under reduced motion): the figures fade while growing in (by height on phones and tablets, from a 0fr grid row from 1440px) and reverse on closing; they are in the page only while open or animating, so a closed record never widens the bar's columns. From 1024px the bar is one grid (heading, five figure columns, then the strip or the link) and both records' figures share its columns (the nested rows are subgrids that inherit the gap). Between 1024 and 1279px it tightens so the strip stays on the first line: 20px figures, 16px gaps, the heading on two lines ("2026 season ·" / "Backtest"), "MAE" without "(pts)", and 4px strip bars with 2px gaps. "Correct by round" breaks as "Correct" / "by round" (16px leading) when the line is short. Phones set the five figures in two rows at 20px (tips, correct, MAE without "(pts)"; then total bits and bits per game, which spans two columns).

The About pages add a sub-navigation under the band (Tip model, Ladder, Brownlow, Fantasy, Glossary, Changelog, Support; `components/about-nav.tsx`; seven pages, so it folds on phones as the Fantasy one does): the header's pattern made quiet on the ground, 14px 600 graphite labels turning ink on hover, the current page ink with a 3px ink underline flush with a hairline under the row. The Fantasy pages use the same component (`components/sub-nav.tsx`; Rankings, Fantasy data, Player trends, DPP watch, With / without, Pre-draft list, Mock draft, Bye planner); below 1024px (as the header; eight Fantasy pages don't fit a tablet) a section with more than four pages folds into one 44px line: the current page in 16px with its underline at the left (the opened pages are 14px), "Fantasy pages" in graphite with a chevron at the right. Tapping it opens every page in place, two across in 44px rows; choosing a page or Escape closes it (developer's call, 2026-12-28: the then seven pages made three rows of links; a sideways-scrolling row had hidden pages). Links sit 24px apart, 16px below 640px. A row that runs out of room scrolls sideways: the current page is scrolled into view, and a side with more links past it fades out over 32px (a mask on the links only; the hairline stays whole), so a clipped link reads as "scroll", not a cut.

**Where the tips differed** (`components/disagreed-strip.tsx`): with Bookmakers open, a strip under ours on the same round slots, around a hairline: a fluoro block up for each game only we tipped right, a band-ink block down for each only they did; a draw counts in the tooltip and label, not as a block. Beside it "Tips differed: us 8, them 9".

### Working Panel
Opening a row's Working reveals, on the surface colour, each club's stack (Elo rating, venue adjustment, strength, under a 3px club-coloured rule) either side of the equation: the gap, the 400-point logistic with its result highlighted in fluoro, the predicted margin, the predicted score (on a wet game, with the points taken off for rain) and the range the margin lands in 8 times in 10 (graphite, figures in 600 ink) and, after the game, the margin error and bits. The panel opens by animating grid rows from 0fr to 1fr (300ms, ease-out-quart; instant under reduced motion) and is inert while closed.

### Ladder Table
A ruled table, not cards. The Rating column follows the Points | Elo switch beside the Season select (the Ratings page's switch; the choice is shared): points vs average or Elo, with the other unit as its tooltip and screen-reader text. Each row: rank in condensed graphite, then the places moved since the previous round in a 24px slot ("▲2" / "▼1" in 12px 600: the arrow in `--up` green / `--down` red, the count in ink, as the ratings' changes; empty when the club didn't move or before a second round has results, so the swatches stay in line; ranks are the ladder's own order, not the projection's), the club code on a 48x28px club-colour field (36x20px with a 12px code on phones, the Club Chip size, with rank, movement and chip set closer together so the scrolling columns get the room; pale colours get the ink edge), the club name (short name on phones), then points and percentage in 14px tabular figures (a dash until the club has played). On projected seasons the columns continue with projected points, projected percentage (matching Pts and % before them), projected wins, Rating, then Finals, Top 4, 1st and Flag chances, the Finish strip and the record (played, won, lost, drawn). Every heading but the Finish strip sorts the table (links that keep the sort in the URL; numbers largest first then smallest, Club A–Z first; the active heading ink with ▼/▲ and `aria-sort`). The condensed voice marks only the sorted column (Pts by default, Proj Pts pre-season). Dividers show only in the default order; the rank stays the ladder position. Past seasons show Pts, %, Rating, then the record. On a replay, Rating is each club's rating as it stood at that round. The club column stays pinned when the table scrolls sideways on phones.
An "After round" select (options "Pre-season", "Opening Round", "Round 10", as the Fantasy page's) sits beside the Season select on seasons with stored rounds, at every width (224px from 640px; full width on phones): Pre-season, After the Opening Round, After round 1–24. Not buttons: on the ladder the rounds aren't the table's columns, unlike the Brownlow sheet's. A complete season ends with "Round 24 (final ladder)", which opens the final ladder (selected whenever it shows). Replayed seasons add a Finished column after the Finish strip: the club's final place as an ordinal in plain 14px ink, sortable (1st first). Backtest rounds replace the simulations line with a muted 14px "Reconstructed: past projections use ratings frozen at each round, with the team selections expected at the time."
Dividers: a heavy 3px ink rule labelled "Finals line" under the last finals spot; dashed ink rules labelled "Top 4" and, from 2026, "7th to 10th play the Wildcard round".

### Finish Strip
One 7px cell per place, filled fluoro (the model's voice) to that place's share of the simulations, scaled to the club's most likely place so the shape reads at a glance, on a hairline track; a 6px gap marks the finals line. The column is headed "Finishing position %" with "1st" and the last place labelled at its ends. Fills grow up from the baseline on arrival (560ms, ease-out-quart, staggered 18ms per row and per place, the same sweep as the round strip; replayed when the season changes; off under reduced motion), and every fill carries the light-mode hairline edge (The Fluoro Edge Rule); a non-zero share is drawn at least 2px tall so no visible fill is a bare sliver. Labelled for screen readers ("Most likely 3rd (35%); 85% chance of 2nd to 4th").

### Ratings Chart
Custom SVG, no chart library. 420px tall from 640px; on phones 380px tall and out to the screen edges (the axis and end
labels sit inside the chart's own padding, so nothing touches the edge). Both axes are titled in 12px 600 graphite:
"Round" centred under the round labels, and the rating up the left side, rotated, in the chosen units ("Rating (points
vs average)" or "Rating (Elo)"). Every club is a thin muted line (`--muted` at 35%); picked clubs are 2.5px in their club
colour with round ends and corners, over a 5px `--line-edge`: a halo in the ground colour in light mode, parting
crossing lines without outlining them (an ink edge made light mode heavy and dark mode neon); in dark mode a faint light
edge (white at 28%) on every line, as the club swatches have, so navy and black clubs hold on charcoal. That dark-mode
edge is provisional; to drop it, set the token's dark value to the ground. In dark mode the lines are also lifted
(`.club-line`: OKLCH lightness +0.08, chroma ×1.25, same hue) at the usual width, because a thin line on charcoal, with
a light edge beside it, reads duller than the same colour as a block; the swatches and bars keep the true colour, and so
does a browser without relative colour syntax. No clash colours on this page: every line wears its club's primary (some
clashes are unavoidable among 18; the list and tooltip name clubs). The Average rule (0 pts / 1500 Elo) is a 1.5px
`--ink` line; its value ("0" / "1500") at the left and "Avg" at the right (short, to give the plot the width) are 12px 600 ink labels, never fluoro
(the zero is the scale's, not a verdict); other gridlines are `--rule`. The page's one always-on fluoro is in the list:
the top-rated club's rating sits on a fluoro chip with the ink edge (`marker-edge`), on whichever row a sort puts it,
as the Brownlow leader's win chance does. Hover (desktop) or tap (phone) snaps to the nearest point
within 24px: that line lifts out and a square `--surface` tooltip with an ink ring names the club, round, rating, change
and game. Fluoro marks the model's reading where you point: the hovered point is a fluoro dot and the tooltip's rating
sits on a fluoro chip, both edged in marker ink in both modes (the dot must hold on any line, Richmond's yellow
included). Changes read "▲ +4.1" / "▼ −2.0": the arrow in `--up` green / `--down` red, the signed amount in ink.

**Motion:** a picked club's line draws itself in from the season's start (520ms, ease-out-quart, 28ms stagger) on load
and when picked; the other lines fade in (400ms). Lines keep a fixed drawing order: hover lifts a copy of the line on
top (never animated), because moving a line in the DOM restarts its animation. Clicking a line picks or unpicks its
club; on a phone the first tap shows its details and a second tap on the same line picks it. Every club starts picked
(the whole chart draws in, highest rated first). Pointing at a club, on the chart or at its row (or focusing the row),
lifts its line, shades its row, and fades the other picked lines to 30% so it stands out among 18; a row lights the line
without the details popup. Off under reduced motion.

The ranked list beside it is the control (club chips at the 36x20px Club Chip size on phones, as the ladder's): each row is an `aria-pressed` toggle ending in the picked line's colour (8px
clear of the Season column; with the club swatch's `--field-edge` drawn outside the bar: none in light mode, a faint
light rim in dark; inset, it ate into dark clubs' bars so they looked thinner), with the change over the last three
games and since the season's start; club short names below 2xl (the code swatch carries identity). Rating, Last 3 and
Season headings sort the list (largest first, then smallest); the sorted heading turns ink with a ▼/▲ after it; rank
stays the rating rank. Change colours reach 7:1 (AAA) on ground and surface in both modes; the arrow and sign still
carry the direction. The chart's top tick label centres on the list's headings. The controls row above the chart and
list holds Clubs (Show all / Clear all), Show ratings as, and Season, each a labelled box of the same height, so the
chart and list start level. Points | Elo is a segmented control, the chosen side filled ink; it only relabels: the lines
never move.

### Count Sheet (Brownlow)
The season's Brownlow count as a ruled table: the top 25 players by projected total as rows, "Show 25 more players" under it for the top 50 (from lg the table keeps the height of 20 rows, 960px, and scrolls within itself with its heading row pinned to the top and the player column to the left; smaller screens scroll it sideways in the page; whenever it is wider than its view, a second sideways scrollbar sits above it, in step with its own (`TopScrollbar`), so it is in reach without scrolling to the sheet's foot) (rank in condensed graphite, then the club as in the games list (its code in condensed 12px on a 20x36px chip of its primary colour; the club name for screen readers only), then the name in 14px 600, wrapping to two lines when long), the home-and-away rounds as 26px columns. Each played round up to the chosen one is a 22x24px vote cell holding the model's expected votes for that game in four fluoro steps: 15%, 35% and 65% fluoro, then solid fluoro at 2.5+ expected votes; every step prints its figure in condensed 12px (marker-ink on the two strongest steps, ink on the lighter two), and every step carries a 1px ink edge in light mode only. Once a season is counted, its actual votes sit under each cell as up to three 4px ink pips (never fluoro). Every played cell links to that round's games and gains a 1.5px inset ink ring on hover. A heavy 3px ink rule (`rule-strong`) runs down the chosen round's right edge, header included, labelled "After R12" in 12px uppercase beside it (to its left near the grid's end) below 1024px; from 1024px the round heads are buttons titled "After round" (the heading style, over the first round) and the rule starts below that title. Rounds after it are projected: the cell is hatched in hairline diagonals (135 degrees, 1.5px in 5px) and holds a block in a lighter wash of the same step (12, 28, 50 or 65% fluoro, never solid) under an ink hatch at 28%; the first projected cell prints the player's per-game rate once, in place of the hatch. A didn't-play cell is an 8px graphite outlined square, a bye a graphite "B", a played game awaiting its estimate a dotted ink outline (only while any game awaits its coaches votes, the key gains "Coaches votes not out yet" and a muted 14px line under the sheet explains: votes usually arrive the Monday after the round, the last few rounds are held back until the coaches' awards night in late August, and those games are projected from form). On arrival, and on each round change (the sheet remounts), the vote cells wipe in left to right on a diagonal from the top left (520ms ease-out-quart each, 18ms per column plus 18ms per row as shown, as the ladder's finish strips stagger); the range bars draw out from zero with them: the 10–90% band wipes in left to right while the fluoro expected block, then 120ms later the actual tick, slide from 0 votes to their places (520ms ease-out-quart, 18ms per row); all off under reduced motion. A key above the sheet, between the header and the round row, repeats every mark at its own size in 12px graphite, so the marks are explained before the sheet is read. Once a season is counted, its actual winner(s) carry a small ink medal (`MedalIcon`: two ribbon straps over a solid disc with an inner ground-coloured ring, 16px, `currentColor`, never fluoro) right after the name, and the whole row, pinned name cell included, sits on an opaque 8% ink tint over the ground (`WINNER_ROW`); the key shows the medal on that tint as "Medal winner". Counted seasons end each row with a Diff column: actual votes minus the expected total, signed to one decimal with a true minus ("+16.4", "−4.7"), 14px ink, never coloured for good or bad. The summary headings (votes so far, expected, win, top 3, and once counted actual and Diff) sort the sheet as the ratings list does, as links that keep the sort in the URL: largest first, then smallest first, the active heading inked with a small ▼/▲; a row's rank number and the leader's fluoro win chip stay with the projected order wherever a sort puts the row.

The header row's round marks are buttons from 1024px: 27x24px square, condensed 12px, a hairline border on the surface, turning to the ground with an ink border on hover (150ms); the chosen round is filled ink with ground text; a round with no stored projection is a disabled button in faded graphite. Below 1024px the marks are plain labels (the chosen one inked) and the round is a native select ("After round") beside Season.

Each row ends in its numbers: votes so far (14px), the expected total (condensed 18px) with its Range Bar, the win chance in the condensed voice at 16px, top-3 chance (14px) and, once counted, the actual total (condensed 20px). The leader's win chance is the one fluoro chip in the column (48px wide, ink edge); an ineligible player reads "Ineligible" in 12px graphite instead.

### Range Bar
A player's projected total on the sheet's shared scale (0 to the largest high, rounded up to the next 10): a 2px hairline track, the 10-90% range as a 10px-tall 1.5px inset ink outline (at least 3px wide), the expected total as a 6x14px solid fluoro mark with the ink edge, and once counted the actual total as a 2px ink tick the bar's full 20px height. 96px wide, 112px from 640px. One labelled image ("Expected 21.4 votes, 10-90% range 16 to 27").

### Brownlow Games
Below the sheet, the chosen round's games (or the round a sheet cell linked to, with a graphite line saying so). Each game is a ruled block: the time in Meta and, once played, the score in the condensed voice ("BRI 126 – 83 SYD"); then the game's tip as Team Fields with the seam at the stored win probability; then its five likeliest vote-getters as hairline-ruled rows: a 36x20px club code chip, the name in 14px 600, the 3-vote chance in graphite, the expected votes in the condensed voice at 16px, and once counted the actual votes in condensed ink. The player with the best 3-vote chance (the model's call) has its expected votes on a 44x24px fluoro block with the ink edge. In a counted season any other player who polled follows the five, set off by a dashed strong-rule hairline and a 12px 600 graphite "Also polled" label at its start: the same row and columns, never fluoro. Column heads (12px 600 graphite) sit once atop each grid column. A sheet cell's link targets the game, which takes a 2px ink outline, and carries its player (`player=` in the URL): his row in that game sits on the winner row's 8% ink tint with a 3px ink bar at its left, reaching 8px past the rows either side so its content stays in line (never fluoro). If he is outside the five and did not poll, he is listed after them (and after any "Also polled") under a dashed rule labelled "Outside the top 5".

### Fantasy Board
Every listed player for the season as one ruled row (34px; separate borders, so every cell, the pinned one included, carries the hairline): rank in condensed graphite 18px, the club's code on a 36x20px Club Chip (guernsey tag, then the code in condensed 12px `readableTextOn` text, the chip edge), the name in 14px 600 (on phones the short form "J. Dawson" when the whole name passes 9 characters, set at 13px when even that is long; never an ellipsis; the full name for screen readers and in its title), position tags as condensed 12px filled chips (Fantasy position, below), the projected season average in condensed 18px, the Fantasy Range Bar, then right-aligned 14px tabular columns: expected games (games left once the season is under way), total, VORP (signed with a true minus) and next-game chance. Column heads are 12px 600 uppercase graphite; the sorted head turns ink. Avg, Games, Total, VORP and Next game heads are links that sort the board by that column, highest first (as the Sort select; no ascending order), the active one with a small ▼. Games and next-game chance sort without tier rules (tiers are value drops; those columns have none). The Pos heads are left-aligned over the first tag (the number heads are right-aligned over their figures). There is no AFL Fantasy projection column (removed: no public, up-to-date source). Whenever the board is wider than its view (phones, small tablets), a second sideways scrollbar sits above it in step with its own (`TopScrollbar`, as the Brownlow sheet; its 18px strip is always kept on mouse screens, bar or not, so the table never moves). A player whose positions came from team line-ups (not AFL Fantasy's list) carries a 12px 600 graphite "Lineup" mark after his position chips; a player on the AFL.com.au injury list in force (today's for a live season, the one before the next round for a backtest; at most 10 days old) carries a 12px medical cross in ink straight after his name (never red: the site doesn't colour good and bad), its title and screen-reader text the entry as one line ("Hamstring · 2–3 weeks (injury list, 18 Mar)"); when every position on the board is ours the key says so once for the season instead. When anyone on the board carries the injury cross, the key adds the cross with "On the AFL.com.au injury list (hover for details)" (This round's Players and By game views carry the same line under their scale line when a listed player is in the round). The top 100 show first, then a "Show all 786 players" link (a position filter shows its whole pool). Opening is instant: the toggle turns and the panel row opens (300ms ease-out-quart, the Working disclosure's grid-rows transition; none under reduced motion) with a placeholder while his details load (his name, "loading", then the panel's three blocks built from its own parts in grey: titles and captions as ghost text that wraps like the real words, the working, the round strip's and the games' cells in the same grids, counted from the board row, so it opens to the loaded panel's size); closing collapses first, then the URL drops him. A details toggle at the pinned player cell's right (a muted chevron, 24px on phones and 28px from 640px, as the tips page's Working toggle; ink on hover and while open, turned up when open; a link, since the open player lives in the URL) opens the Player Panel, and the name is plain text. This round's player rows end with the same toggle; the open row takes the 8% ink tint (`color-mix(ink 8%, ground)`) on every cell. The key (12px graphite, between the settings strip and the board, so the marks are explained before the rows are read, as on the Brownlow sheet) draws the range mark at its own size (VORP is explained on /about/fantasy, not in the key).

### Tier Rules
Tiers are drawn, not badged. Each tier opens with a 24px rule row spanning the table: a 3px `rule-strong` rule, the same for every tier (forced cuts included). Its caption sits on the ground at the left (pinned while the board scrolls) in condensed 13px ink with 0.08em tracking: just "Tier 2", no range or drop. The logic in one line: a tier of 8+ ends where the sorted value drops at least 1.0 (20 for totals) and twice the median gap of its 10 neighbours each side, or from 3 players at an exceptional drop (3.0 / 60 and three times that median), and at 25 players without either it is cut at the biggest gap in the last 10, soft if that gap is under the minimum. Players with no value on the sort come last under "No season average" (or the sort's name).

### Fantasy Range Bar
A player's projected season average on one scale shared by the rows on show: 20 to 140, widened to tens only when a row on show runs past either end, so no bar is cut off and the scale holds as "Show all" adds rows (printed above the column as its min, mid and max in 12px). A 2px hairline track, the 10–90% Outcome Range (the name every visible label uses, on the Brownlow and Fantasy pages alike) as a 10px-tall 1.5px ink outline (at least 3px wide), the projection as the 6x14px fluoro Range Mark with the ink edge. A range running below a scale would be clipped with its left end open (no left border); the board's scale widens instead, so it doesn't happen there. It draws in as the Brownlow range bar does (band wipe, mark slide, ease-out-quart) but over 750ms rather than 520ms, since the bar is up to 320px wide against the Brownlow bar's 96px and the same time read as faster (`--range-ms`; 18ms per row, capped at row 24) and redraws on any sort or settings change. One labelled image ("Season average 104.9, 10–90% range 87 to 123"). This round's games use the same mark on a 0-based scale per round (80px, 96px from 640px, 144px from 1024px).

### Fantasy Settings Strip
Between two hairlines, 10px padding, every cluster of segments under a 12px 600 graphite label (as the selects): the view switch (labelled View: Season | This round; Season is the rankings board, `view=rankings` in the URL) and, on This round, a Show switch (Players | By game; `layout=games`, Players the default), then the position filter (Season and This round's Players) (All, DEF, MID, RUC, FWD) as segmented links, then the Sort select, a "Search players" field (Season and This round's Players: 40px, the selects' border and surface, a magnifier at the left and, once there is text, the site's drawn cross at the right to clear it (the browser's own clear button is hidden); filters by every word of the name, case and accents ignored, as you type, updating `q` in place after 250ms; shows every match at its overall rank with a count and "Clear search" at the board's foot; 192px from 640px, flexing between 144px and 240px from 1024px) and, from 1024px on their own line below, left-aligned with the other controls, the league's settings (Teams, DEF, MID, RUC, FWD, FLEX, INT for the interchange bench, VORP basis: Per round | Per game played) as native selects. A Segment is 40px tall, 14px 600, a 1.5px `rule-strong` border shared with its neighbour, on the surface turning to the ground on hover (150ms), the chosen one filled ink with ground text (position segments at least 48px wide); every choice is in the URL. Below 1024px the league settings fold into a "League settings" text disclosure (graphite turning ink, the current league "10 teams, 2-3-1-2, INT 4", with " +1 FLEX" after the positions when FLEX is above 0, beside it from 640px, a 14px chevron turning 180 degrees) that opens a 4-column grid (9 from 640px).

### Draft Mode
The Season board turned into a live draft (`draft=1` in the URL), switched by a labelled "Draft mode" Off | On pair after the view switch in the Season controls (the current state filled ink; On sorts by VORP, Off keeps the sort; Sort narrows to Avg, Total and VORP). Marks are kept in the browser, one draft per season.

Rows: each row gains outlined buttons, Taken and Draft (Undo on a taken row): 24px tall (the WCAG minimum target), 13px 600, 6px side padding, sized to sit with the 20px Club Chip and 14px name (developer's call 2026-12-19), a 1.5px `rule-strong` inset ring, turning to ink with ground text on hover (150ms). Below 1024px a draft row is two lines inside the pinned cell, 12.5rem wide on phones (15rem from 640px) so the average and the whole range stay on the phone's first screen: rank, Club Chip, name and details toggle, then the buttons, starting under the Club Chip (the rank column left clear), with any Best tags at that line's right; the row's figures sit top-aligned to the name line. From 1024px it is one line, the buttons first, the name never wrapping. The range column narrows to make room (11rem from 1024px, 12rem from 1440px).

Best tags ("Best DEF", "Best bench") mark the best available player for each open slot in My team: condensed 12px in a 1.5px ink outline, never fluoro under any rankings source, since the pick is the draft's VORP arithmetic on the rankings in use, not a model call. Their title and screen-reader text say so.

A taken row stays in place (shown when Show taken is on) but out of play: the name struck through (1.5px) in graphite, every figure graphite, no rank, the Club Chip at 60% and the range bar at 50% opacity; its Undo button stays at full strength. Screen readers hear ", taken" after the name.

My team sits under a 3px `rule-strong` rule with a condensed 18px title and "n of N" in graphite: from 1440px a 17rem sticky column beside the board, below that a strip above the board (title, count, a Show/Hide text button and the needs line under them) whose slot list is folded until shown. A slot is a hairline row led by a Position Chip (the board's filled DEF/MID/RUC/FWD chips): a starter slot shows its slot's chip; the bench sits below a 3px `rule-strong` rule labelled INT (condensed, as the tier rules), each bench player showing his own position chips. The best available shows once per position group, beside its first open slot. The draft bar's own hairline shows only from 1440px; below that My team's heavy rule follows it directly.

The draft bar (above the board): Rankings (Model | My list | Imported; My list shows once a pre-draft list is saved, Imported once a CSV is, and "Imported" is the old "yours" source) as Segments, with an "Edit list" text link beside them under My list (in the bar's extra slot, so it folds into Draft settings on phones; no "Sorted by My list" chip: the chosen segment and the plain column heads say it) (VORP basis is a league setting, a select beside INT in the League settings, in and out of draft mode) with a 12px 600 graphite label above, then a Show taken (n) toggle segment, then Clear draft as a graphite underlined text action turning ink (it asks to confirm "Clear 12 picks" or "Keep"), with Undo, Import CSV and Export CSV as the outlined icon squares (`ICON_ACTION`). Below 640px the secondary controls fold into a "Draft settings" text disclosure (as League settings), leaving Rankings, Undo and the toggle on the line.

The rankings chooser and the CSV import review are sections between 3px `rule-strong` rules with a condensed 18px title and a 14px graphite explanation (72ch). Their buttons are 40px outlined buttons (the row buttons' ring and hover); the import's file button is drawn as that button (the file input's `file:` variant), its per-row native selects take the site's select border, surface and drawn chevron, review rows sit on hairlines, and "Use these rankings" is the one filled ink button (the one step forward, as a pressed segment).

### Pre-draft List
`/fantasy/list`: every board player in the user's own order, one ruled table of 37px rows like the Fantasy Board (49px on touch screens, `pointer-coarse`, where the rank box and drag handle are 40px tall). Always the latest season (it is for the coming draft, so there is no season select; `listHref` carries no season). Saved in the browser, one list per season. A hovered row sits on an opaque 5% ink tint over the ground, pinned cells included, at once (no fade), and its drag handle inks, so the row reads as one thing to grab (hover-capable pointers only). Columns: rank box, the pinned player cell (drag handle, 36x20 Club Chip with the club name in its title, name in 14px 600, then New / "Not on the board" / Remove, on phones the short name, "B. Smith"), hot, cold and "+ Tier" (their own column, not pinned, with no head; absent on touch screens), Pos chips, Proj avg (condensed 18px), Pos rank ("MID 3 · FWD 1"), Games, Total, VORP, last season's avg, ADP. No club-name column, so positions follow the name at every width.

The list draws the top 200 by default; a Show select (Top 200 to Top 700 in steps of 100, then All; beside Search; folded into List settings on phones) and a muted "Showing the top 200 of N players · Show more · Show all" line under the table draw more.

**Fluoro never appears here.** The order, tiers, New tags, highlight and drag ghost are the user's, not the model's.

- **Rank box.** 48x28px (40px wide on phones), condensed 17px tabular figures, a 1.5px `rule` border turning `rule-strong` on hover and focus, the ink focus ring, no spinner. An off-board player's box is empty and borderless. A row moved by typing a rank shows the `rule` tint, held for half of 2.5s and then faded back (a CSS animation, `row-flash`, not a transition, so the hover tint stays instant; under reduced motion the tint is held and dropped without the fade).
- **Drag handle.** Leads the pinned cell: a 24px six-dot grip, graphite turning ink, grab and grabbing cursors. Mouse drags from the handle, touch lifts a row after a 200ms press and hold, keyboard moves it with the arrow keys.
- **Drag ghost.** A 36px surface strip in a 1.5px ink ring, `min(22rem, 80vw)` wide, holding the Club Chip and the name. No shadow. The source row stays in place at 40% opacity.
- **Phones.** The 44px rank column and the 160px player cell are pinned together (`RANK_CELL` at `left-0` carrying `PIN_EDGE`, `PLAYER_CELL` at `left-11`). Pos and Proj avg follow with tight padding (`TIGHT`) and a two-line "Proj / avg" head, so the average ends at 357px and shows without scrolling from a 360px screen (not with Byes on), while the rest scrolls sideways under a `TopScrollbar`, as the board. The scroll box must not be `position: relative`, or dnd-kit's touch drag scrolls the page.
- **Tier breaks.** The user's, drawn as Tier Rules: a 32px row (44px on touch screens, with 40px-tall handle and cross), a 3px `rule-strong` rule, "Tier N" in condensed 13px ink at 0.08em, with its own handle and a drawn cross. Once the list has a break, a fixed "Tier 1" rule (no handle, no cross, not draggable) heads the first row. "+ Tier" is a 24px muted graphite text button turning ink on hover, shown with the hot and cold buttons only on the hovered or focused row, so it doesn't repeat down every row; touch screens add a break from the player sheet. Filtered views hide the tier breaks.
- **Hot and cold.** The user's own notes: a drawn flame (`--hot`, orange-red) or snowflake (`--cold`, ice blue), 16px, beside the name, and on My list rows in draft mode; never fluoro. A player is hot, cold or neither. With a mouse, two 24px icon buttons lead the hover column, the one in use in a 1.5px ink ring; pressing it again clears it. They never change the order, tiers or figures.
- **Player sheet.** Touch screens: hold a row (300ms) and let go without moving, and a modal sheet opens from the bottom of the screen under a 3px ink rule: chip, name and a cross, then Hot and Cold side by side and "Add tier break below", each 48px in a 1.5px `rule` ring (ink on the mark in use, which reads "Clear hot"). Moving the finger after the row lifts still drags it. While sorted by a column the tier choice goes. Screen readers get an "Options for" button on each row. A 600-weight ink line above the list explains the hold, on touch screens only.
- **New tag.** Condensed 12px in a 1.5px ink inset ring, 20px tall; "N new players at the bottom" leads with it. "Not on the board" is graphite with a 24px Remove link.
- **Toolbar.** One strip between hairlines: Position segments, Search players, an ADP select (AFL Fantasy, Keeper Fantasy, Slyder Fantasy; the shared native select), "Start from ▾" as a graphite underlined text action, then Undo, Import CSV and Export CSV as 40px outlined icon squares (`ICON_ACTION`; a curved arrow, an arrow into a tray, an arrow out of it; each named in its tooltip and label; the same squares on the Rankings settings and the draft bar), then the league settings on their own line from 1024px. Below 640px it keeps Position and Search, then "Undo · Import CSV · Export CSV · List settings ▾"; the disclosure folds Show, ADP, Start from and the league settings together (named "List settings" here, "League settings" on Rankings).
- **Column sort.** Proj avg, Games, Total, VORP, last season's avg and ADP heads are buttons in the board's sort-head look (ink with ▼/▲ while sorting). A click sorts the view highest first (ADP lowest first), a second reverses it, a third goes back to the list's order; another head starts fresh. It is view-only: ranks stay the list's, nothing is saved, tier breaks and the Tier 1 head are hidden, and the drag handle (keeping its room) and "+ Tier" go. A 14px status line above the table says so: "Sorted by VORP, highest first. Your list and its ranks haven't changed; dragging and tier breaks are off while sorted · Back to my order · Use this order" (the last copies the sorted order into the list after a confirm; tier breaks cleared; undoable).
- **Import CSV.** Reads the list's own export (order and tier breaks come back) or any CSV with a player column; asks before replacing ("Replace your list with the N players in file.csv? You can undo this."), then a 14px line above the table, "Imported N players from file.csv; M rows skipped." with a Dismiss link and a "Skipped rows" disclosure listing each row and why (not on this season's board, two players with that name and no club, already on row n). A file it can't use gets one alert line and leaves the list alone.
- **Start from.** A menu button; the panel has a 1.5px ink border, 40px items tinted with the ground on hover and focus. Opening focuses the first item; arrows move and wrap, Home and End jump, Esc closes and refocuses the button, Tab closes. Items with no ADP yet stay focusable but disabled (graphite, a title saying why). Choosing one asks to confirm before replacing the list.
- **ADP.** Head reads "ADP · AFL Fantasy" (platform in normal case after a middle dot). While no platform has ADP for the season, one 12px graphite line under the toolbar says "ADP shows once drafting opens on AFL Fantasy, Keeper Fantasy or Slyder Fantasy." (`word-spacing: 0.08em`).
- **Empty filter.** "No players match “q” · Clear search" (or "No players here · Show all players") in 14px graphite under the heads.

In draft mode, Rankings > My list orders the board by the list, with its tiers as Tier Rules, and the best available per slot follows the list's order; the numbers (avg, VORP) stay the model's. Column heads are plain text (no sort links) and the caption says "ranked by your pre-draft list, in your tiers". A tier that is wholly taken keeps the list's numbers (Tier 1, Tier 3 shows one ran out). Players not in the list come last under "Not in your list".

### Mock Draft
Setup (`/fantasy/mock-draft`) is an ordinary site page: two groups (League, Draft) under 3px `rule-strong` rules, native selects and Segments, and one filled ink button, "Start draft". A saved draft sits above them with "Resume draft" (or "View results") and "Delete draft", which asks first, in place. The room (`/draft-room`) opens in its own tab (the same tab on phones) without the site's header and footer (`SiteChrome`) and fills the screen exactly (`h-dvh`); its panels scroll, the page never does.

**Fluoro never appears here.** The market order is a blend that includes other people's rankings, the Best tags are VORP arithmetic and the picks are the user's or a computer team's: none of it is the model's call.

- **Band.** The site's dark band in both modes: "Mock draft · 2027" (hidden on phones), whose pick it is, the seconds left when a clock is on, "Round 6 of 12, pick 56" in band-muted, then the controls as 36px square band buttons with drawn icons (outlined, inverting on hover, each named in its tooltip and label): pause or play, skip to my pick (fast forward), undo, leave (a doorway and an arrow; it closes the draft's tab when setup's is still open), sound on or off; then the "Computer picks: normal" select, a "2.8 | #18" pair that switches how picks are numbered everywhere in the room (the current one ringed, as the colour switch; remembered) and the site's colour mode switch. On the user's turn "Your pick" becomes a solid chalk block, the loudest thing in the room. A new draft reads "Starting" there first, until its siren is over, plain, with nobody able to pick. The controls wrap to their own line when they don't fit.
- **Sounds.** Of a ground and of wood, never electronic beeps: every made sound is struck and dies away (`lib/mock/sound.ts`, Web Audio). On by default, remembered. A recorded siren as a new draft opens, the first pick waiting for it to finish (`public/sounds/siren.mp3`, with its own fade), a soft thud per pick, two rising marimba notes on the user's turn, a wooden tick for the last 5 seconds of their clock, the siren again at the end. Switching sound off cuts the siren. Never the only signal: each has its text in the band.
- **Needs line.** Under the band at every size: each slot's Position Chip with "0/2" (INT in condensed ink); a filled count turns graphite.
- **Layouts.** Side by side (default): the panel (Players | Queue | History | My team as Segments) in 29–31rem at the left, the board in the rest. Board on top: the board over three columns, Players (twice as wide), Queue or History (their names are the column's heading, the current one ink and underlined), My team. Chosen in setup, switched by a pair of icon buttons (two upright or two stacked rectangles, the current one filled ink), remembered. Beside them, an arrow button at the panel's top right corner slides it shut to just the arrow and the board takes the room (300ms ease-out-quart, off under reduced motion); the same arrow opens it. The Queue and My team headings stay put above their scrolling rows, their rule 8px clear of these buttons. Below 1024px there is one panel at a time and Board joins the Segments.
- **Player rows.** Two lines, 56px: the name in 14px 600 (short form on phones), with any outlined Best tag beside it, then the small Club Chip and Position Chips; market rank, "Proj avg", last season's average, ADP once a platform publishes it (neither on phones) and VORP, every head a sort button (best first, ink with ▼/▲, in step with Sort by); a 36px star button (a drawn star, filled ink when queued) and Draft, both 40px tall because a pick can be against the clock.
- **Leaving.** In Players and Queue a drafted player's row doesn't vanish: it fills with his position's colour (as on the board), just his Club Chip and name at the left and who took him in condensed 16px at the right ("Team 4", "Your pick"), holds 750ms, then folds shut in 250ms (ease-out-quart). Under reduced motion it holds and goes. Draft stays off until the rows have settled, so nothing moves under the pointer.
- **Board.** Teams across, rounds down, in snake order. Columns at least 6.25rem and rows 4.1875rem (four lines, the last left to the pick number), growing to fill. A made pick is filled with the colour of the player's most valuable position in this league, or the one the user moved him to (`--pos-*`) in marker-ink: the short name in condensed 13px (one line for all but the longest, such as Wanganeen-Milera, which take two and use the last line too, so every row is the same height), then the positions, then the club code, both in 12px; nothing is cut off (the club's full name is in the name's tooltip). Every square has its pick number at the lower right, as round.pick ("2.8") or overall ("#18"), so numbers line up across a round; an open cell is the surface with just that, in graphite; a pinned last column holds an arrow for the way each round runs; the pick on the clock is solid ink and reads "Picking". The user's column has an ink head and 2px ink sides. Team names and round numbers stay pinned, and the board scrolls itself to the pick on the clock.
- **History.** Every pick made, latest first: its number in graphite, then "**Max Gawn** drafted by **Team 8**" in 14px ("you" on an ink block for the user's) over the small Club Chip and Position Chips.
- **My team.** As draft mode's: a starter's slot as a Position Chip, the Club Chip, the name and "also" with a Position Chip for each other position (at FLEX just the chips); the bench under the heavy INT rule (`InterchangeRule`), each player wearing his own chips. Move opens "Play at" with the other slots he can fill. Results use the same rows (`SideRow`) with points at the right.
- **Results.** The league table (the user's row filled ink), starters by position against the league, best value and biggest reaches, any team's side, then the whole board, then one 12px graphite line linking to the support page (new tab; the room has no footer). Projected points and places, no letter grades.

### Player Panel
Opens in place under its row (a full-width table row; pinned to the scroll box's width so it stays in view when the board scrolls) on the surface colour, 16px padding (24px sideways from 768px): the name in 18px 600 with the club in graphite (and under it, when he is on the injury list in force, its entry in 14px graphite: "Hamstring · 2–3 weeks (injury list, 18 Mar)"), a "Close" text link with a cross at top right (Escape closes too, and focus returns to the row's toggle), then three blocks side by side from 1024px (0.85 : 1 : 1.25, 32px apart), stacked below, each under a 3px `rule-strong` rule with a condensed 18px title: Next game (the Working Ledger), Rest of season (the Round Strip), Season so far (the History Chart and his games). Backtest seasons retitle them ("After R12, as it happened", "The season"); before a player's first game, the third block is still this season's: the chart runs over the season's rounds with the pre-season projection and no scores, and his games read "No games played yet this season."

### Working Ledger
The next game written out so it reproduces: opponent (a graphite "vs" at home or "@" away, then a Club Chip with the club name), the game time in 600, his status, expected time on ground, then a four-column ledger in 14px tabular figures: the stat in graphite, the count to 2 dp, "× 3" in graphite (true minus for "× −3"), "= 6.27". Each subtotal is the printed count times its weight. Under a 1px `rule-strong` rule: "Expected score", its 10–90% Outcome Range in graphite, and the total on a fluoro block in condensed 18px with the ink edge (`working-total`). In a backtest season the block is his first game after the board's round ("Next game: Round 13") and ends with "Actual score" and his score in condensed 18px inside a 1.5px ink outline (what happened: never fluoro), the same width as the expected score's fluoro box and lined up under it at the right; after the last game, "No more games after this round".

### Round Strip
The rest of the season as 64px cells in an auto-filling grid (at least 44px each, 4px apart): round mark ("R7", "OR") in 12px, the opponent's code in condensed 12px after a quieter 10px "vs" (home) or "@" (away), and his expected score in condensed 16px, washed in fluoro by his chance of playing in the vote cells' steps: under 5% unwashed (a hairline box, graphite), then 15%, 35% and 65% fluoro, and solid with the ink edge at 90%+. A bye is a hairline box with a graphite condensed "B"; a round the injury list rules him out of (on the list and under 5% for that round) a 1.5px ink outline with the injury cross, every such round, not just the next. Backtest seasons show what happened instead, his score in ink in hairline boxes, never fluoro. A 12px graphite line under it says what the wash means.

### History Chart
Custom SVG (stretched, non-scaling strokes) with HTML dots and labels, 176px tall: hairline gridlines with 12px graphite ticks, the projected season average after each round as a fluoro step line (3px over a 5px `marker-edge` stroke, square caps) over its 10–90% band at 45% fluoro, and his actual scores as a 1.5px ink line joining them in round order (a missed round is a longer segment, not a break) under 8px ink dots ringed 1.5px in the surface colour. In a backtest a 1.5px ink rule marks the round the board looks from, labelled "After R12" in 12px 600 ink. A figcaption key in 12px graphite. Below it his games as small hairline cells (round, Club Chip, score in condensed 16px, time on ground), never fluoro.

### Fantasy Round Games
This round opens on its Players layout: a condensed 24px "Round 1 players" heading and a graphite line naming the scale, then every player in the round as one ruled table read like the Season board (34px rows, separate borders, the player cell pinned on phones with the details toggle at its right, a second scrollbar above when it is wider than its view): rank, Club Chip, name (the phones' short form) with the injury cross after it when he is listed, his AFL Fantasy position chips then his status tag (straight after the player at every width, as the board's Pos), the projected score ("Proj") in condensed 18px to two decimals (on screen without scrolling on phones, where a status tag sits under the position chips), the opponent's Club Chip (its own colour) after "vs" at home or "@" away in one fixed 16px slot, so every chip lines up ("at" for screen readers), DvP (his position's match-up, signed to one decimal on the Defence v position fills; a graphite line above the table, its first words in ink 600, says it is noisy until five rounds have been played), then what he has scored, right-aligned 14px tabular: the season's average ("2027 avg"; last season's for everyone until someone has played), L5, L3, L1, L3 v Opp and L3 Venue, a graphite dash where there is nothing and the scores behind each in its tooltip; last, his range mark on the round's 0-based scale (144px from 640px, 176px from 1440px) with min, mid and max printed under the "10–90% Outcome Range" head. The columns up to DvP take only the width they need; spare width goes to the figures. Highest expected score first; the position filter and search narrow it with the ranks kept overall and a "3 of 412 players shown" line below; an open player's panel opens under his row as on the board. "By game" shows the round game by game, below.

This round's By game layout: a condensed 24px "Round 1 games" heading and a graphite line naming the scale, then each game as a ruled block (40px below): time in Meta and the venue in graphite, the game's tip as Team Fields with the seam (club chips and names when there is no tip), then the home and away clubs' players as two columns (one below 768px), each headed by the club name in 14px ink and graphite "Proj" and "10–90% Outcome Range" heads. A row (at least 34px, hairline above) is a Club Chip, the name in 14px 600 (with the injury cross after it when he is on the injury list in force, as on the board), his AFL Fantasy position chips (as on the board), a status tag, the projected score in condensed 18px to two decimals and its range mark. Status tags are 12px 600 graphite outlines, and only INT (the team sheet's word for the interchange bench), Emergency, or Expected (when his club's team isn't named but the other's is); Selected is the norm and untagged. When neither team is named the game says once, in graphite, "Teams not named yet: projecting each club's listed players most likely to play". His details toggle (the row's last item) opens his Player Panel across both columns under his row, which takes the 8% ink tint reaching 8px past the row either side.

### Player Trends
`/fantasy/trends` (surface brief `.impeccable/surfaces/app-fantasy-trends-page-tsx.md`) sits under the Fantasy sub-navigation (Rankings | Player trends; `components/fantasy-nav.tsx`), the same `SubNav` component and look as the About pages' sub-navigation. Title "Player trends · 2026" with the status chip, one graphite line and "How trends work", then Season and After round selects and one row of labelled clusters of joined 40px segments, the same buttons as Rankings (`components/segmented.ts`; current one solid ink): View (Biggest movers, Points, Role, Stats), Direction (Rising, Falling), Recent games (Last 3, 5, 8), Position (All, DEF, MID, RUC, FWD), then Measure (Role and Stats) and the player search. The list is a ruled table read like the Fantasy board: 12px uppercase graphite heads, hairline rows, Club Chip, name (with "Last played Round 7" beneath when he missed his club's latest game); positions are their own column after Player (not pinned); each mover's Driver is written out ("CBA share 43% → 68%", two lines when two drivers count), never an arrow icon, sparkline or red/green delta. Share and time-on-ground changes are in percentage points: the column is headed "Change (% points)" and reads "+27" (a caption says "37% → 64% is +27 percentage points"; never "pts" or "pp", which read as fantasy points or jargon); other views head it plain "Change". Biggest movers ranks by the model's lasting impact in-season (the list drops rows whose first driver is under 1.0 point in the list's direction or who missed more than one game); fluoro (with the Fluoro Edge) marks only that lasting impact number, and only when the board is ranked by it; the fallback ranking, Size of change ("13.1×", how unusual the change is for that measure), is plain ink, as is the pre-season board (no model call across an off-season). The "model agrees / model doesn't" cue beside Projected avg is 12px graphite. On phones the Player cell is pinned and narrow (7.25rem): the name on line one (the short form when long), the club chip and position chips under it (the Positions column shows only from 640px), then Driver (label over "season → recent") and the ranking (Lasting impact), both on the first screen; long heads wrap, and the rest of the row scrolls sideways.

### DPP watch
`/fantasy/dpp-watch` (Fantasy sub-navigation, after Player trends): players whose recent role isn't one of their AFL Fantasy positions. Title with the status chip as on Player trends, one graphite paragraph, then Season, After round, the Recent games segments (Last 3 | 5 | 8, as on Player trends), Listed as and Playing as selects (two by two on phones) and the search. Two ruled tables, "Targets" and "Be careful", each a 20px condensed heading with its count in graphite and a one-line note. Three columns so a phone never scrolls sideways: the player (name, then club chip and listed position chips), Playing as (the position chip the role would earn, with "Inside" or "Outside" in 600 beside a MID chip, then its evidence chip, the two reasons at 12px beneath, then a 12px line: "Possible reason:" in 600 ink with who is out, the shares with and without him in graphite, and any swap ("swapped roles with ..., now playing forward"), or "No clear reason in the team list" in graphite) and the window's average ("Last 5 avg") over "FWD avg 60". Evidence is weight, not colour: Strong is solid ink, Possible an outline. No fluoro (rules, not the model); the chips carry position colours only, never good or bad. (Until 2026-12-28 the role was a coloured disc: a second code for the same colours, and round.)

A View switch (joined segments: Watch list | Position updates) sits above the controls. Position updates lists AFL Fantasy's in-season updates, newest first, each a ruled table under "After Round 17" with its own graphite count line; the season's total is one ink line above them. Four columns: the player (name, club chip), Old and Updated (position chips, "DPP" or "TPP" after the updated set and "Added FWD" beneath; on phones the chips stay side by side, 2px apart, and Our call narrows to its chip's width; three chips may wrap below 390px and pairs only below 360px, so nothing scrolls sideways) and Our call (the same Strong and Possible chips; Earlier in 600 ink, Not flagged and Not counted in graphite, so hits stand out by weight; never green or red; flagged players get the watch list's reason line beneath, below 768px as a full-width line under the row). Controls: Season, Our call, "Our call based on" (Last 3 | 5 | 8: it changes the calls, not who is listed), search.

### With / without
`/fantasy/with-without` (Fantasy sub-navigation, after DPP watch): teammates' numbers with and without a missing player, or one player's with and without each teammate. Title, one graphite line and "How it works", then a View switch (joined segments: Who benefits | One player), Club, Missing player and Look back selects (a look back is its years, "2025–2026", so it fits half a phone's width) and the search, two by two on phones. A search lists up to six players as links, highest average first, one per 40px line on phones. The 20px condensed heading carries the Club Chip and one line saying what Likely to last means; everything else is said below the table, so the first row stays high on a phone. The page opens with nobody chosen ("Choose a club", "Choose a club first") and a Notice in place of the table saying what to pick; choosing a club leaves the player to choose.
- **Table.** Two rows of 12px uppercase graphite heads: groups (Points, Share with → without, Average, Games) on a hairline as wide as their columns, then the sortable heads. Diff in graphite, then Likely to last in 600 ink (the default order), so it reads as raw, then discounted. The shares come before the averages because they say more; a share column that is a dash in every row is left out, and so is a dash-only share in the opened games. The player is pinned at the left; phones use the short name with his position chips and "6 games" (without him) beneath. A teammate off the club's list is tagged in 12px graphite with the club he is at now ("Now GEE") or "Former", explained under the table; the player select says the same in brackets. No fluoro (not the model's call) and no green or red.
- **Opened row.** The whole row toggles (the chevron and name are the button for keyboards and screen readers). The games sit on the surface colour at 12px, newest first, at most 20, club codes on phones, both averages beneath.

### Byes on the fantasy boards
Off by default everywhere. **Rankings (Season), draft mode, pre-draft list:** an Off | On segment labelled Byes (beside Sort; in the list it folds into List settings on phones) adds "Bye 14" to the position cell, 12px graphite, right-aligned so the rounds line up (`components/bye-tag.tsx`). No column, no ring, never fluoro: it's the fixture, not the model. **This round:** `components/on-a-bye.tsx`, a closed disclosure under the settings, "On a bye in Round 14" with the clubs' chips; opens to the top 20 off in the bye planner's own player list. Absent in a round without byes. **Mock draft:** "Show byes" is an underlined text button in the Player head (no room in the filters), and puts "Bye 14 · have 3" on a row's second line; My team opens with the bye strip (`components/mock/bye-strip.tsx`), headed "Byes / # Players off" at the left, then a cell per bye round, "R14 / 3", the same size whatever is drafted. A round the side can't cover is inked with "1 short" on a third line. The results put "Worst bye R14: 5 off, 1 short" under each team's name. The pick board carries no byes.

### Bye planner
`/fantasy/byes` (Fantasy sub-navigation, last): title, one graphite line and "How it works", the Season select, then By round beside By club (20rem) from 1024px, stacked below it. A round's row holds its dates in graphite under the round (in the opened row on phones), the 36px Club Chips of the clubs off, and counts of the top 100 players off, in all and under each position chip: the most in a column is bold ink, the rest graphite, never fluoro. The whole row opens the players' names on the surface colour, one round at a time.

### Classic Squad
`/fantasy/classic` (Classic's default view): the best 30 we can find under the salary cap, or the visitor's own. Title, **Squad | Prices** switch, one line saying whose squad it is, "How it works"; then a sticky bar of four figures in condensed type and the controls. Only "Points a round" is fluoro: it is the model's call. Team value, Bank (the money left under the cap, or a team's own) and Worth after R6 are ink. All four dim with the squad while a new one is worked out. The setting pair carries its label, "Strategy", at 12px above it.

- **Ground.** An upright AFL ground (165 x 135 m, turf `--turf`, markings `--turf-line`, posts in ink), lines only, no gradient, grass texture or shadow. The boxes may overhang it. It is sized by the rows of boxes so both sets of posts stand clear; where the width doesn't allow its proportions it gets narrower, never cropped, and posts, squares and centre circle keep their shape. Line names at the left from 768px, the interchange at the right with the utility beneath the forwards'; on phones the interchange follows the field as four columns, each headed by its position on that position's colour, then a full-width ink "Utility" band with its one box centred under it.
- **Player box.** A flat club field capped by the guernsey as on the tips' bars (20 / 24 / 28px wide by the box's width, 17px in the smallest), club code, Position Chips and what he should score in the round on show if he plays, in condensed 22–28px; under it, on the surface, his name (15px 600) with any mark, "@ STK" or "v WBD", his price and its change (projected by the end of the round on show, or the real one after the last round), and at the lower right the stat the visitor chose (ownership until they do), after the toss-up arrows so it always ends at the edge. Sized by its own width: two lines under the field from 152px, three below; the club code shows from 138px (146px beside two positions), and a long name narrows on Archivo's width axis rather than cutting it. Two positions are cut to first letters under 112px, three always ("D M F"), with 5px either side of each letter (4px and 2px in the two smallest boxes); one position keeps its full chip. Open: a 3px ink edge.
- **Marks.** The captain's box has a 2.5px edge in `--captain` #f5a622 and the vice-captain's in `--vice` #01a7fa (the developer's colours, both modes): each line's emergency has one in `--emergency` #b55dae. Inside the edge the box takes an 18% wash of the same colour over `--surface` (13% in dark mode, to keep the grey text readable; over `--ground` on hover), as the edge alone was easy to miss in light mode. No letters and no glow (the developer's call, 2027-01-02); the same edge and wash run round their rows in the list, and the key and the panel's buttons show it small. The title and accessible name say which. A lock and a pencil (his numbers are yours) as small drawn icons. Two opposed arrows mean a toss-up: someone else comes within 5 points a round (it was "Close", which read as shut). None until the squad is full.
- **Over the squad.** A round stepper (two arrow squares, "Round 3" in condensed type at 22px with "1,606 proj points", and the season's points so far at 12px under it) with two labelled controls at the right, under it on phones: Price change (After R3 | Last round) and, on the ground only, the Stats select; then "This squad is only as good as its projections. Disagree with one? Open the player and enter your own.", then the key. Every opponent, score, chance and captain under it is that round's.
- **A round played.** The stepper goes back to Round 1: the points scored in 600 ink, with the projection and the season's total under them. Each box's big number is then what he scored (a dash if he missed), "proj 94" takes the stat's place, and the price and its change are that round's. Nothing opens. A line says whether it is the squad this browser had at the time. The list becomes Projected, Scored and Difference.
- **Working.** While the solver runs the squad dims under a ruled block: what it is doing, a bar that keeps moving and, from the third second, the seconds and "Older phones can take up to 20 seconds." Under reduced motion the seconds alone show it is alive.
- **List.** The same squad as a ruled table by line, rounds across, for comparing figures.
- **Right column** (from 1280px; a bottom sheet below that): the open player (Lock, Rule out, Remove, Captain and Vice for the round on show, his average and chance of playing as fields, six games with score and chance, "Instead of him") or "Build around a player"; then Locked, Improve this squad and What changed. Blocks with nothing to say are left out.
- **Your team and trades** (from Round 2). Filling in his own team, the right column is a "Your team" block: one sentence, "Money left ($000)" as a small field, "Set as my team". Set, it is "Trades for Round 8": a stepper with "2 trades left" between − and + squares, the bank and an "Edit my team" text button, then "Best trades" as ruled pairs (the player out in the first row, the one in under it after an arrow, each with his Club Chip, position and one 13px reason), what the set adds in 600, in the bar's own figures, who has to change position first, and one button for all of them; "Or" lists other sets, each with its own "Make". Trades already made stay listed above them (Out, In). Nothing worth it reads "**Hold.**". Over the bank is said in ink, not colour alone. On phones nothing is worked out until "Look for trades". Beside our own squad it is only the way to start a team.
- **"Out?" tag.** On the ground a 14px ink label at the top left corner of who the best trades would take out, over his guernsey, clear of his score and of the edge of the box above; for the coming round only. Ink, as it is arithmetic on a choice still to make.
- **Loophole.** A block under the trades, on the surface like them: who as vice-captain and captain with their days, the score to keep and what to do then, what it adds, "Use these" (then "In use"). Never over the ground, which mustn't move. As it is last in the column, the status line says "Loophole this round" as a link to it until it is in use; on phones "See trades" goes to the trades the same way.
- **Status line.** One line of fixed height between the controls and the ground, so the boxes never move: what a lock cost, what is being worked out, what to press. Anything that removes the button just pressed moves focus to the nearest heading.

### Classic Prices
`/fantasy/classic/prices` (Classic's Prices view; Fantasy sub-navigation "Classic", after Rankings): AFL Fantasy's prices beside our figures. Title "Classic prices · 2027", one graphite line with "How it works", then a 12px line crediting AFL Fantasy for the prices with their date ("and may be out of date" once they miss a round) and calling projected prices a rough guide. Position segments, search and the export square. One ruled table, 12px uppercase heads, every one a sort link (▼/▲ while sorted; opens by Price, highest first): player (pinned; the name opens his panel on Rankings), Pos, Price and Value in 600, Priced at, Proj avg, Games, Breakeven, Owned, then Price after R3 and R6: the price with its change (`ChangeValue`) over its 10–90% range at 12px. On phones the chips go under the name and heads wrap, so Value shows without scrolling at 390px. A column nobody has a figure for is left out, never a column of dashes. What the columns mean is a closed 12px disclosure above the table, since titles don't show on touch; the intro warns that the biggest Values often play few games. From 1024px the table keeps 60rem and scrolls within itself with its heads pinned, as Fantasy data. Sorted by a projected price, the head says "by change" and the change is set at 14px 600; a range that is all one price reads "Likely unchanged". No fluoro: the page is prices and arithmetic on them. A range's label is an `aria-label`, not hidden text, which would widen the page from a cell scrolled out of view.

### Fantasy Data
`/fantasy/data` (Fantasy sub-navigation, between Rankings and Player trends; renamed from Role data 2026-12-24, `/fantasy/roles` redirects with its query): each player's fantasy points and roles, round by round, as one players x rounds grid per stat (Defence vs position is a table of clubs, below). Title "Fantasy points · All clubs · 2026" or "CBAs · All clubs · 2026" in the condensed voice (its caps keep the plural's "s" lower case; the club by its user-facing name, "Western Bulldogs"), one graphite line and "How it's measured" (`/about/fantasy#fantasy-data`), then Stat (Fantasy points, the default, then Defence vs position, CBAs, Kick-ins, Ruck contests; a select since 2026-12-27, when five no longer fitted as segments), Season and Club selects (phones: Stat on its own line), then labelled clusters of joined segments as on Player trends: Show (Share, Count on every stat; Fantasy points and Kick-ins default to Count, CBAs and Ruck contests to Share), and the player search. Every control is a URL.
- **Grid.** A ruled table read like the count sheet: 12px uppercase graphite heads on a hairline, the player pinned at the left, an 11.5rem column from 640px led by his Club Chip (the short form on phones; a name over 16 characters takes its initial, "L. Davies-Uniacke"), Gms, Avg (share or count; kick-ins under Count: KI/game), then PO% on kick-ins (play-ons ÷ kick-ins) or HO% on ruck contests (hitouts ÷ contests), then one 32px column of 12px figures per round played (OR, R1 ...), so a full season fits a 1280px screen without scrolling sideways; from 1280px a grid of 12 or more rounds stretches to the page width (fixed layout, the round columns sharing the rest; 42px at 1440px), so a wide monitor has no empty band at the right. Every head sorts (a link, ▼/▲ while sorted; Player starts A–Z, the rest highest first); with no sort chosen the grid is in Avg order as shown, highest first. From 1024px the grid keeps 60rem and scrolls within itself with its heads pinned to the top; it has a TopScrollbar at every width; phones scroll it sideways in the page, bleeding to the screen edge.
- **Shading.** Four steps, red → orange → yellow → green (`share-1` to `share-4`), at fixed round numbers chosen from the 2021–2026 data (natural breaks, and what the club's top player does each game), not recomputed per season: CBAs 25 / 50 / 75% (75%+ a full-time midfielder); ruck contests 15 / 40 / 65% (a lead ruck has a median 73%, the second ruck about 22%); kick-ins 20 / 35 / 50% (the main kicker has a median 50%, the second about 27%); fantasy share 4 / 5 / 6% of the club's points (an even share is about 4.5%), printed to one decimal ("6.3%"); fantasy points under Count by the score itself, 60 / 80 / 100. CBAs, ruck contests and kick-ins shade by share in both Share and Count modes, so colour reads as role share; fantasy points follow the mode shown. The key prints the bands in use. Pastel fills with ink text in light mode, deep fills with chalk text in dark mode, no edges. Recorded stats, so never fluoro (the developer's call, 2026-12-24, after an ink ramp read too heavy and fluoro washes blurred together). The steps say how much (of the role, or of the club's points), not good or bad, and every cell prints its figure, so colour is never the only cue. A missing share (the club's total not recorded) prints a dash.
- **Key.** A 12px graphite line above the grid, as the count sheet's: "Shaded by share of the club's …", the four shade steps as 18x16px swatches (a hairline edge, so the lightest shows), a stacked "7 over 6 Kick-ins over played on" (or "31 over 12 Ruck contests over hitouts") under Count, then the bye and didn't-play marks.
- **Marks.** As the count sheet: a bye is a graphite "B", a game his club played without him an 8px graphite outlined square; both labelled for screen readers ("R5: bye"). Under Count, kick-in and ruck cells stack two figures, 12px over 10px with no slash (kick-ins over played on, ruck contests over hitouts: two-digit pairs such as 88 and 37 don't fit a 32px column side by side), spoken as "R5: 5 kick-ins, 4 played on" or "R5: 31 ruck contests, 12 hitouts"; "0" over "0" for a game with none. On phones the short name keeps its initial with the surname (a non-breaking space; a hyphen may still wrap).
- **Show more.** All clubs without a search draws the first 200 rows in the current order, then an underlined "Show 200 more (468 not shown)" link under the grid adds 200 at a time (`limit` in the URL; any other change draws the first 200 again). A single club or a search shows every player.
- **Defence vs position.** `stat=dvp`: Stat and Season share a line on phones; Show (vs average, the default, then Points), Position (All, DEF, MID, RUC, FWD) and Games (Season, Last 5; All only) replace the club select and the search. All is a summary, at most 56rem wide and fitting a phone (clubs as chips there): 44px rows, the figure in 600 over its place ("1st" = best match-up) at 11px. One position is a clubs x rounds grid with the player grids' 32px round cells, pinned club column, "B" byes and stretch, led by Avg and Last 5. Colour is always the difference from the players' usual scores, as printed, under Points too: below −5 `below-2` (strong red), −5 to −2 `below-1` (light red), within 2 no fill, +2 to +5 `above-1` (light green), above +5 `above-2` (strong green). A two-sided scale of its own, never yellow or orange: on the other stats yellow is the second-highest step (developer's call, 2026-12-27, after a five-step red to green read as a clash). Here green does mean good (for the player facing that club); every cell prints its figure.
- **Empty states.** Notices: "No players match “q”" with Clear the search, "No players with a recorded … this season", and "No role data for that season or club" (2021 onward) with a link to the latest season.

### Season Chances
`/ladder/chances` is the Ratings chart with chances (`components/club-line-chart.tsx` draws both; `components/chances-view.tsx`). The axis starts at 0% and ends at the next round step; slots run Pre, OR, 1–24, then the finals weeks. "Chance of" (Premiers, Grand Final, Top 4, Finals) is a segmented control that re-ranks the list and redraws the lines. It opens with the eight clubs whose chance peaked highest picked, not all 18: most flag lines sit near 0%. The list shows every stage for every club, the chosen stage in ink, the leader's figure the page's one fluoro chip. Before Round 1 a "No games yet" note stands in for the chart.

### About Pages
`/about/glossary` lists every term in four groups, A to Z, as a ruled definition list (11rem term column from 640px, stacked below), each ending in a link to its full section where there is one (`lib/glossary.ts`). A new term on a page needs a line there.

`/about/fantasy` follows the other About pages: the About sub-navigation, Body Reading prose in 68ch sections 40px apart, and its evidence table as a ruled table (12px uppercase graphite heads, dashed row rules, at most 704px wide, scrolling sideways on phones), ending in an underlined link back to the page it explains.

`/about/changelog` lists the days something changed, newest first: the date as the section heading (a 14rem column beside the changes from 1024px, above them below that), then each change as a 24px kind tag, a 600 title, one or two reading sentences and an underlined link. Tags: Model is filled ink (it moves numbers); New Feature has an ink ring; there are no others (developer's call). Never fluoro. A short key sits under the lead.

`/about/support` is the lead, two short paragraphs, one 44px ink button to Ko-fi (`KOFI_URL` in `lib/site.ts`, new tab) and a line on other ways to help; no Ko-fi branding or widget. The footer links to it ("Support the site").

### Notice
Empty and error states are a ruled block, not a card: a 3px ink rule, a condensed title at 24px and a 14px graphite explanation, capped at 672px wide.

### Loading
Skeleton rows match the real grid in the hairline colour and breathe (opacity to 0.55 over 1.6s, staggered 60ms); the breathing stops under reduced motion.

## Do's and Don'ts

### Do:
- **Do** draw every game as two club fields meeting at a fluoro seam on the shared dashed 50% axis.
- **Do** keep fluoro (#edff33) for the model's voice: tip, tip that came in, record strip, round score chip, seam, Working result, plus the logo's ball.
- **Do** show a wrong tip as a hollow, struck-through marker with a cross, and a correct one as fluoro with a tick.
- **Do** use the condensed voice (wdth 62, 850, uppercase) for codes, numerals and titles, and wdth 100 for reading and controls.
- **Do** pick text on club colours with `readableTextOn`, choose field colours with `fieldColours`, and always print the club code, on its field or in the lane beside it.
- **Do** keep UI text at 14px or more and captions at 12px or more, and meet WCAG AA in both light and dark.
- **Do** use the drawn 16px square-capped icons from `components/icons.tsx`.
- **Do** use native selects for pickers and put the choice in the URL.
- **Do** keep motion to the seam's arrival, the Working reveal, the finish strips, the ratings lines drawing in, the
  Brownlow vote cells filling and the range bars (Brownlow and Fantasy) drawing out, and switch them all off under reduced motion.
- **Do** draw every projection with its 10–90% range on a scale shared by the rows on show, the projection a fluoro mark and the range an ink outline.
- **Do** mark tiers and thresholds with rules (3px `rule-strong`) and a condensed caption, not badges.
- **Do** show the model's expected votes in fluoro steps and counted votes in ink; hatch and wash projected rounds so they stay behind played ones.
- **Do** define new colours as `light-dark()` tokens in `globals.css` and use them through their Tailwind names.

### Don't:
- **Don't** use cards, rounded corners or drop shadows; the only shadow is the 1px inset field edge.
- **Don't** colour outcomes red or green.
- **Don't** use club colours as text colours or as decoration outside fields, swatches and the Working stack rule.
- **Don't** draw a game's win probability as a thin bar or a stat tile; the field width is the probability.
- **Don't** use fluoro for links, buttons, headings or highlights that the model did not produce.
- **Don't** draw draft mode's own picks (Best tags, My team's best available) in fluoro: they are VORP arithmetic on the rankings in use, not the model's voice.
- **Don't** use icon fonts, emoji or text glyphs as icons.
- **Don't** use raw hex in components; use the tokens (club colours from `lib/teams.ts` are the one exception).
