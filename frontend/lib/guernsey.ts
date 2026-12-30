import { TEAMS, type Team } from "@/lib/teams";

// The guernsey tag at the left of every club chip: a small drawing of what fans know the club by, so clubs in the
// same colour are easy to tell apart. Drawn on an 11 x 20 grid (a 36 x 20px chip's tag at one unit a pixel), always
// from the club's own colours in lib/teams.ts.

const W = 11;
const H = 20;
const MID = W / 2;

const rect = (x: number, y: number, w: number, h: number, fill: string) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
const shape = (d: string, fill: string) => `<path d="${d}" fill="${fill}"/>`;
const line = (d: string, stroke: string, width: number) =>
  `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}"/>`;
const ground = (fill: string) => rect(0, 0, W, H, fill);
/** A V across the tag from `y`, `thick` deep, its point `drop` lower; the ends finish square on the tag's edges. */
const chevron = (y: number, thick: number, drop: number, fill: string) =>
  shape(`M0 ${y}L${MID} ${y + drop}L${W} ${y}V${y + thick}L${MID} ${y + drop + thick}L0 ${y + thick}Z`, fill);
const hoops = (fills: string[]) => fills.map((f, i) => rect(0, (i * H) / fills.length, W, H / fills.length + 0.1, f)).join("");

/** First, second and third colours: `colour`, `clash` and `third` (the clash colour again when there is no third). */
type Draw = (a: string, b: string, c: string, em: (drawing: string) => string) => string;

// A tip bar's cap is wider for its height (32 x 44px) than a chip's tag: stripes, hoops and sashes stretch to fill it,
// but an emblem (`em` in a drawing) is narrowed about the middle so that it keeps its shape.
const CAP_NARROW = (44 * W) / H / 32;
const asDrawn = (drawing: string) => drawing;
const narrowed = (drawing: string) =>
  `<g transform="translate(${(MID * (1 - CAP_NARROW)).toFixed(3)} 0) scale(${CAP_NARROW.toFixed(3)} 1)">${drawing}</g>`;

const stripes: Draw = (a, b) => ground(a) + rect(W / 5, 0, W / 5, H, b) + rect((W * 3) / 5, 0, W / 5, H, b);
/** A sash from bottom left to top right, over black. */
const sash: Draw = (a, b) => ground(b) + shape(`M${W} 0H7L0 17V20H4L${W} 3Z`, a);

// The emblems on three clubs' jerseys, traced from pictures of them and simplified (developer's choice, 2026-12-30).
const GIANTS_G = "M3.4 0H9.4L7.25 3H3.5L2.4 4.35H4.15L4.85 3.87H6.6L3.85 7.74C1.6 7.4 0 5.8 0 3.9C0 1.7 1.5 0 3.4 0Z";
const LION =
  "M1.69 0L1.88 0.16L2.35 0.04L3.26 0.20L4.20 0.82L4.12 1.06L4.59 1.41L4.83 2L5.46 2.20L7.57 1.84L9.34 2.16L9.77 1.84L9.93 1.45L9.81 1.02L9.30 0.75L7.34 1.41L6.48 1.41L5.61 0.82L5.81 0.12L7.02 1.26L8.91 0.59L9.42 0.59L9.93 0.86L10.13 1.81L9.34 3.06L9.42 3.61L9.93 4.08L9.77 4.28L10.16 4.47L10.24 4.91L10.09 5.10L10.32 5.30L10.40 5.81L10.28 6.71L9.73 6.55L9.26 6.67L9.89 6.08L9.89 5.53L8.91 4.98L8.16 4.20L7.89 4.71L8.05 5.81L7.89 5.73L7.06 6.71L6.55 6.71L6.24 6.48L5.93 6.67L6.32 6.16L6.95 6.08L7.22 5.85L6.91 4.28L5.61 4.91L4.59 5.02L4.16 5.49L3.96 6.36L3.53 6.79L3.38 7.42L2.71 7.50L2.55 7.30L2.39 7.46L2.16 7.30L2 7.46L2.16 7.10L2.94 6.75L3.26 5.22L3.53 4.91L3.38 4.71L2.79 4.87L2.98 5.18L2.63 5.49L0.04 5.93L0 5.61L0.27 5.26L0.98 5.18L1.73 4.55L1.41 3.53L0.82 3.10L1.22 2.71L1.22 2.43L1.06 2.28L0.39 2.39L0.20 1.96L0.20 1.73L1.33 0.71L1.22 0.31Z";
const EAGLE =
  "M2.42 0L5.67 0.32L8.30 1.26L8.72 1.89L10.19 2.73L10.40 3.57L10.08 4.31L9.56 4.52L9.24 3.99L8.09 3.57L5.57 3.47L8.40 2.10L8.09 1.68L7.14 1.26L7.04 1.58L4.73 1.37L5.46 1.89L5.99 1.89L6.51 2.42L5.36 2.21L4.62 2.52L4.62 2.73L5.04 2.73L4.94 3.05L3.47 3.78L1.16 5.78L0.84 5.78L0.84 4.31L1.47 3.47L2.10 3.15L0.42 3.57L0 3.36L1.05 2.21L2.63 1.79L0.74 1.68L1.05 1.16L1.79 0.74L3.15 0.53L2.31 0.21ZM4.62 4.10L5.15 4.31L3.26 5.88L2.73 6.93L2.42 6.83L1.79 5.57L3.15 4.52ZM5.57 4.52L5.88 4.52L5.78 4.94L4.52 6.62L3.89 5.78Z";
