import type { Accuracy, Disagreed, RoundInfo } from "@/lib/api";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "Round 4: we were right once, the bookmakers twice": what a slot's tooltip says. */
function slotTitle(name: string, d: Disagreed | null | undefined): string {
  if (!d || d.games === 0) return `${name}: no different tips`;
  const parts = [d.ours ? `${d.ours} to us` : "", d.market ? `${d.market} to the bookmakers` : "",
                 d.draws ? plural(d.draws, "draw", "draws") : ""].filter(Boolean);
  return `${name}: ${plural(d.games, "different tip", "different tips")}, ${parts.join(", ")}`;
}

/**
 * The games where our tip and the bookmakers' differed, under our round strip and on the same slots: one block a game,
 * above the line in fluoro where we were right, below it in the band's ink where they were; a draw is a hollow block above.
 * The season's count beside it.
 */
export function DisagreedStrip({ total, scored, schedule }: {
  total: Disagreed; scored: Accuracy["rounds"]; schedule: RoundInfo[];
}) {
  const byRound = new Map(scored.map((r) => [r.round_number, r.disagreed]));
  const slots = schedule.length ? schedule : scored;
  const count = `us ${total.ours}, them ${total.market}${total.draws ? `, ${plural(total.draws, "draw", "draws")}` : ""}`;
  const block = "block h-[5px] w-full";
  return (
    <div className="flex items-center gap-1.5">
      <div role="img" aria-label={`Where our tips differed from the bookmakers': ${count}`}
           className="flex items-center gap-[3px] lg:gap-[2px] xl:gap-[3px]">
        {slots.map((slot) => {
          const d = byRound.get(slot.round_number);
          return (
            <span key={slot.round_number} title={byRound.has(slot.round_number) ? slotTitle(slot.round_name, d) : `${slot.round_name}: to come`}
                  data-disagreed={d?.games || undefined}
                  className="grid h-[35px] w-[5px] grid-rows-[1fr_1px_1fr] gap-px lg:w-1 xl:w-[5px]">
              <span className="flex flex-col-reverse gap-px">
                {Array.from({ length: d?.ours ?? 0 }, (_, i) => <span key={i} className={`${block} bg-marker`} />)}
                {Array.from({ length: d?.draws ?? 0 }, (_, i) => (
                  <span key={`d${i}`} className={`${block} ring-1 ring-band-muted ring-inset`} />
                ))}
              </span>
              <span className={d ? "bg-band-muted" : "bg-band-slot"} />
              <span className="flex flex-col gap-px">
                {Array.from({ length: d?.market ?? 0 }, (_, i) => <span key={i} className={`${block} bg-band-ink`} />)}
              </span>
            </span>
          );
        })}
      </div>
      <span className="text-xs leading-4 text-band-muted">
        Tips differed:{" "}
        <span className="font-semibold whitespace-nowrap text-band-ink">{count}</span>
      </span>
    </div>
  );
}
