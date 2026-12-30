"use client";

import { useMemo, useState } from "react";

import { FantasyPositionTags } from "@/components/fantasy-position-tags";
import { InterchangeRule } from "@/components/interchange-rule";
import { button, solid } from "@/components/mock/buttons";
import { SideRow } from "@/components/mock/side-panels";
import { Select } from "@/components/round-picker";
import type { Byes } from "@/lib/byes";
import { leagueFrom } from "@/lib/draft/pool";
import { download } from "@/lib/download";
import { mockCsv, mockFileName, teamName } from "@/lib/mock/csv";
import type { SlotGroup } from "@/lib/draft/types";
import { byeLoads, worstBye } from "@/lib/mock/byes";
import { extremes, type PickResult, review } from "@/lib/mock/results";
import { pickLabel, teamPicks } from "@/lib/mock/order";
import type { MockDraft, PickNumbers } from "@/lib/mock/types";
import type { MockView } from "@/lib/mock/view";

const places = (n: number) => `${n} ${n === 1 ? "place" : "places"}`;

function Picks({ title, none, picks, label }: {
  title: string; none: string; picks: PickResult[]; label: (pick: number) => string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <h3 className="cond text-base">{title}</h3>
      {picks.length === 0 ? <p className="text-sm text-muted">{none}</p> : null}
      <ul className="text-sm">
        {picks.map((p) => (
          <li key={p.player.id} className="border-b border-rule py-1.5">
            <strong>{p.player.name}</strong>, pick {label(p.pick - 1)}: {places(Math.abs(p.places))}{" "}
            {p.places > 0 ? "after" : "before"} the market had him
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The end of a draft: every team's best side, the user's side by position, and their best value and reaches. */
export function MockResults({ draft, view, averages, byes, numbers, readOnly, onAgain }: {
  draft: MockDraft; numbers?: PickNumbers; view: MockView; averages: Map<string, number | null>; byes: Byes; readOnly: boolean; onAgain: () => void;
}) {
  const result = useMemo(() => review(draft, view.points, view.positions), [draft, view.points, view.positions]);
  const [shown, setShown] = useState(draft.userTeam);
  const players = new Map(draft.market.map((p) => [p.id, p]));
  /** Each team's hardest bye round, in words. */
  const worst = useMemo(() => {
    const of = new Map(draft.market.map((p) => [p.id, p])), teams = draft.league.leagueSize;
    return Array.from({ length: teams }, (_, t) => {
      const w = worstBye(byeLoads(teamPicks(draft.picks, t, teams).map((id) => of.get(id)!), leagueFrom(draft.league), byes));
      return w && `Worst bye R${w.round}: ${w.off.length} off${w.short > 0 ? `, ${w.short} short` : ""}`;
    });
  }, [draft, byes]);
  const label = (pick: number) => pickLabel(pick, draft.league.leagueSize, numbers);
  const best = extremes(result.positions);
  const side = result.table.find((t) => t.team === shown)!.side;
  const your = result.table.find((t) => t.team === draft.userTeam)!;
  const cell = "px-2 py-1.5 text-right text-sm tabular-nums";
  const points = (id: string | null) => (id === null ? "–" : (view.points.get(id) ?? 0).toFixed(1));
  const line = (group: SlotGroup, id: string | null, key: number) => (
    <li key={key} className="border-b border-rule">
      <SideRow group={group} player={id === null ? undefined : players.get(id)} open="Empty">
        <span className="ml-auto tabular-nums">{points(id)}</span>
      </SideRow>
    </li>
  );
  return (
    <div className="flex flex-col gap-8 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="cond text-2xl">You finished {your.place} of {result.table.length}</h2>
        <button type="button" className={`${solid} ml-auto`} disabled={readOnly} onClick={onAgain}>Draft again</button>
        <button type="button" className={button}
                onClick={() => download(mockFileName(draft.season), mockCsv(draft, averages))}>Export CSV</button>
        <p className="basis-full text-sm text-muted">
          Scored with our own projections, so drafting by our rankings will tend to look good here.
        </p>
      </div>
      <div className="grid gap-8 lg:grid-cols-3">
        <section aria-label="League table">
          <table className="w-full">
            <caption className="cond border-b-[3px] border-rule-strong pb-1 text-left text-lg">League table</caption>
            <thead><tr className="h-8 text-xs text-muted">
              <th scope="col" className="px-2 text-right">Place</th><th scope="col" className="px-2 text-left">Team</th>
              <th scope="col" className="px-2 text-right">Best side</th><th scope="col" className="px-2 text-right">INT avg</th>
            </tr></thead>
            <tbody>
              {result.table.map((t) => (
                <tr key={t.team} className={`border-b border-rule ${t.team === draft.userTeam ? "bg-ink text-ground" : ""}`}>
                  <td className={cell}>{t.place}</td>
                  <th scope="row" className="px-2 py-1 text-left text-sm">
                    {teamName(t.team, draft)}
                    {worst[t.team] ? (
                      <span className={`block text-xs font-normal ${t.team === draft.userTeam ? "" : "text-muted"}`}>{worst[t.team]}</span>
                    ) : null}
                  </th>
                  <td className={cell}>{Math.round(t.side.total)}</td>
                  <td className={cell}>{t.side.benchAverage === null ? "–" : t.side.benchAverage.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="pt-2 text-sm text-muted">
            Projected points a week from each team&apos;s best starting side
            {draft.league.basis === "round" ? ", allowing for games they may miss." : ", if everyone plays."}
            {worst.some(Boolean) ? " Short: starting spots a team can't fill in its worst bye round, leaving out a ruck with no backup." : null}
          </p>
        </section>
        <section aria-label="Your team by position" className="flex flex-col gap-4">
          <table className="w-full">
            <caption className="cond border-b-[3px] border-rule-strong pb-1 text-left text-lg">Your starters by position</caption>
            <thead><tr className="h-8 text-xs text-muted">
              <th scope="col" className="px-2 text-left">Position</th><th scope="col" className="px-2 text-right">You</th>
              <th scope="col" className="px-2 text-right">League</th>
            </tr></thead>
            <tbody>
              {result.positions.map((p) => (
                <tr key={p.position} className="border-b border-rule">
                  <th scope="row" className="px-2 text-left"><FantasyPositionTags positions={[p.position]} /></th>
                  <td className={cell}>{p.yours.toFixed(1)}</td><td className={cell}>{p.league.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {best ? <p className="text-sm">Strongest against the league: {best.best}. Weakest: {best.worst}.</p> : null}
          <Picks title="Best value" none="Nobody fell to you past his market rank." picks={result.value} label={label} />
          <Picks title="Biggest reaches" none="You never picked ahead of the market." picks={result.reaches} label={label} />
        </section>
        <section aria-label="Team side" className="flex flex-col gap-2">
          <Select label="Show team" value={shown} onChange={(v) => setShown(Number(v))}>
            {Array.from({ length: draft.league.leagueSize }, (_, t) => <option key={t} value={t}>{teamName(t, draft)}</option>)}
          </Select>
          <ol>{side.starters.map((s, i) => line(s.group, s.id, i))}</ol>
          {side.bench.length > 0 ? (
            <div><InterchangeRule /><ol aria-label="Interchange">{side.bench.map((id, i) => line("BENCH", id, i))}</ol></div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
