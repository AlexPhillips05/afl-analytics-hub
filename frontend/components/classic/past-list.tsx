import { Fragment } from "react";

import { ChangeValue } from "@/components/change-value";
import { LINE_NAMES } from "@/components/classic/labels";
import { BoxMarks, rowEdge } from "@/components/classic/player-box";
import { CELL, HEAD, PINNED } from "@/components/classic/squad-list";
import { ClubChip } from "@/components/club-swatch";
import { FantasyPositionTags } from "@/components/fantasy-position-tags";
import { TopScrollbar } from "@/components/top-scrollbar";
import { money, moneyChange } from "@/lib/classic";
import type { PastRound } from "@/lib/classic-squad/past";
import { signed } from "@/lib/classic-squad/report";
import type { Box } from "@/lib/classic-squad/view";

const COLUMNS = 8;

function Row({ box, bench }: { box: Box | null; bench: boolean }) {
  if (!box) {
    return (
      <tr className="h-12 sm:h-[30px]">
        <td colSpan={COLUMNS} className="border-t border-rule text-left text-muted">Empty place</td>
      </tr>
    );
  }
  const { projected } = box.past!;
  const [change] = box.changes;
  return (
    <tr className={`h-12 sm:h-[30px] ${bench ? "text-muted" : ""} ${rowEdge(box)}`}>
      <th scope="row" className={`${PINNED} border-t border-rule pr-1.5 text-left font-normal`}>
        <span className="flex items-center gap-2">
          <ClubChip club={box.team} title={box.team.name} />
          <span className="flex min-w-0 flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-1.5">
            <span className="flex items-center gap-1.5 font-semibold text-ink">
              <span className="sm:hidden">{box.short}</span><span className="hidden sm:inline">{box.name}</span>
              <BoxMarks box={box} />
            </span>
            <span className="sm:hidden"><FantasyPositionTags positions={box.positions} /></span>
          </span>
        </span>
      </th>
      <td className={`${CELL} hidden text-left! sm:table-cell`}><FantasyPositionTags positions={box.positions} /></td>
      <td className={CELL}>{box.next}</td>
      <td className={CELL}>{money(box.price)}</td>
      <td className={CELL}>{change == null ? "–" : <ChangeValue text={moneyChange(change)} />}</td>
      <td className={CELL}>{projected === null ? "–" : Math.round(projected)}</td>
      <td className={`${CELL} font-semibold`}>
        {box.offFor === null ? null : (
          <span className="font-normal text-muted">{Math.round(box.offFor)}% game time </span>
        )}
        {box.score === null ? "–" : Math.round(box.score)}
      </td>
      <td className={CELL}>{box.score === null || projected === null ? "–" : signed(box.score - projected)}</td>
    </tr>
  );
}

/** A round played, as a table: what each player was projected and what he scored, in the lines of the squad. */
export function PastList({ past }: { past: PastRound }) {
  const head = (name: string) => (
    <tr className="h-7">
      <th scope="colgroup" colSpan={COLUMNS} className="border-t-2 border-rule-strong text-left">
        <span className="cond sticky left-0 text-lg leading-none">{name}</span>
      </th>
    </tr>
  );
  return (
    <TopScrollbar className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0" edge="-mx-4 sm:mx-0">
      <table className="w-full border-collapse text-[13px] whitespace-nowrap">
        <caption className="sr-only">What each player scored in Round {past.round}, and what we projected</caption>
        <thead>
          <tr>
            <th scope="col" className={`${HEAD} ${PINNED} pl-0 text-left!`}>Player</th>
            <th scope="col" className={`${HEAD} hidden text-left! sm:table-cell`}>Position</th>
            {["Game", "Price", "Change", "Projected", "Scored", "Difference"].map((name) => (
              <th key={name} scope="col" className={HEAD}>{name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {past.view.lines.map(({ line, field, bench }) => (
            <Fragment key={line}>
              {head(LINE_NAMES[line])}
              {field.flat().map((b, i) => <Row key={b?.id ?? i} box={b} bench={false} />)}
              <tr className="h-6">
                <th scope="colgroup" colSpan={COLUMNS}
                    className="border-t border-rule text-left text-xs font-semibold text-muted">
                  <span className="sticky left-0">Interchange</span>
                </th>
              </tr>
              {bench.map((b, i) => <Row key={b?.id ?? i} box={b} bench />)}
            </Fragment>
          ))}
          {head("Utility")}
          <Row box={past.view.utility} bench />
        </tbody>
      </table>
    </TopScrollbar>
  );
}
