import { ChevronIcon } from "@/components/icons";
import { SEGMENT, segmentState } from "@/components/segmented";
import { type PriceChange, type Show, type StatName, STATS } from "@/lib/classic-squad/show";

const LABEL = "mb-[3px] block text-xs leading-[1.15] font-semibold text-muted";

/** What the players show besides their score: which price change, and on the field the stat at the lower right. */
export function ShowControls({ show, round, past = false, seasonScores, lastChanges, lastSeason, priced, stats, onShow }: {
  show: Show;
  /** The round on show. */
  round: number | undefined;
  /** It has been played: its real price change and our projection are shown, with nothing to choose. */
  past?: boolean;
  /** Somebody has a score this season; prices have moved once. Before that there is nothing to choose. */
  seasonScores: boolean; lastChanges: boolean; priced: boolean;
  /** The season the players' season averages are from, when it isn't this one. */
  lastSeason: number | null;
  /** The stat can be chosen (the list has a column for each). */
  stats: boolean;
  onShow: (show: Show) => void;
}) {
  const option = (price: PriceChange, name: string, can: boolean, title?: string) => (
    <button type="button" aria-pressed={show.price === price} disabled={!can} title={title}
            onClick={() => onShow({ ...show, price })}
            className={`${SEGMENT} px-2.5! whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-40
              xl:h-8 xl:pointer-coarse:h-10 ${segmentState(show.price === price)}`}>
      {name}
    </button>
  );
  return (
    <div className="flex flex-wrap items-end gap-x-2 gap-y-2 max-sm:w-full sm:gap-x-3">
      <div role="group" aria-label="Price change">
        <span aria-hidden="true" className={LABEL}>Price change</span>
        <div className="flex">
          {past ? option(show.price, `In R${round}`, true, "The real change after that round")
            : option("next", `After R${round ?? "–"}`, priced, "Projected, by the end of the round on show")}
          {past ? null
            : option("last", "Last round", lastChanges, lastChanges ? "The real change" : "From the end of Round 1")}
        </div>
      </div>
      {stats ? (
        <label className="max-w-44 min-w-38 flex-1 sm:flex-none">
          <span className={LABEL}>Stats</span>
          <span className="relative block">
            <select value={past ? "past" : show.stat} autoComplete="off" disabled={past}
                    onChange={(e) => onShow({ ...show, stat: e.target.value as StatName })}
                    className="h-10 w-full appearance-none border-[1.5px] border-rule-strong bg-surface pr-7 pl-2.5 text-sm
                      font-semibold text-ink transition-colors duration-150 hover:bg-ground xl:h-8
                      xl:pointer-coarse:h-10 sm:w-44">
              {past ? <option value="past">Projected points</option>
                : (Object.keys(STATS) as StatName[]).filter((s) => seasonScores || !STATS[s].season).map((s) => (
                  <option key={s} value={s}>
                    {s === "season" && lastSeason ? `${lastSeason} average` : STATS[s].name}
                  </option>
                ))}
            </select>
            <ChevronIcon className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-ink" />
          </span>
        </label>
      ) : null}
    </div>
  );
}
