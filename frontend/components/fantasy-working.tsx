import { GameTime } from "@/components/game-time";
import type { FantasyEstimate } from "@/lib/api";
import { isPale, readableTextOn } from "@/lib/color";
import { statusLabel, venueMark, workingRows } from "@/lib/fantasy";
import { team as clubFor } from "@/lib/teams";

/** A club's code on a 36x20 chip of its colour (pale colours get the field edge); the name for screen readers. */
export function ClubChip({ team, named = false }: { team: string; named?: boolean }) {
  const club = clubFor(team);
  return (
    <span className="inline-flex items-center gap-2">
      <span
        aria-hidden="true"
        className="cond inline-flex h-5 w-9 shrink-0 items-center justify-center text-xs leading-none"
        style={{
          background: club.colour,
          color: readableTextOn(club.colour),
          boxShadow: `inset 0 0 0 1px ${isPale(club.colour) ? "var(--field-edge-pale)" : "var(--field-edge)"}`,
        }}
      >
        {club.code}
      </span>
      <span className={named ? "" : "sr-only"}>{club.name}</span>
    </span>
  );
}

/** A number to `digits` places with a true minus (never "−0.00"). */
const fixed = (n: number, digits: number) => {
  const text = n.toFixed(digits);
  if (Number(text) === 0) return (0).toFixed(digits);
  return text.startsWith("-") ? `−${text.slice(1)}` : text;
};
const hundredths = (n: number) => Math.round(n * 100) / 100;
const weightText = (w: number) => (w < 0 ? `−${-w}` : String(w));

/** "Selected" and so on once the final team is out; before then, what the projection assumes. */
function statusText(status: string): string {
  return status === "expected" ? "Final team not out yet: projected as if he plays" : statusLabel(status);
}

/**
 * The next game as the working: opponent, time with its zone, status and expected time on ground, then each counted
 * stat as `count × points = subtotal` (AFL Fantasy weights). Counts print to two decimals and each subtotal is the
 * printed count times its weight, so every line reproduces; the total is the stored expected score (the printed
 * subtotals sum to it within display rounding), on a fluoro block (the model's number) with its 10–90% range.
 */
export function FantasyWorking({ estimate, backtest }: { estimate: FantasyEstimate | null; backtest: boolean }) {
  if (estimate === null) {
    return (
      <p className="text-sm leading-6 text-muted">
        {backtest ? "No more games after this round" : "No next-game projection yet"}
      </p>
    );
  }
  const { rows } = workingRows(estimate.stats);
  const shown = rows.map((r) => {
    const count = hundredths(r.count);
    return { ...r, count, subtotal: hundredths(count * r.weight) };
  });
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1 text-sm leading-6">
        <p className="flex flex-wrap items-center gap-x-2">
          {estimate.opponent ? (
            <>
              {/* "vs" at home, "@" away (plain "vs" when unknown). */}
              <span className="text-muted">{venueMark(estimate.home) || "vs"}</span>
              <ClubChip team={estimate.opponent} named />
            </>
          ) : <span className="text-muted">Opponent TBC</span>}
        </p>
        <p className="font-semibold">
          {estimate.start_time ? <GameTime iso={estimate.start_time} confirmed /> : "Date and time TBC"}
        </p>
        <p>{statusText(estimate.status)}</p>
        <p className="text-muted">
          Expected time on ground{" "}
          <span className="font-semibold text-ink">
            {estimate.expected_tog === null ? "—" : `${Math.round(estimate.expected_tog)}%`}
          </span>
        </p>
      </div>
      <dl className="grid grid-cols-[1fr_auto_auto_auto] gap-x-3 text-sm leading-6 tabular-nums">
        {shown.map((r) => (
          <div key={r.label} data-stat="" className="contents">
            <dt className="text-muted">{r.label}</dt>
            <dd data-count="" className="text-right">{fixed(r.count, 2)}</dd>
            <dd data-weight={r.weight} className="text-right text-muted">× {weightText(r.weight)}</dd>
            <dd data-subtotal="" className="text-right">= {fixed(r.subtotal, 2)}</dd>
          </div>
        ))}
        <div className="col-span-4 mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t
          border-rule-strong pt-2">
          <dt className="font-semibold">Expected score</dt>
          {/* ml-auto: when the row wraps, the range and box keep to the right, so the box lines up with Actual score's. */}
          <dd className="ml-auto flex items-center gap-3">
            <span className="text-muted">10–90% Outcome Range {Math.round(estimate.p10)} to {Math.round(estimate.p90)}</span>
            <span data-total="" className="cond marker-edge min-w-14 bg-marker px-1.5 py-0.5 text-center text-lg
              leading-6 text-marker-ink">
              {estimate.expected_score.toFixed(1)}
            </span>
          </dd>
        </div>
        {/* A backtest game: what he scored, in ink (what happened, never fluoro), its box the expected box's width. */}
        {estimate.actual_score != null ? (
          <div data-actual="" className="col-span-4 mt-1.5 flex items-center justify-between gap-x-3">
            <dt className="font-semibold">Actual score</dt>
            <dd className="cond min-w-14 px-1.5 py-0.5 text-center text-lg leading-6 ring-[1.5px] ring-ink ring-inset">
              {Math.round(estimate.actual_score)}
            </dd>
          </div>
        ) : null}
      </dl>
    </div>
  );
}
