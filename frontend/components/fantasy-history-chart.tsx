import { ClubChip } from "@/components/fantasy-working";
import type { FantasyGameRow, FantasyHistoryRow, FantasyRoundRow } from "@/lib/api";
import { historyGeometry, roundLabel } from "@/lib/fantasy";
import { team as clubFor } from "@/lib/teams";

const W = 1000; // SVG units across; the SVG stretches to its box, so strokes keep their width (non-scaling-stroke)
const H = 100;

const BAND = "color-mix(in srgb, var(--marker) 45%, transparent)";
const roundMark = (r: number) => (r === 0 ? "OR" : String(r));

function chartText(history: FantasyHistoryRow[], games: FantasyGameRow[]): string {
  const known = history.filter((h) => h.expected_season_avg !== null);
  const first = known[0];
  const last = known[known.length - 1];
  const when = (after: number) => (after === -1 ? "before the season" : `after ${roundLabel(after)}`);
  const parts = ["Projected season average by round"];
  if (first && last) {
    parts.push(first === last
      ? `: ${first.expected_season_avg!.toFixed(1)} ${when(first.after_round)}`
      : `: ${first.expected_season_avg!.toFixed(1)} ${when(first.after_round)} to `
        + `${last.expected_season_avg!.toFixed(1)} ${when(last.after_round)}`);
  }
  const scored = games.filter((g) => g.fantasy_points !== null).map((g) => g.fantasy_points as number);
  parts.push(scored.length === 0 ? "; no games played yet"
    : `; ${scored.length} ${scored.length === 1 ? "game" : "games"} played, averaging `
      + `${(scored.reduce((a, b) => a + b, 0) / scored.length).toFixed(1)}`);
  return parts.join("");
}

/**
 * The season so far and how the projection moved: the projected season average after each round as a fluoro step
 * line (ink-edged, so it holds on the chalk ground) over its 10–90% band, and his actual scores as an ink line with a
 * dot at each game. The lines
 * are an SVG stretched to the box; dots and labels are HTML placed by percentage, so they keep their size and shape.
 * In a backtest an ink rule marks the round the board is looking from.
 */
