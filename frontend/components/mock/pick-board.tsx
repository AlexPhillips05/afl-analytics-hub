"use client";

import { memo, useEffect, useRef } from "react";

import { isDraftPosition } from "@/lib/draft/vorp";
import { ArrowIcon } from "@/components/icons";
import { shortName } from "@/lib/fantasy";
import { teamName } from "@/lib/mock/csv";
import { pickAt, pickLabel } from "@/lib/mock/order";
import { isFinished, type MockDraft, type MockPlayer, type PickNumbers, roundsOf } from "@/lib/mock/types";
import { team as clubFor } from "@/lib/teams";

/** A drafted player's colour, by the position he plays first. */
const FILL: Record<string, string> = { DEF: "bg-pos-def", MID: "bg-pos-mid", RUC: "bg-pos-ruc", FWD: "bg-pos-fwd" };

export const pickFill = (position: string | undefined) => `${FILL[position ?? ""] ?? "bg-pos-flex"} text-marker-ink`;

/** The pinned columns paint 4px past the box's edge too: some phones leave a sliver there where the picks scrolling
 * under them would show. Elsewhere the box cuts it off. */
const PAST_LEFT = "shadow-[-4px_0_0_var(--ground)]", PAST_RIGHT = "shadow-[4px_0_0_var(--ground)]";

const Cell = memo(function Cell({ pick, label, player, positions, now, yours }: {
  pick: number; label: string; player: MockPlayer | undefined;
  /** His positions joined by "/", the one he plays first: it colours the cell. */
  positions: string; now: boolean; yours: boolean;
}) {
  const fill = player ? pickFill(positions.split("/")[0]) : now ? "bg-ink text-ground" : "bg-surface";
  const name = player ? shortName(player.name, 0) : "";
  // Four lines tall: name, positions, club and a spare line, which the few two-line names use.
  return (
    <td data-pick={pick + 1} data-now={now || undefined}
        className={`h-[4.1875rem] min-w-[6.25rem] border-r border-b border-rule py-0.5 align-top ${fill} ${yours ? "border-x-2 border-x-rule-strong px-0.5" : "px-[3px]"}`}>
      {/* Two layers in one grid cell: the text from the top, the pick number at the lower right of every square. */}
      <div className="grid h-[3.875rem] text-xs leading-4 *:[grid-area:1/1]">
        {player ? (
          <div>
            <span className="cond block text-[0.8125rem] leading-[0.9375rem] tracking-[-0.015em] [word-spacing:0.05em] wrap-break-word"
                  title={`${player.name}, ${clubFor(player.team).name}`}>{name}</span>
            <span className="block">{positions}</span>
            <span className="block">{clubFor(player.team).code}</span>
          </div>
        ) : now ? <span className="font-semibold">Picking</span> : null}
        <span className={`self-end justify-self-end tabular-nums ${player || now ? "" : "text-muted"}`}>{label}</span>
      </div>
    </td>
  );
});

/** Every pick: teams across, rounds down, in snake order. Scrolls itself to keep the pick on the clock in view. */
export function PickBoard({ draft, positions, numbers }: {
  draft: MockDraft; numbers?: PickNumbers;
  /** Each player's positions, most valuable first (MockView). */
  positions: Map<string, string[]>;
}) {
  const box = useRef<HTMLDivElement>(null);
  const teams = draft.league.leagueSize;
  const players = new Map(draft.market.map((p) => [p.id, p]));
  const at = draft.picks.length;
  const shown = (id: string | undefined) => {
    if (id === undefined) return "";
    const own = positions.get(id) ?? [], chosen = draft.pins?.[id];      // only the user's players have a chosen slot
    return (chosen && isDraftPosition(chosen) ? [chosen, ...own.filter((p) => p !== chosen)] : own).join("/");
  };
  useEffect(() => {
    const cell = box.current?.querySelector<HTMLElement>("[data-now]");
    if (!cell || !box.current) return;
    // Its own box only (scrollIntoView would move the page too).
    const { clientWidth, clientHeight, scrollLeft, scrollTop } = box.current;
    const { offsetLeft: x, offsetTop: y, offsetWidth: w, offsetHeight: h } = cell;
    const edge = 80;                                             // the pinned round numbers and team names
    if (x < scrollLeft + edge || x + w > scrollLeft + clientWidth - 32) box.current.scrollLeft = x - edge;
    if (y < scrollTop + edge || y + h > scrollTop + clientHeight) box.current.scrollTop = y - edge;
  }, [at]);
  return (
    <div ref={box} role="region" aria-label="Draft board" tabIndex={0} className="relative min-h-0 overflow-auto">
      <table className="w-full table-fixed border-separate border-spacing-0">
        <thead>
          <tr>
            <th scope="col" className={`sticky top-0 left-0 z-[2] w-8 border-b-[3px] border-rule-strong bg-ground text-xs text-muted ${PAST_LEFT}`}>Rd</th>
            {Array.from({ length: teams }, (_, t) => (
              <th key={t} scope="col" className={`cond sticky top-0 z-[1] h-8 w-[6.25rem] border-b-[3px] border-rule-strong px-1 text-left text-sm ${
                t === draft.userTeam ? "bg-ink text-ground" : "bg-ground"}`}>{teamName(t, draft)}</th>
            ))}
            <th scope="col" className={`sticky top-0 right-0 z-[2] w-7 border-b-[3px] border-rule-strong bg-ground ${PAST_RIGHT}`}><span className="sr-only">Direction</span></th>
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: roundsOf(draft.league) }, (_, round) => (
            <tr key={round}>
              <th scope="row" className={`cond sticky left-0 z-[1] border-b border-rule bg-ground text-sm ${PAST_LEFT}`}>{round + 1}</th>
              {Array.from({ length: teams }, (_, t) => {
                const pick = pickAt(round, t, teams);
                return <Cell key={t} pick={pick} label={pickLabel(pick, teams, numbers)} player={players.get(draft.picks[pick])} positions={shown(draft.picks[pick])}
                             yours={t === draft.userTeam}
                             now={pick === at && !isFinished(draft)} />;
              })}
              {/* Which way the round runs. */}
              <td className={`sticky right-0 z-[1] border-b border-rule bg-ground text-muted ${PAST_RIGHT}`}>
                <ArrowIcon className={`mx-auto ${round % 2 === 0 ? "" : "rotate-180"}`} aria-hidden={undefined} role="img"
                           aria-label={round % 2 === 0 ? "Left to right" : "Right to left"} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
