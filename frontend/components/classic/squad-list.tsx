import { Fragment } from "react";

import { ChangeValue } from "@/components/change-value";
import { LINE_NAMES } from "@/components/classic/labels";
import { addLabel, BoxMarks, NOT_IN_SIDE, OUT, rowEdge } from "@/components/classic/player-box";
import { ClubChip } from "@/components/club-swatch";
import { FantasyPositionTags } from "@/components/fantasy-position-tags";
import { TopScrollbar } from "@/components/top-scrollbar";
import type { ClassicSquadBoard } from "@/lib/api";
import { money, moneyChange, owned } from "@/lib/classic";
import { changeOf, type PriceChange } from "@/lib/classic-squad/show";
import { AHEAD, type Slot } from "@/lib/classic-squad/types";
import type { Box, SquadView } from "@/lib/classic-squad/view";

export const CELL = "border-t border-rule px-1.5 text-right";
export const HEAD = "h-6 px-1.5 text-right text-xs font-semibold text-muted";
/** His name stays in view while a phone scrolls the rest. */
export const PINNED = "sticky left-0 z-[1] bg-ground";

function Change({ box, price }: { box: Box; price: PriceChange }) {
  const change = changeOf(box, price);
  return change === null ? "–" : <ChangeValue text={moneyChange(change)} />;
}

