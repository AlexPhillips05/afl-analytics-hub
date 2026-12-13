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
Club colours are data, not tokens: each club's primary colour lives in `lib/teams.ts` (an unknown club falls back to a neutral grey). Text on a club colour is chosen by contrast (`readableTextOn`: white or near-black, whichever reads better). Each club also has a **clash colour** (its second colour). Like the AFL's clash guernseys, when two clubs' primaries are within CIE76 Delta E 30 of each other (navy v navy, red v red, blue v blue), the away club's field wears its clash colour; the home club always keeps its primary (`fieldColours` in `lib/teams.ts`; a test checks every possible pairing ends up at least Delta E 30 apart, and every clash colour passes AA with its text). Pale fields (the white clash colours) get a 1px ink edge in light mode so they hold against chalk (Richmond's yellow and the gold clash colours hold on their own and take none); in dark mode they take the same faint edge as every club. A club's code is always visible: inside its field when the field is at least 4rem wide, otherwise in ink in the lane just outside the bar, so colour is never the only carrier of who is who.

### Named Rules
**The Model's Voice Rule.** Fluoro marks only what the model says: the tip, a tip that came in, the record strip, the round score chip, the finish strip, the seam, the Working result, the ratings chart's hovered reading, and on the Brownlow page the count sheet's vote cells (stepped by expected votes; solid with the ink edge at 2.5+), the projected washes, the range bar's expected mark, the leader's win chip, and each game's 3-vote call. Counted (actual) votes are never fluoro: they are ink pips on the sheet and ink numerals in the games list. The only other uses are the logo's ball (the site's brand is the model, so its mark wears the model's colour; `ball`) and text selection (a system affordance). Never use it for links, buttons, headings or decoration.

**The Fluoro Edge Rule.** Solid fluoro blocks (tip markers, the round score chip, the Working result, a 2.5+ vote cell, the range bar's expected mark, the Brownlow leader's win chip and a game's 3-vote call) carry a 1px inset `marker-ink` edge (`marker-edge`), so fluoro reads as a stamped block, not a glow. On the dark ground that edge all but vanishes, which is intended: a near-white edge there read as a halo. Every finish-strip fill takes a finer 0.5px hairline edge in light mode only (`marker-edge-bar`). The record's round strip takes no edge (it would thin its 5px bars), while the vote cells' lighter steps and the projected washes take a 1px ink edge in light mode only (`--marker-edge-bar`), so a faint 15% tint still reads as a box against chalk, and the seam keeps its own 1.5px `marker-ink` outline in both modes.

**The Hollow Miss Rule.** A wrong tip loses its fluoro: the marker becomes hollow (1.5px ink outline), its text is struck through and it gains a cross. A tip that came in keeps its fluoro and gains a tick; a draw gains an equals sign. Outcomes are never red or green; club colours own those hues.

**The Club Colour Is Material Rule.** Club colours appear only as fields: the team fields, the club swatches (including the Brownlow player rows' 14px square and the games list's 36x20px code chips), and the 3px club-coloured rule atop each side of the Working panel (which uses the same, possibly clash, colour as the row; a pale colour falls back to an ink rule). Never use a club colour as text on chalk, and never put text on one without `readableTextOn`.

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

The home page is a ruled table of games. From 768px each game is one row on a three-column grid: when and where (184px), the club fields (flexible), and the tip with its Working toggle (384px: the tip 288px, 16px, the toggle 80px), with 16px between columns and roughly 60px per row, so a nine-game round fits a 1440x900 viewport. Column labels sit above the first rule: "When" in ink (matching the bold date) and "where" in graphite; "Tip" over the markers and, beside it, "Margin" (upcoming round), "Result" (completed) or "Margin · result" (in progress) over the detail line. The dashed 50% axis runs behind every row at the centre of the fields column, so all seams share it. On phones each game stacks: when and where on one line with the Working toggle at its right, then the fields at full width (48px tall), then the tip and its detail line, inset 40px so the marker lines up with the bar's left edge (the fields' lane).

The bar reserves a 40px lane on each side (always, so the 50% axis stays centred). Each field is a size container: the club code shows inside from 64px wide and the short name from 136px (184px with `wideNames`, for fields in narrow columns such as the Brownlow games); a field narrower than 64px puts its code in the lane beside the bar instead, in condensed ink at 20px. A name is dropped whole, never truncated, and a short name that repeats the code ("GWS") is not shown twice. Names drop out gracefully on narrow screens and lopsided games; codes never do.

The Brownlow page is a count sheet, then its key, then the chosen round's games. The sheet is a wide ruled table that scrolls sideways (bleeding to the screen edge on phones) with the player column pinned: one 26px column per home-and-away round, 44px rows, and the totals and chances after the rounds from 1024px, or straight after the name below it so a phone shows the leader's chances first. The games sit in two columns from 1024px (40px apart), one below.

Spacing follows a 4px rhythm. Rows have 8-12px vertical padding; page sections are 32px apart; About sections 40px apart. Reading text is capped at 68ch.

### Named Rules
**The Shared Axis Rule.** Every probability in a list is drawn on the same 50% line. Never give a row its own scale or centre a field independently.

## Elevation & Depth

Flat. Nothing lifts off the page: depth comes from the ink band against chalk, the surface step of the open Working panel, and the weight of rules (1px hairlines between rows, 1.5px ink outlines on controls and chips, 3px ink or club rules above blocks). The one box-shadow in the system is not elevation: an inset 1px edge on club fields and swatches, transparent in light mode and white at 18% in dark mode, so dark club colours hold their edge against a dark ground; a pale field takes an ink edge instead in light mode.

### Shadow Vocabulary
- **Field Edge** (`box-shadow: inset 0 0 0 1px var(--field-edge)`): club fields and club swatches only.
- **Pale Field Edge** (`box-shadow: inset 0 0 0 1px var(--field-edge-pale)`): replaces the field edge on a pale field (`isPale` in `lib/color.ts`: relative luminance above 0.8, so the white clash colours; Richmond's yellow, about 0.67, is not pale): ink in light mode, so it holds against chalk; the ordinary faint edge in dark mode, where a pale field needs no help. In the Working panel a pale club's 3px rule is likewise ink in light mode and its own colour in dark.

### Named Rules
**The Flat Field Rule.** No drop shadows, glows or blurs. If something needs separating, rule it.

## Shapes

Square everything (0px radius): fields, markers, chips, selects, panels, focus rings. Icons are drawn on a 16px grid with 2px square-capped, mitred strokes in `currentColor` (tick, cross, equals, lock, chevron, arrow, and the device, sun and moon of the colour mode switch); no icon fonts or glyphs stand in for them. Outlines are drawn inset (1.5px ring) so a hollow marker is the same size as a filled one. The logo's posts mark follows the same geometry: four flat square-cut bars, the goal posts tall and the behind posts short, in front of a flat fluoro footy (`ball`, the marker colour; tilted 12 degrees, pointed at the left with its right tip just softened). Each post carries a 1-unit band-coloured outline under its fill, so a small gap separates post from ball. Rules carry the structure: hairline between rows, dashed for the 50% axis and About's definition list, 3px heavy rule above a block's title.

### Named Rules
**The Square Corner Rule.** Radius is 0 throughout. A rounded corner reads as a SaaS card, which this is not.

## Components

### Team Fields (signature)
Two full-bleed club fields in one 44px row (48px on phones), inside a 40px lane each side: home from the left at its win-probability width, away filling the rest, each in the colour `fieldColours` gives it (the away club wears its clash colour when the primaries clash). At the boundary a 6px fluoro seam, outlined 1.5px in `marker-ink` (near-black in both modes), overhangs the row by 4px top and bottom. A 2px dashed line at 50% sits over the fields in a difference blend so it shows on any club colour. Each side carries the club code (Code style, from a 64px-wide field) and short name (14px, 600, from 136px, or 184px with the opt-in `wideNames`; dropped whole, never truncated) in `readableTextOn` text; a narrower field's code sits in the lane in the Code Lane style. A pale field takes the Pale Field Edge. The whole bar is one labelled image ("Sydney Swans 62%, Geelong Cats 38%").
- **Motion:** on load each home field slides out from the 50% axis to its probability (520ms, ease-out-quart, 28ms stagger per row), once. Under reduced motion the fields render in place.

### Tip Marker
The model's voice in one block: the tipped club's code and win chance in the Code style, 36px tall, 8px either side of its content, text centred. A round's markers share one minimum width so they line up as a column: 108px before any result (the widest content, "GWS 99%", plus padding) and 130px once results bring a tick, cross or equals (`tipColumnWidth`).
- **Pending / Correct:** fluoro fill, marker-ink text; correct adds a 16px tick, a draw adds an equals sign.
- **Wrong:** no fill, 1.5px inset ink outline, struck-through text and a cross.
- **Detail line:** beside the marker in the Meta style: the predicted margin ("by 9 pts") before the game (with a lock icon once locked at first bounce), the score, margin error and bits after it.

### Buttons
There is one button: the row's "Working" disclosure. It is a text button, not a filled block: 36px tall, 600 weight, graphite text turning ink on hover or when open, with a chevron that turns 180 degrees (200ms). Colour transitions are 150ms. Links are underlined text (0.2em offset, 1.5px thick); "How we measure" on the band adds an arrow.

### Chips
- **Status:** the round's status in the condensed voice, 1.5px inset ink outline, 2px by 6px padding, square. Beside a round's title it is 24px tall to match the round score chip, its text still 12px; elsewhere (the ladder's status, Coming soon) it is 20px tall.
- **Backtest:** the same shape filled ink with chalk text, at the status chip's size. Backtest numbers are always labelled with it.
- **Round score:** on a round with results, "6/9 correct" in the condensed voice on fluoro (the model's record), after the status chips; the subline adds the round's MAE and bits per game.

### Byes
Below a round's last game, a 12px uppercase graphite "Bye" label then each club on a bye as its Club Swatch (the ladder's 48x28px club-colour field with the code; `components/club-swatch.tsx`), sorted by club name, with the names for screen readers and in each swatch's tooltip. The season's clubs come from its ladder. Home-and-away rounds and the Opening Round show byes; finals show none, since clubs sitting those out aren't on a bye.

### Inputs / Fields
Native selects, so phones get their own picker. Each is 40px tall, square, a 1.5px ink border on the surface colour, 14px 600 text, a drawn chevron at right, and a 12px graphite label above. Hover steps the fill to the ground (150ms). Choosing a season or round updates the URL.

### Navigation
The ink band header is 56px: the logo (the posts mark, four flat bars like the goal and behind posts in front of a fluoro footy, then "Behind the Posts" in the condensed voice at 32px beside a 40px mark, so the name outranks the 28-32px page titles; two lines at 24px beside a 34px mark on phones), then Tips and About in 14px 600, and at the right the colour mode switch: three 36px square icon radios (device, sun, moon; 32px on phones), band-muted, the chosen one band-ink with a 1.5px inset band-ink ring. The browser tab icon is the same mark, chalk posts and fluoro ball, on an ink tile (`app/icon.svg`). The active item is band-ink with a 3px band-ink underline flush with the band's bottom; inactive items are band-muted, turning band-ink on hover. The season record bar continues the band directly below on the home page: its label, four figures (tips, % correct, MAE, bits per game) as 24px condensed figures with 12px labels, the round strip (one 5px bar per round, filled fluoro to that round's share correct over a band-rule track, 28px tall), and "How we measure".

The About pages add a sub-navigation under the band (The model, Ladder, Brownlow, Fantasy; `components/about-nav.tsx`): the header's pattern made quiet on the ground, 14px 600 graphite labels turning ink on hover, the current page ink with a 3px ink underline flush with a hairline under the row. It scrolls sideways on phones if it runs out of room.

### Working Panel
Opening a row's Working reveals, on the surface colour, each club's stack (Elo rating, venue adjustment, strength, under a 3px club-coloured rule) either side of the equation: the gap, the 400-point logistic with its result highlighted in fluoro, the predicted margin and, after the game, the margin error and bits. The panel opens by animating grid rows from 0fr to 1fr (300ms, ease-out-quart; instant under reduced motion) and is inert while closed.

### Ladder Table
A ruled table, not cards. The Rating column follows the Points | Elo switch beside the Season select (the Ratings page's switch; the choice is shared): points vs average or Elo, with the other unit as its tooltip and screen-reader text. Each row: rank in condensed graphite, the club code on a 48x28px club-colour field (pale colours get the ink edge), the club name (short name on phones), points in the condensed voice, then percentage in 14px tabular figures (a dash until the club has played). On projected seasons the columns continue with Finals, Top 4 and 1st chances (Finals in the condensed voice), projected wins, projected percentage and the Finish strip, and the record (played, won, lost, drawn) comes last, so Finals sits on a phone's first screen. Past seasons show the record straight after percentage. The club column stays pinned when the table scrolls sideways on phones.
Dividers: a heavy 3px ink rule labelled "Finals line" under the last finals spot; dashed ink rules labelled "Top 4" and, from 2026, "7th to 10th play the Wildcard round".

### Finish Strip
One 7px cell per place, filled fluoro (the model's voice) to that place's share of the simulations, scaled to the club's most likely place so the shape reads at a glance, on a hairline track; a 6px gap marks the finals line. The column is headed "Finishing position %" with "1st" and the last place labelled at its ends. Fills grow up from the baseline on arrival (560ms, ease-out-quart, staggered 18ms per row and per place, the same sweep as the round strip; replayed when the season changes; off under reduced motion), and every fill carries the light-mode hairline edge (The Fluoro Edge Rule); a non-zero share is drawn at least 2px tall so no visible fill is a bare sliver. Labelled for screen readers ("Most likely 3rd (35%); 85% chance of 2nd to 4th").

### Ratings Chart
Custom SVG, no chart library. Every club is a thin muted line (`--muted` at 35%); picked clubs are 2.5px in their club
colour with round ends and corners, over a 5px `--line-edge`: a halo in the ground colour in light mode, parting
crossing lines without outlining them (an ink edge made light mode heavy and dark mode neon); in dark mode a faint light
edge (white at 28%) on every line, as the club swatches have, so navy and black clubs hold on charcoal. That dark-mode
edge is provisional; to drop it, set the token's dark value to the ground. In dark mode the lines are also lifted
(`.club-line`: OKLCH lightness +0.08, chroma ×1.25, same hue) at the usual width, because a thin line on charcoal, with
a light edge beside it, reads duller than the same colour as a block; the swatches and bars keep the true colour, and so
does a browser without relative colour syntax. No clash colours on this page: every line wears its club's primary (some
clashes are unavoidable among 18; the list and tooltip name clubs). The Average rule (0 pts / 1500 Elo) is a 1.5px
`--ink` line; its value ("0" / "1500") at the left and "Average" at the right are 12px 600 ink labels, never fluoro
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

The ranked list beside it is the control: each row is an `aria-pressed` toggle ending in the picked line's colour (8px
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
The season's Brownlow count as a ruled table: the top 50 players by projected total as rows (from lg the table keeps the height of 20 rows, 960px, and scrolls within itself with its heading row pinned to the top and the player column to the left; smaller screens scroll it sideways in the page) (rank in condensed graphite, then the club as in the games list (its code in condensed 12px on a 20x36px chip of its primary colour; the club name for screen readers only), then the name in 14px 600, wrapping to two lines when long), the home-and-away rounds as 26px columns. Each played round up to the chosen one is a 22x24px vote cell holding the model's expected votes for that game in four fluoro steps: 15%, 35% and 65% fluoro, then solid fluoro with the ink edge at 2.5+ expected votes; every step prints its figure in condensed 12px (marker-ink on the two strongest steps, ink on the lighter two), and the three lighter steps carry a 1px ink edge in light mode. Once a season is counted, its actual votes sit under each cell as up to three 4px ink pips (never fluoro). Every played cell links to that round's games and gains a 1.5px inset ink ring on hover. A heavy 3px ink rule (`rule-strong`) runs down the chosen round's right edge, header included, labelled "After R12" in 12px uppercase beside it (to its left near the grid's end). Rounds after it are projected: the cell is hatched in hairline diagonals (135 degrees, 1.5px in 5px) and holds a block in a lighter wash of the same step (12, 28, 50 or 65% fluoro, never solid) under an ink hatch at 28%; the first projected cell prints the player's per-game rate once, in place of the hatch. A didn't-play cell is an 8px graphite outlined square, a bye a graphite "B", a played game awaiting its estimate a dotted ink outline. On arrival, and on each round change (the sheet remounts), the vote cells wipe in left to right on a diagonal from the top left (520ms ease-out-quart each, 18ms per column plus 18ms per row as shown, as the ladder's finish strips stagger); the range bars draw out from zero with them: the 10–90% band wipes in left to right while the fluoro expected block, then 120ms later the actual tick, slide from 0 votes to their places (520ms ease-out-quart, 18ms per row); all off under reduced motion. A key above the sheet, between the header and the round row, repeats every mark at its own size in 12px graphite, so the marks are explained before the sheet is read. Once a season is counted, its actual winner(s) carry a small ink medal (`MedalIcon`: two ribbon straps over a solid disc with an inner ground-coloured ring, 16px, `currentColor`, never fluoro) right after the name, and the whole row, pinned name cell included, sits on an opaque 8% ink tint over the ground (`WINNER_ROW`); the key shows the medal on that tint as "Brownlow Medal winner". Counted seasons end each row with a Diff column: actual votes minus the expected total, signed to one decimal with a true minus ("+16.4", "−4.7"), 14px ink, never coloured for good or bad. The summary headings (votes so far, expected, win, top 3, and once counted actual and Diff) sort the sheet as the ratings list does, as links that keep the sort in the URL: largest first, then smallest first, the active heading inked with a small ▼/▲; a row's rank number and the leader's fluoro win chip stay with the projected order wherever a sort puts the row.

The header row's round marks are buttons from 1024px: 27x24px square, condensed 12px, a hairline border on the surface, turning to the ground with an ink border on hover (150ms); the chosen round is filled ink with ground text; a round with no stored projection is a disabled button in faded graphite. Below 1024px the marks are plain labels (the chosen one inked) and the round is a native select ("After round") beside Season.

Each row ends in its numbers: votes so far (14px), the expected total (condensed 18px) with its Range Bar, the win chance in the condensed voice at 16px, top-3 chance (14px) and, once counted, the actual total (condensed 20px). The leader's win chance is the one fluoro chip in the column (48px wide, ink edge); an ineligible player reads "Ineligible" in 12px graphite instead.

### Range Bar
A player's projected total on the sheet's shared scale (0 to the largest high, rounded up to the next 10): a 2px hairline track, the 10-90% range as a 10px-tall 1.5px inset ink outline (at least 3px wide), the expected total as a 6x14px solid fluoro mark with the ink edge, and once counted the actual total as a 2px ink tick the bar's full 20px height. 96px wide, 112px from 640px. One labelled image ("Expected 21.4 votes, 10-90% range 16 to 27").

### Brownlow Games
Below the sheet, the chosen round's games (or the round a sheet cell linked to, with a graphite line saying so). Each game is a ruled block: the time in Meta and, once played, the score in the condensed voice ("BRI 126 – 83 SYD"); then the game's tip as Team Fields with the seam at the stored win probability and `wideNames`; then its five likeliest vote-getters as hairline-ruled rows: a 36x20px club code chip, the name in 14px 600, the 3-vote chance in graphite, the expected votes in the condensed voice at 16px, and once counted the actual votes in condensed ink. The player with the best 3-vote chance (the model's call) has its expected votes on a 44x24px fluoro block with the ink edge. In a counted season any other player who polled follows the five, set off by a dashed strong-rule hairline and a 12px 600 graphite "Also polled" label at its start: the same row and columns, never fluoro. Column heads (12px 600 graphite) sit once atop each grid column. A sheet cell's link targets the game, which takes a 2px ink outline, and carries its player (`player=` in the URL): his row in that game sits on the winner row's 8% ink tint with a 3px ink bar at its left, reaching 8px past the rows either side so its content stays in line (never fluoro). If he is outside the five and did not poll, he is listed after them (and after any "Also polled") under a dashed rule labelled "Outside the top 5".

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
- **Do** keep motion to the seam's arrival, the Working reveal, the finish strips, the ratings lines drawing in and the
  Brownlow vote cells filling, and switch them all off under reduced motion.
- **Do** show the model's expected votes in fluoro steps and counted votes in ink; hatch and wash projected rounds so they stay behind played ones.
- **Do** define new colours as `light-dark()` tokens in `globals.css` and use them through their Tailwind names.

### Don't:
- **Don't** use cards, rounded corners or drop shadows; the only shadow is the 1px inset field edge.
- **Don't** colour outcomes red or green.
- **Don't** use club colours as text colours or as decoration outside fields, swatches and the Working stack rule.
- **Don't** draw a game's win probability as a thin bar or a stat tile; the field width is the probability.
- **Don't** use fluoro for links, buttons, headings or highlights that the model did not produce.
- **Don't** use icon fonts, emoji or text glyphs as icons.
- **Don't** use raw hex in components; use the tokens (club colours from `lib/teams.ts` are the one exception).
