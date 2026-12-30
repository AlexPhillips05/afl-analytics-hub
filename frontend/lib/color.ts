// WCAG 2 contrast helpers for colours given as "#rrggbb".

const DARK_TEXT = "#111827";
const LIGHT_TEXT = "#ffffff";

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  const n = parseInt(hex.replace("#", ""), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** White from this contrast up, even where near-black scores a little higher: Port Adelaide's teal is 4.0 against 4.4. */
export const LIGHT_TEXT_MIN = 4;

/** White where it reads well enough on `background`; otherwise white or near-black, whichever reads better. */
export function readableTextOn(background: string): string {
  const light = contrastRatio(background, LIGHT_TEXT);
  return light >= LIGHT_TEXT_MIN || light >= contrastRatio(background, DARK_TEXT) ? LIGHT_TEXT : DARK_TEXT;
}

/** CIE L*a*b* (D65) for "#rrggbb". */
function lab(hex: string): [number, number, number] {
  const n = parseInt(hex.replace("#", ""), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(channel);
  const x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
  const y = r * 0.2126 + g * 0.7152 + b * 0.0722;
  const z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

/** How different two colours look (CIE76 Delta E): under ~30, club colours side by side read as the same colour. */
export function deltaE(a: string, b: string): number {
  const [p, q] = [lab(a), lab(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/**
 * A pale club colour (a white clash colour) needs an ink edge to hold against the chalk ground in light mode. Yellows
 * and golds (Richmond, Gold Coast's clash, relative luminance ~0.67) hold on their own, so the cut-off sits above them.
 */
export function isPale(colour: string): boolean {
  return relativeLuminance(colour) > 0.8;
}
