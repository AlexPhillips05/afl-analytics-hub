import { PANEL_BUTTON } from "@/components/classic/buttons";
import { ChevronIcon } from "@/components/icons";

const points = (n: number) => Math.round(n).toLocaleString("en-AU");

/** Which round the squad is shown for, and its points: projected for a round to come, scored beside projected for one
 * played. Every opponent, score and captain on show is that round's. Under it, what the squad has scored this season. */
export function RoundStepper({ rounds, at, projected, scored, season, dim, onRound }: {
  /** Every round, played ones first. */
  rounds: number[];
  /** The place in `rounds` of the one on show. */
  at: number;
  /** What the squad should score in it, or should have. */
  projected: number | null;
  /** What it did score; null: its scores aren't in yet; undefined: a round to come. */
  scored: number | null | undefined;
  /** Every round played so far, added up. */
  season: number;
  dim: boolean; onRound: (at: number) => void;
}) {
  if (rounds.length === 0) return null;
  // Not `disabled` at the ends: the button just pressed would lose the keyboard's place.
  const step = (by: 1 | -1, name: string) => {
    const can = rounds[at + by] !== undefined;
    return (
      <button type="button" aria-disabled={!can} title={name} className={`${PANEL_BUTTON} w-10 shrink-0 px-0! xl:w-8`}
              aria-label={can ? `${name}: Round ${rounds[at + by]}` : name}
              onClick={() => { if (can) onRound(at + by); }}>
        <ChevronIcon className={`size-3.5 ${by < 0 ? "rotate-90" : "-rotate-90"}`} />
      </button>
    );
  };
  const guess = projected === null ? "–" : points(projected);
  return (
    <div role="group" aria-label="Round on show" className="flex items-center gap-2 max-[359px]:w-full">
      {step(-1, "Previous round")}
      <p aria-live="polite" className="flex min-w-[12.5rem] flex-col items-center gap-[3px] whitespace-nowrap
        max-[359px]:min-w-0 max-[359px]:grow">
        <span className="flex items-baseline gap-2 max-[359px]:gap-1.5">
          <span className="cond text-[1.375rem] leading-none">Round {rounds[at]}</span>{" "}
          <span className={`text-sm leading-none transition-opacity duration-150 max-[359px]:text-[13px] ${
            scored === undefined ? "text-muted" : "font-semibold text-ink"} ${dim ? "opacity-50" : ""}`}>
            {scored === undefined ? `${guess} proj points` : scored === null ? "scores to come" : `${points(scored)} points`}
          </span>
        </span>{" "}
        <span className="text-xs leading-none text-muted">
          {scored === undefined ? `Season so far: ${points(season)} points` : `${guess} proj · season ${points(season)}`}
        </span>
      </p>
      {step(1, "Next round")}
    </div>
  );
}