export function FantasyHistoryChart({ history, games, rounds, afterRound }: {
  history: FantasyHistoryRow[]; games: FantasyGameRow[]; rounds: Pick<FantasyRoundRow, "round">[];
  afterRound: number | null;
}) {
  const g = historyGeometry(history, games, rounds);
  const x0 = g.lo - 0.5;
  const span = g.hi + 0.5 - x0;
  const xPct = (x: number) => ((x - x0) / span) * 100;
  const yPct = (v: number) => ((g.yMax - v) / (g.yMax - g.yMin)) * 100;
  const sx = (x: number) => (xPct(x) / 100) * W;
  const sy = (v: number) => (yPct(v) / 100) * H;
  const line = g.steps.map((s, i) => `${i === 0 ? "M" : "L"}${sx(s.x0)} ${sy(s.avg)} H${sx(s.x1)}`).join(" ");
  // His scores joined in round order (a missed game or a bye is a longer segment, not a break: the dots show which
  // rounds he played).
  const scores = [...g.dots].sort((a, b) => a.round - b.round)
    .map((d, i) => `${i === 0 ? "M" : "L"}${sx(d.round)} ${sy(d.points)}`).join(" ");
  const every = span > 16 ? 4 : span > 8 ? 2 : 1;
  const xTicks: number[] = [];
  for (let r = g.lo; r <= g.hi; r++) if (r === g.lo || r % every === 0) xTicks.push(r);

  return (
    <figure className="flex flex-col gap-1">
      <div className="relative mr-1 mb-5 ml-8 h-44">
        <div role="img" aria-label={chartText(history, games)} className="absolute inset-0">
          <svg aria-hidden="true" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none"
               className="absolute inset-0 size-full overflow-visible">
            {g.ticks.map((t) => (
              <line key={t} x1={0} x2={W} y1={sy(t)} y2={sy(t)} stroke="var(--rule)" strokeWidth={1}
                    vectorEffect="non-scaling-stroke" />
            ))}
            {g.steps.map((s) => (
              <rect key={`band-${s.after}`} data-history-step={s.after} x={sx(s.x0)} width={sx(s.x1) - sx(s.x0)}
                    y={sy(s.p90)} height={sy(s.p10) - sy(s.p90)} fill={BAND} />
            ))}
            {afterRound !== null && afterRound >= g.lo - 1 ? (
              <line x1={sx(afterRound + 0.5)} x2={sx(afterRound + 0.5)} y1={0} y2={H} stroke="var(--ink)"
                    strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
            ) : null}
            <path d={line} fill="none" stroke="var(--marker-edge)" strokeWidth={5} strokeLinecap="square"
                  vectorEffect="non-scaling-stroke" />
            <path d={line} fill="none" stroke="var(--marker)" strokeWidth={3} strokeLinecap="square"
                  vectorEffect="non-scaling-stroke" />
            {g.dots.length > 1 ? (
              <path data-score-line="" d={scores} fill="none" stroke="var(--ink)" strokeWidth={1.5}
                    strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            ) : null}
          </svg>
          {g.dots.map((d) => (
            <span key={d.round} data-dot="" aria-hidden="true"
                  className="absolute box-content size-2 -translate-1/2 rounded-full border-[1.5px] border-surface
                    bg-ink"
                  style={{ left: `${xPct(d.round)}%`, top: `${yPct(d.points)}%` }} />
          ))}
        </div>
        {afterRound !== null && afterRound >= g.lo - 1 ? (
          <span aria-hidden="true" className="absolute -top-0.5 bg-surface pr-1 pl-1.5 text-xs leading-4 font-semibold
            text-ink" style={{ left: `${xPct(afterRound + 0.5)}%` }}>
            After {afterRound === -1 ? "pre-season" : `R${afterRound}`}
          </span>
        ) : null}
        {g.ticks.map((t) => (
          <span key={t} aria-hidden="true" className="absolute -left-8 w-6 -translate-y-1/2 text-right text-xs
            leading-4 text-muted tabular-nums" style={{ top: `${yPct(t)}%` }}>
            {t}
          </span>
        ))}
        {xTicks.map((r) => (
          <span key={r} aria-hidden="true" className="absolute top-full mt-1 -translate-x-1/2 text-xs leading-4
            text-muted tabular-nums" style={{ left: `${xPct(r)}%` }}>
            {roundMark(r)}
          </span>
        ))}
      </div>
      <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs leading-4 text-muted">
        {g.steps.length > 0 ? (
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="marker-edge h-1.5 w-4 bg-marker" />
            Projected season average, 10–90% Outcome Range
          </span>
        ) : null}
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="relative flex h-2 w-4 items-center justify-center">
            <span className="absolute inset-x-0 h-[1.5px] bg-ink" />
            <span className="relative size-2 rounded-full bg-ink" />
          </span>
          His score
        </span>
      </figcaption>
    </figure>
  );
}

/**
 * His games so far as small ruled cells that wrap to the block's width (no sideways scroll): round, opponent chip,
 * score in the condensed voice and time on ground, never fluoro (these are what happened).
 */
export function FantasyGamesTable({ games }: { games: FantasyGameRow[] }) {
  if (games.length === 0) return <p className="text-sm leading-6 text-muted">No games played yet this season.</p>;
  return (
    <div className="flex flex-col gap-2">
      <ol aria-label="Games this season"
          className="grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-1">
        {games.map((g) => {
          const club = g.opponent ? clubFor(g.opponent) : null;
          const text = `${roundLabel(g.round)}${club ? ` v ${club.name}` : ""}: `
            + `${g.fantasy_points === null ? "no score" : `${g.fantasy_points} points`}`
            + `${g.time_on_ground === null ? "" : `, ${g.time_on_ground}% time on ground`}`;
          return (
            <li key={`${g.round}-${g.date}`} data-game=""
                className="flex flex-col items-center gap-1.5 py-1.5 leading-none tabular-nums
                  shadow-[inset_0_0_0_1px_var(--rule)]">
              <span className="sr-only">{text}</span>
              <span aria-hidden="true" className="text-xs text-muted">{roundMark(g.round)}</span>
              <span aria-hidden="true">{g.opponent ? <ClubChip team={g.opponent} /> : "—"}</span>
              <span aria-hidden="true" className="cond text-base">{g.fantasy_points ?? "—"}</span>
              <span aria-hidden="true" className="text-xs text-muted">
                {g.time_on_ground === null ? "—" : `${g.time_on_ground}%`}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="text-xs leading-4 text-muted">Each game: round, opponent, his score and time on ground.</p>
    </div>
  );
}
