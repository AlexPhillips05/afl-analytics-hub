// Geometry for the ratings chart (components/ratings-chart.tsx). Pure: no React, no DOM. Values stay in Elo
// throughout; only tick positions and labels depend on the units shown.

import { AVERAGE_ELO, type RatingScale, toDisplay } from "@/lib/ratings";

/** A "nice" tick step (1, 2 or 5 times a power of ten) giving about `target` ticks over `span`. */
export function niceStep(span: number, target = 5): number {
  if (span <= 0) return 1;
  const raw = span / target;
  const power = 10 ** Math.floor(Math.log10(raw));
  const f = raw / power;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * power;
}

export type YAxis = { min: number; max: number; ticks: { elo: number; label: string }[] };

/** The value axis, in Elo, with ticks at round numbers of the units shown. Always reaches the average (0 / 1500). */
export function yAxis(minElo: number, maxElo: number, scale: RatingScale, ppe: number | null, target = 5): YAxis {
  const points = scale === "points" && ppe !== null;
  const lo = Math.min(toDisplay(minElo, scale, ppe), toDisplay(AVERAGE_ELO, scale, ppe));
  const hi = Math.max(toDisplay(maxElo, scale, ppe), toDisplay(AVERAGE_ELO, scale, ppe));
  const step = niceStep(hi - lo, target);
  const first = Math.floor(lo / step);
  const last = Math.ceil(hi / step);
  const toElo = (value: number) => (points ? AVERAGE_ELO + value / ppe : value);
  const ticks = [];
  for (let i = first; i <= last; i++) {
    const value = Number((i * step).toFixed(6)); // integer multiples: no floating-point drift in the labels
    const label = !points ? `${value}` : value === 0 ? "0" : `${value < 0 ? "−" : "+"}${Math.abs(value)}`;
    ticks.push({ elo: toElo(value), label });
  }
  return { min: toElo(first * step), max: toElo(last * step), ticks };
}

/** Maps [d0, d1] onto [r0, r1]. */
export function linear(d0: number, d1: number, r0: number, r1: number): (value: number) => number {
  const span = d1 - d0 || 1;
  return (value) => r0 + ((value - d0) / span) * (r1 - r0);
}

/** x of slot i of n, spread from left to right; a single slot sits in the middle. */
export function slotX(i: number, n: number, left: number, right: number): number {
  return n <= 1 ? (left + right) / 2 : left + (i / (n - 1)) * (right - left);
}

/** SVG path data through the points, in order. */
export function linePath(points: { x: number; y: number }[]): string {
  return points.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
}

/** A club's point placed on the plot: slot is the slot's index. */
export type Placed = { team: string; slot: number; x: number; y: number };

/** The placed point nearest (px, py), or null when none is within `radius` px. */
export function nearest(points: Placed[], px: number, py: number, radius = 24): Placed | null {
  let best: Placed | null = null;
  let bestDistance = Infinity;
  for (const p of points) {
    const distance = (p.x - px) ** 2 + (p.y - py) ** 2;
    if (distance <= radius * radius && (best === null || distance < bestDistance)) {
      best = p;
      bestDistance = distance;
    }
  }
  return best;
}

/** Label every nth slot so labels sit at least `minGap` px apart. */
export function labelStep(slots: number, plotWidth: number, minGap = 20): number {
  if (slots <= 1) return 1;
  return Math.max(1, Math.ceil(minGap / (plotWidth / (slots - 1))));
}

/** Whether slot i of n gets a label: the last always; otherwise every `step`th, unless too close to the last. */
export function showSlotLabel(i: number, n: number, step: number): boolean {
  if (i === n - 1) return true;
  return i % step === 0 && n - 1 - i >= step;
}