/** The squad as one table: each line, its interchange, then the utility, with six rounds from the one on show. */
export function SquadList({ board, view, at, price, selected, adding, outs, onOpen, onAdd, known }: {
  board: ClassicSquadBoard; view: SquadView;
  /** The round on show: its place in board.rounds. */
  at: number;
  price: PriceChange;
  selected: string | null; onOpen: (id: string) => void;
  /** Who the suggested trades would take out. */
  outs?: Set<string>;
  /** The place being filled. */
  adding: Slot | null;
  onAdd: ((slot: Slot) => void) | null;
  /** The swaps are worked out, so a pick is known to be a toss-up or clear. */
  known: boolean;
}) {
  const rounds = board.rounds.slice(at, at + AHEAD);
  const owners = board.players.some((p) => p.owned != null);
  const priced = board.ahead !== null || price === "last";
  const columns = 9 + Number(priced) + Number(owners) + rounds.length;
  const row = (slot: Slot, box: Box | null, i: number, bench: boolean) => (box ? (
    // The whole row opens him, for a finger; the button in it is the keyboard's way in, and its click lands here too.
    <tr key={box.id} data-box-row={box.id} onClick={() => onOpen(box.id)}
        className={`h-12 cursor-pointer sm:h-[30px] sm:pointer-coarse:h-11
      ${bench ? "text-muted" : ""} ${
      box.id === selected ? "[&>*]:bg-surface [&>*]:shadow-[inset_0_2px_var(--ink),inset_0_-2px_var(--ink)]" : rowEdge(box)}`}>
      <th scope="row" className={`${PINNED} border-t border-rule pr-1.5 text-left font-normal`}>
        <span className="flex items-center gap-2">
          <ClubChip club={box.team} title={box.team.name} />
          <span className="flex min-w-0 flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-1.5">
            <span className="flex items-center gap-1.5">
              <button type="button" aria-pressed={box.id === selected}
                      className="text-left font-semibold text-ink underline-offset-[3px] hover:underline">
                <span className="sm:hidden">{box.short}</span><span className="hidden sm:inline">{box.name}</span>
              </button>
              <BoxMarks box={box} out={outs?.has(box.id)} />
            </span>
            <span className="flex items-center gap-1.5">
              <span className="sm:hidden"><FantasyPositionTags positions={box.positions} /></span>
              {box.notNamed ? <span className="text-xs font-semibold text-ink">{NOT_IN_SIDE}</span>
                : <span className="text-xs text-muted sm:hidden">{box.next}</span>}
              {outs?.has(box.id) ? (
                <span aria-hidden="true" className="text-xs font-semibold text-ink sm:hidden">{OUT}</span>
              ) : null}
            </span>
          </span>
        </span>
      </th>
      <td className={`${CELL} hidden text-left! sm:table-cell`}><FantasyPositionTags positions={box.positions} /></td>
      <td className={`${CELL} hidden sm:table-cell`}>{box.next}</td>
      <td className={CELL}>{money(box.price)}</td>
      <td className={`${CELL} font-semibold`}>{box.avg === null ? "–" : box.avg.toFixed(1)}</td>
      {priced ? (
        <td className={CELL}><Change box={box} price={price} /></td>
      ) : null}
      {owners ? <td className={CELL}>{box.owned === null ? "–" : owned(box.owned)}</td> : null}
      <td className={CELL}>{box.bye ?? "–"}</td>
      <td className={CELL}>{box.chance === null ? "–" : `${Math.round(box.chance * 100)}%`}</td>
      {rounds.map((r, n) => (
        <td key={r} className={`${CELL} ${n === 0 ? "font-semibold" : ""}`}>
          {box.games[n] ? Math.round(box.games[n].score) : "Bye"}
        </td>
      ))}
      <td className={CELL}>{outs?.has(box.id) ? <b aria-hidden="true" className="font-semibold text-ink">{OUT}</b>
        : !known ? "" : box.locked ? "Locked" : box.close ? "Toss-up" : box.clear ? "Clear" : ""}</td>
    </tr>
  ) : (
    <tr key={`empty-${i}`} className="h-12 sm:h-[30px]">
      <td colSpan={columns} className="border-t border-rule text-left
        text-muted">
        {onAdd ? (
          <button type="button" data-empty={slot} aria-pressed={slot === adding} onClick={() => onAdd(slot)}
                  className="sticky left-0 h-10 font-semibold text-ink underline-offset-[3px] hover:underline
                    sm:h-[29px] sm:pointer-coarse:h-10 aria-pressed:underline">
            {addLabel(slot)}
          </button>
        ) : <span className="sticky left-0">Empty place</span>}
      </td>
    </tr>
  ));
  const head = (name: string) => (
    <tr className="h-7">
      <th scope="colgroup" colSpan={columns} className="border-t-2 border-rule-strong text-left">
        <span className="cond sticky left-0 text-lg leading-none">{name}</span>
      </th>
    </tr>
  );
  return (
    <TopScrollbar className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0" edge="-mx-4 sm:mx-0">
      <table className="w-full border-collapse text-[13px] whitespace-nowrap">
        <caption className="sr-only">The squad by line, with the points each should score in each round if he plays</caption>
        <thead>
          <tr>
            <th scope="col" className={`${HEAD} ${PINNED} pl-0 text-left!`}>Player</th>
            <th scope="col" className={`${HEAD} hidden text-left! sm:table-cell`}>Position</th>
            <th scope="col" className={`${HEAD} hidden sm:table-cell`}>Game</th>
            <th scope="col" className={HEAD}>Price</th>
            <th scope="col" className={HEAD}>Proj avg</th>
            {priced ? <th scope="col" className={HEAD}>{price === "next" ? `After R${rounds[0] ?? "–"}` : "Last round"}</th> : null}
            {owners ? <th scope="col" className={HEAD}>Owned</th> : null}
            <th scope="col" className={HEAD}>Bye</th>
            <th scope="col" className={HEAD}>Plays</th>
            {rounds.map((r) => <th key={r} scope="col" className={HEAD}>R{r}</th>)}
            <th scope="col" className={HEAD}>Pick</th>
          </tr>
        </thead>
        <tbody>
          {view.lines.map(({ line, field, bench }) => (
            <Fragment key={line}>
              {head(LINE_NAMES[line])}
              {field.flat().map((b, i) => row(line, b, i, false))}
              <tr className="h-6">
                <th scope="colgroup" colSpan={columns} className="border-t border-rule text-left text-xs font-semibold
                  text-muted">
                  <span className="sticky left-0">Interchange</span>
                </th>
              </tr>
              {bench.map((b, i) => row(line, b, i, true))}
            </Fragment>
          ))}
          {head("Utility")}
          {row("UTIL", view.utility, 0, true)}
        </tbody>
      </table>
    </TopScrollbar>
  );
}
