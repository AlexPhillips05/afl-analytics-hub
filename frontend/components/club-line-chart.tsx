"use client";

import {
  type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject, useEffect, useMemo, useRef, useState,
} from "react";

import { labelStep, linear, linePath, nearest, type Placed, showSlotLabel, slotX } from "@/lib/rating-chart";
import { team as clubFor } from "@/lib/teams";

/** The club being pointed at, and the slot of its point; slot null lights up the whole line only (a list row hover). */
export type Hover = { team: string; slot: number | null } | null;

// top 8: the top tick label centres on the list's column headings beside the chart.
// The baseline's labels: ink, in the axis labels' size but semibold, so the line reads as the scale's zero without
// fluoro (the chart's one fluoro mark is the hovered point).
const BASELINE_LABEL = "pointer-events-none absolute text-xs leading-4 font-semibold text-ink";

// left: tick labels plus the rotated y-axis title; right: the "Avg" label; bottom: round labels plus the "Round" title.
export const PAD = { left: 60, right: 36, top: 8, bottom: 44 };
const AXIS_TITLE = { fontSize: 12, fontWeight: 600, fill: "var(--muted)" } as const;

/** The element's size, kept up to date (0 until measured, so the server renders an empty frame). */
function useSize(ref: RefObject<HTMLDivElement | null>): { width: number; height: number } {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize((current) => (current.width === width && current.height === height ? current : { width, height }));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

export type LineSeries = { team: string; points: { slot: number; value: number }[] };

/**
 * One line per club through a season's round slots (Ratings, Season chances). Unpicked clubs are thin muted lines; picked
 * clubs are drawn in their colours, with round ends and corners, over an edge that parts crossing lines (--line-edge). An
 * optional baseline in ink anchors the scale. Hover (or a tap) shows the nearest club's point; a click on a line picks
 * or unpicks its club (on a phone, a second tap on the same line). Lines keep a fixed order: the hovered line is
 * lifted by drawing a copy on top, because moving a line in the DOM would restart its draw-in animation.
 */
export function ClubLineChart({ label, slots, series, axis, yTitle, baseline, selected, colours, hover, onHover, onToggle, tooltip }: {
  label: string;
  slots: { key: string; label: string }[];
  series: LineSeries[];                 // points by slot index, in slot order
  axis: { min: number; max: number; ticks: { value: number; label: string }[] };
  yTitle: string;
  baseline?: { value: number; left: string; right: string };
  selected: string[];
  colours: Record<string, string>;
  hover: Hover;
  onHover: (hover: Hover) => void;
  onToggle: (team: string) => void;
  tooltip: (team: string, slot: number) => ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { width, height } = useSize(ref);

  const geometry = useMemo(() => {
    const plot = { left: PAD.left, right: Math.max(PAD.left + 1, width - PAD.right), top: PAD.top,
                   bottom: height - PAD.bottom };
    const y = linear(axis.min, axis.max, plot.bottom, plot.top);
    const x = (i: number) => slotX(i, slots.length, plot.left, plot.right);
    const lines = new Map<string, Placed[]>(
      series.map((t) => [
        t.team, t.points.map((p) => ({ team: t.team, slot: p.slot, x: x(p.slot), y: y(p.value) })),
      ]),
    );
    return { plot, x, y, lines, placed: [...lines.values()].flat() };
  }, [slots, series, axis, width, height]);

  const { plot, x, y, lines, placed } = geometry;
  const step = labelStep(slots.length, plot.right - plot.left);

  // On a phone a tap first shows a line's details; a second tap on the same line (its details already showing) picks it.
  const tapArmed = useRef<string | null>(null);

  function hitAt(event: ReactPointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    return nearest(placed, event.clientX - box.left, event.clientY - box.top);
  }

  function pick(event: ReactPointerEvent<SVGSVGElement>) {
    const hit = hitAt(event);
    if ((hit?.team ?? null) === (hover?.team ?? null) && (hit?.slot ?? null) === (hover?.slot ?? null)) return;
    onHover(hit ? { team: hit.team, slot: hit.slot } : null);
  }

  function press(event: ReactPointerEvent<SVGSVGElement>) {
    const hit = hitAt(event);
    tapArmed.current = hit && hover?.team === hit.team ? hit.team : null;
    pick(event);
  }

  function release(event: ReactPointerEvent<SVGSVGElement>) {
    const hit = hitAt(event);
    if (!hit) return;
    const touch = event.pointerType === "touch" || event.pointerType === "pen";
    if (!touch || tapArmed.current === hit.team) onToggle(hit.team);
    tapArmed.current = null;
  }

  const hovered = hover ? series.find((t) => t.team === hover.team) : undefined;
  const hoverSlot = hover?.slot ?? null;
  const hoverPoint = hoverSlot === null ? undefined : hovered?.points.find((p) => p.slot === hoverSlot);
  const line = (name: string) => linePath(lines.get(name) ?? []);
  const muted = series.filter((t) => !selected.includes(t.team));

  return (
    // Phones: taller (380px) and out to the screen edges (-mx-4); the axis labels sit inside PAD, clear of the edge.
    <div ref={ref} className="relative -mx-4 h-[380px] sm:mx-0 sm:h-[420px]">
      {width > 0 && height > 0 ? (
        <svg
          role="img"
          aria-label={label}
          width={width}
          height={height}
          className="block touch-pan-y select-none"
          style={{ cursor: hover ? "pointer" : undefined }}
          onPointerMove={pick}
          onPointerDown={press}
          onPointerUp={release}
          onPointerLeave={(e) => e.pointerType === "mouse" && onHover(null)}
        >
          {axis.ticks.map((t) => (
            t.value === baseline?.value ? null : (
              <g key={t.value}>
                <line x1={plot.left} x2={plot.right} y1={y(t.value)} y2={y(t.value)} stroke="var(--rule)" />
                <text x={plot.left - 8} y={y(t.value)} dy="0.35em" textAnchor="end" fontSize={12} fill="var(--muted)">
                  {t.label}
                </text>
              </g>
            )
          ))}
          {slots.map((s, i) =>
            showSlotLabel(i, slots.length, step) ? (
              <text key={s.key} x={x(i)} y={plot.bottom + 20} textAnchor="middle" fontSize={12} fill="var(--muted)"
                    style={{ fontVariationSettings: '"wdth" 75' }}>
                {s.label}
              </text>
            ) : null,
          )}
          <text data-axis-title="" x={(plot.left + plot.right) / 2} y={height - 4} textAnchor="middle" {...AXIS_TITLE}>
            Round
          </text>
          <text data-axis-title="" transform={`translate(16 ${(plot.top + plot.bottom) / 2}) rotate(-90)`}
                textAnchor="middle" {...AXIS_TITLE}>
            {yTitle}
          </text>
          {muted.map((t) => (
            <path key={t.team} d={line(t.team)} data-club={t.team} data-selected="false" fill="none" className="fade-in"
                  stroke="var(--muted)" strokeOpacity={0.35} strokeWidth={1.25} strokeLinejoin="round" />
          ))}
          {baseline ? (
            <line x1={plot.left} x2={plot.right} y1={y(baseline.value)} y2={y(baseline.value)} stroke="var(--ink)"
                  strokeWidth={1.5} />
          ) : null}
          {/* While a club is pointed at, the other picked lines step back (opacity on the group: it fades without
              restarting any line's draw-in). */}
          <g data-picked-lines="" data-dimmed={hover ? "true" : undefined}
             style={{ opacity: hover ? 0.3 : 1, transition: "opacity 150ms" }}>
          {selected.map((name, i) => {
            const colour = colours[name] ?? clubFor(name).colour;
            return (
              // A picked line draws itself in (pathLength 1 for the dash), staggered by the order it was picked. Under
              // it, --line-edge parts crossing lines: the ground in light mode, a faint light edge in dark mode.
              <g key={name} className="line-in" style={{ "--i": i } as CSSProperties}>
                <path d={line(name)} pathLength={1} fill="none" stroke="var(--line-edge)" strokeWidth={5}
                      strokeLinecap="round" strokeLinejoin="round" />
                <path d={line(name)} pathLength={1} data-club={name} data-selected="true" fill="none" stroke={colour}
                      className="club-line" style={{ "--club": colour } as CSSProperties}
                      strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
              </g>
            );
          })}
          </g>
          {hover ? (
            // The hovered line, lifted: a copy on top that never animates (the line itself stays where it is).
            <g pointerEvents="none">
              <path d={line(hover.team)} fill="none" stroke="var(--line-edge)"
                    strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" />
              <path d={line(hover.team)} data-hover={hover.team} fill="none"
                    stroke={colours[hover.team] ?? clubFor(hover.team).colour} className="club-line"
                    style={{ "--club": colours[hover.team] ?? clubFor(hover.team).colour } as CSSProperties}
                    strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
            </g>
          ) : null}
          {hoverSlot !== null && hoverPoint ? (
            // The model's reading at this point: fluoro, edged in marker ink in both modes so it holds on any line
            // (Richmond's yellow included).
            <circle cx={x(hoverSlot)} cy={y(hoverPoint.value)} r={5.5} fill="var(--marker)"
                    stroke="var(--marker-ink)" strokeWidth={1.5} />
          ) : null}
        </svg>
      ) : null}
      {baseline && width > 0 && height > 0 ? (
        // The baseline's labels in ink (the scale's zero point, always on show).
        <>
          <span data-average="" aria-hidden="true" className={BASELINE_LABEL}
                style={{ left: plot.left - 6, top: y(baseline.value), transform: "translate(-100%, -50%)" }}>
            {baseline.left}
          </span>
          <span data-average="" aria-hidden="true" className={BASELINE_LABEL}
                style={{ left: plot.right + 6, top: y(baseline.value), transform: "translateY(-50%)" }}>
            {baseline.right}
          </span>
        </>
      ) : null}
      {hoverSlot !== null && hovered && hoverPoint ? (
        <div
          className="pointer-events-none absolute z-10 w-max max-w-[16rem] bg-surface px-3 py-2 text-sm ring-1 ring-ink"
          style={{
            left: Math.min(Math.max(x(hoverSlot), 128), width - 128),
            top: y(hoverPoint.value),
            transform: `translate(-50%, ${y(hoverPoint.value) < 110 ? "14px" : "calc(-100% - 14px)"})`,
          }}
        >
          {tooltip(hovered.team, hoverSlot)}
        </div>
      ) : null}
    </div>
  );
}
