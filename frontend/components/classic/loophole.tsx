"use client";

import { useMemo } from "react";

import { PANEL_BUTTON, TEXT_BUTTON } from "@/components/classic/buttons";
import { FOCUS_HOME } from "@/components/classic/keep-focus";
import type { SquadControl } from "@/components/classic/use-squad";
import Link from "@/components/link";
import type { ClassicSquadBoard } from "@/lib/api";
import { type Loophole, loophole } from "@/lib/classic-squad/loophole";
import { loopholeRound, runners } from "@/lib/classic-squad/view";
import { shortName } from "@/lib/fantasy";
import { SITE_TIME_ZONE } from "@/lib/format";
import { team } from "@/lib/teams";

const parts = (start: number) => Object.fromEntries(new Intl.DateTimeFormat("en-AU", {
  weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true,
  timeZone: SITE_TIME_ZONE,
}).formatToParts(start).map((p) => [p.type, p.value]));

/** Names each start by its day, with the time where two share a day, or the date where they are weeks apart. */
function naming(starts: number[]): { day: (start: number) => string; times: boolean } {
  const all = [...new Set(starts)].map(parts);
  const date = (p: Record<string, string>) => `${p.weekday} ${p.day} ${p.month}`;
  const times = new Set(all.map(date)).size < all.length;
  const dates = new Set(all.map((p) => p.weekday)).size < new Set(all.map(date)).size;
  return {
    times,
    day: (start) => {
      const p = parts(start);
      return `${dates ? date(p) : p.weekday}${times ? ` ${p.hour}:${p.minute} ${p.dayPeriod.toLowerCase()}` : ""}`;
    },
  };
}

/** What to do, step by step, for somebody who has never heard of it. */
function Steps({ found, board, startOf }: {
  found: Loophole; board: ClassicSquadBoard; startOf: (id: string) => number | null;
}) {
  const of = (id: string) => board.players.find((p) => p.player_id === id)!;
  const [vice, captain, spare] = [found.vice, found.captain, found.spare]
    .map((id) => shortName(of(id).name, 0).replace(" ", "\u00a0"));           // an initial stays with its name
  const [first, last, own] = [startOf(found.vice)!, startOf(found.captain)!, startOf(found.spare)];
  // He can't be made captain once his own club has started, whether he plays or not.
  const sooner = own !== null && own < last ? own : null;
  const { day, times } = naming([first, last, ...(sooner === null ? [] : [sooner])]);
  const before = sooner === null ? `${captain}'s game`
    : `the ${team(of(found.spare).team).name} game (${day(sooner)})`;
  return (
    <>
      <p className="mt-1">
        <b className="font-semibold text-ink">{vice}</b> ({day(first)}) as vice-captain,{" "}
        <b className="font-semibold text-ink">{captain}</b> ({day(last)}) as captain.
      </p>
      <p className="mt-1">
        If {vice} scores {found.line} or more, make <b className="font-semibold text-ink">{spare}</b> captain
        before {before}: {spare} {"isn't playing, so your vice-captain's score is doubled instead."} If not, leave{" "}
        {captain} as captain.
      </p>
      <p className="mt-1">
        About +{Math.round(found.extra)} points, not in the figures above.
        {times ? " Times are Melbourne time." : ""}
      </p>
    </>
  );
}

/** The loophole for the squad on show in the coming round, and whether its two are the captains already. */
export function useLoophole(board: ClassicSquadBoard, squad: SquadControl) {
  const { at, empty, inputs, past, shown, view } = squad;
  const may = useMemo(() => loopholeRound(board), [board]);
  const on = may && at === 0 && past === null && empty.length === 0 ? shown : null;
  const men = useMemo(() => (on ? runners(board, inputs, on) : []), [board, inputs, on]);
  const found = useMemo(() => (men.length > 0 ? loophole(men) : null), [men]);
  const marked = (mark: "C" | "VC") =>
    [...view.lines.flatMap((l) => [...l.field.flat(), ...l.bench]), view.utility].find((b) => b?.mark === mark)?.id;
  const inUse = found !== null && found !== "nobody" && marked("C") === found.captain && marked("VC") === found.vice;
  return { men, found, inUse, waiting: found !== null && found !== "nobody" && !inUse };
}

/** The vice-captain loophole for the coming round: who to choose, and what to do once the first of them has played.
 * Beside the squad (under it on a small screen), never over it: it comes and goes, and the squad mustn't move. */
export function LoopholeAdvice({ board, squad, trick: { men, found, inUse } }: {
  board: ClassicSquadBoard; squad: SquadControl; trick: ReturnType<typeof useLoophole>;
}) {
  const { act } = squad;
  if (found === null) return null;
  const how = <Link href="/about/fantasy#loophole" className={TEXT_BUTTON}>How it works</Link>;
  return (
    <section {...FOCUS_HOME} aria-labelledby="classic-loophole" className="scroll-mt-24 border-t-[1.5px] border-rule-strong
      bg-surface px-4 py-3 text-sm leading-6 text-muted">
      <h2 id="classic-loophole" tabIndex={-1} className="cond text-xl leading-tight text-ink outline-none">Loophole</h2>
      {found === "nobody" ? (
        <p className="mt-1">
          {"Needs a player who isn't playing this round. Everybody in this squad may be."} {how}
        </p>
      ) : (
        <>
          <Steps found={found} board={board} startOf={(id) => men.find((m) => m.id === id)!.start} />
          <div className="mt-2 flex min-h-10 items-center gap-4 xl:min-h-8 xl:pointer-coarse:min-h-10">
            {inUse ? (
              <b className="font-semibold text-ink">In use</b>
            ) : (
              <button type="button" className={PANEL_BUTTON}
                      onClick={() => act({ type: "captains", round: board.rounds[0], captain: found.captain,
                        vice: found.vice })}>
                Use these
              </button>
            )}
            {how}
          </div>
        </>
      )}
    </section>
  );
}