const emblem = (d: string, fill: string, x: number, y: number) =>
  `<path transform="translate(${x} ${y})" fill-rule="evenodd" fill="${fill}" d="${d}"/>`;

const DRAWINGS: Record<string, Draw> = {
  ADE: (a, b, c) => hoops([a, b, c, a, b, c]),
  BRI: (a, b, c, em) => ground(a) + rect(0, 0, W, 4.5, b) + em(emblem(LION, c, 0.3, 6.25)),
  // The CFC monogram, without its inner C (it blurs at this size).
  CAR: (a, b, _c, em) =>
    ground(a) + em(`<g transform="translate(0 1.5) scale(1 0.85)">` +
    line("M10.2 6.8C5.4 5.4 2.4 7.8 1.8 10C2.8 13.2 6.4 15.2 10.2 13.2", b, 1.8) + rect(5, 3, 1.6, 14, b) +
    rect(4, 16, 3.6, 1.2, b) + rect(6, 3, 3.6, 1.3, b) + rect(8.4, 3, 1.2, 4, b) + rect(6, 9.4, 3, 1.3, b) + "</g>"),
  COL: stripes,
  ESS: sash,
  FRE: (a, b) => ground(a) + [1, 5, 9].map((y) => chevron(y, 2, 4.5, b)).join(""),
  GEE: (a, b) => ground(a) + [3, 9, 15].map((y) => rect(0, y, W, 3, b)).join(""),
  // The sun: an oval with a hole, the bar across it (its gaps staggered into an S), and stripes below.
  GCS: (a, b, _c, em) =>
    ground(a) + em(`<ellipse cx="6" cy="10.4" rx="5.2" ry="4.6" fill="${b}"/><circle cx="6" cy="10.4" r="2.6" fill="${a}"/>` +
    rect(0.8, 10, 10.4, 1, b) + rect(6, 9, 5.2, 1, a) + rect(0.8, 11, 5.2, 1, a) + rect(6, 11.4, 5.2, 0.6, a) + rect(0.8, 12.6, 10.4, 0.6, a) +
    rect(0.8, 13.8, 10.4, 0.5, a)),
  GWS: (a, b, c, em) => ground(b) + rect(0, 0, W, 4.5, a) + em(emblem(GIANTS_G, c, 0.8, 6.15)),
  HAW: stripes,
  MEL: (a, b) => ground(a) + shape(`M0 0H${W}V5L${MID} 10L0 5Z`, b),
  NTH: stripes,
  PTA: (a, b, c) => ground(b) + chevron(1.5, 3.5, 5, a) + chevron(6.5, 3.5, 5, c),
  RIC: sash,
  STK: (a, b, c) => ground(a) + rect(W / 3, 0, W / 3, H, b) + rect((W * 2) / 3, 0, W / 3 + 0.1, H, c),
  // The Opera House sails: three points to the left, one to the right.
  SYD: (a, b) =>
    ground(a) + shape("M0 20V9.6Q1.7 9.8 2.3 11.8Q2.7 9.2 1.7 6.9Q3.8 7.2 4.5 9.6Q4.9 6 3.3 3.2Q7.2 4.4 8.2 10.2Q8.9 7.4 11 6.8V20Z", b),
  // Gold shoulders, meeting at the top edge, over the eagle.
  WCE: (a, b, _c, em) => ground(a) + shape(`M0 0H${W}V7.5L${MID} 0L0 7.5Z`, b) + em(emblem(EAGLE, b, 0.3, 6.6)),
  WBD: (a, b, c) => ground(a) + rect(0, 5, W, 4, b) + rect(0, 11, W, 4, c),
};

/** Whether a club has a guernsey tag (a new club doesn't until it is drawn above: its chip is a plain field). */
export const hasGuernsey = (club: Team): boolean => club.code in DRAWINGS;

/** Clubs whose emblem fills the tag and looks too big on a tip bar's cap: drawn smaller there, on the club colour. */
export const SMALLER_ON_CAP: ReadonlySet<string> = new Set(["CAR"]);

/** The tag as an SVG document; it stretches to the size it is given. `cap`: for a tip bar's wider cap. */
export function guernseySvg(club: Team, cap = false): string {
  const drawing = DRAWINGS[club.code](club.colour, club.clash, club.third ?? club.clash, cap ? narrowed : asDrawn);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${drawing}</svg>`;
}

const rule = (selector: string, svg: string) =>
  `${selector}{background-image:url("data:image/svg+xml,${encodeURIComponent(svg)}")}`;

/**
 * One rule per club, put in the page once by the root layout: a list of 800 chips then adds no drawings of its own. A
 * club with an emblem has a second one for tip bars (`data-cap`).
 */
export const GUERNSEY_CSS = Object.values(TEAMS)
  .filter(hasGuernsey)
  .flatMap((t) => {
    const [tag, cap] = [guernseySvg(t), guernseySvg(t, true)];
    const own = rule(`[data-guernsey="${t.code}"]`, tag);
    return cap === tag ? [own] : [own, rule(`[data-guernsey="${t.code}"][data-cap]`, cap)];
  })
  .join("\n");
