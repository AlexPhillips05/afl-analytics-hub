"use client";

import { type ReactNode, useState } from "react";

import { ClubSwatch } from "@/components/club-swatch";
import { FantasyPositionTags } from "@/components/fantasy-position-tags";
import { ChevronIcon, CrossIcon } from "@/components/icons";
import { InterchangeRule } from "@/components/interchange-rule";
import { rowButton } from "@/components/mock/buttons";
import { ByeStrip } from "@/components/mock/bye-strip";
import { LeavingRow } from "@/components/mock/leaving-row";
import { useLeaving, withLeaving } from "@/components/mock/use-leaving";
import type { DraftTeam } from "@/lib/draft/team";
import type { SlotGroup } from "@/lib/draft/types";
import type { ByeLoad } from "@/lib/mock/byes";
import { moveOptions } from "@/lib/mock/pins";
import { needsLine } from "@/lib/mock/view";
import { teamName } from "@/lib/mock/csv";
import { pickLabel, teamAt } from "@/lib/mock/order";
import type { MockDraft, MockPlayer, PickNumbers } from "@/lib/mock/types";
import { team as clubFor } from "@/lib/teams";

type Players = Map<string, MockPlayer>;

// Only what's under the heading scrolls; the heading leaves the layout buttons and arrow clear of its rule.
const PANEL = "flex min-h-96 flex-col lg:min-h-0";
export const HEAD = "cond shrink-0 border-b-[3px] border-rule-strong pb-3 text-lg";
const BODY = "relative min-h-0 overflow-auto";

/** Slots filled at each position, always in view above the players. */
export function NeedsLine({ team }: { team: DraftTeam }) {
  return (
    <p aria-label="Your team so far" className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
      {needsLine(team).map((n) => (
        <span key={n.label} className={`flex items-center gap-1.5 ${n.filled === n.size ? "text-muted" : "font-semibold"}`}>
          {n.label === "INT" ? <span className="cond">INT</span> : <FantasyPositionTags positions={[n.label]} />}
          <span className="tabular-nums">{n.filled}/{n.size}</span>
        </span>
      ))}
    </p>
  );
}

const same = (id: string) => id;

/** Players the user wants next, in order; the first still there is taken if their clock runs out. */
export function QueuePanel({ draft, players, positions, canDraft, readOnly, onDraft, onChange, head }: {
  /** Shown in place of the heading (Board on top: the Queue | History switch). */
  head?: ReactNode;
  draft: MockDraft; players: Players; canDraft: boolean; readOnly: boolean;
  /** Each player's positions, most valuable first (MockView). */
  positions: Map<string, string[]>;
  onDraft: (id: string) => void; onChange: (queue: string[]) => void;
}) {
  const { queue } = draft;
  const leaving = useLeaving(draft, queue, same);
  const gone = new Map(leaving.map((l) => [l.id, l.team]));
  const move = (i: number, by: number) => {
    const next = [...queue];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    onChange(next);
  };
  return (
    <section aria-label="Queue" className={PANEL}>
      {head ?? <h2 className={HEAD}>Queue</h2>}
      <div className={BODY}>
        {queue.length + leaving.length === 0 ? <p className="py-2 text-sm text-muted">Star a player to line him up for your next picks.</p> : null}
        <ol className="flex flex-col">
          {withLeaving(queue, leaving).map((id) => {
            const p = players.get(id)!, taker = gone.get(id), i = queue.indexOf(id);
            if (taker !== undefined) {
              return (
                <li key={id} data-leaving={p.name} aria-hidden="true">
                  <LeavingRow draft={draft} name={p.name} club={p.team} position={positions.get(id)?.[0]} taker={taker} />
                </li>
              );
            }
            return (
              <li key={id} className="flex flex-wrap items-center gap-2 border-b border-rule py-1.5 text-sm">
                <span>
                  <span className="font-semibold">{p.name}</span>
                  <span className="mt-0.5 flex items-center gap-1"><ClubTag club={p.team} /><FantasyPositionTags positions={p.positions} /></span>
                </span>
                <span className="ml-auto flex gap-1">
                  <button type="button" className={`${rowButton} w-9`} disabled={readOnly || i === 0} aria-label={`Move ${p.name} up`}
                          onClick={() => move(i, -1)}><ChevronIcon className="rotate-180" /></button>
                  <button type="button" className={`${rowButton} w-9`} disabled={readOnly || i === queue.length - 1}
                          aria-label={`Move ${p.name} down`} onClick={() => move(i, 1)}><ChevronIcon /></button>
                  <button type="button" className={`${rowButton} w-9`} disabled={readOnly} aria-label={`Remove from queue: ${p.name}`}
                          onClick={() => onChange(queue.filter((q) => q !== id))}><CrossIcon /></button>
                  <button type="button" className={`${rowButton} px-2.5`} disabled={readOnly || !canDraft || leaving.length > 0}
                          aria-label={`Draft from queue: ${p.name}`} onClick={() => onDraft(id)}>Draft</button>
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

const ClubTag = ({ club }: { club: string }) => (
  <span title={clubFor(club).name} className="flex">
    <ClubSwatch club={clubFor(club)} small /><span className="sr-only">{clubFor(club).name}</span>
  </span>
);

/** Every pick made, the latest first: its number, the player and who drafted him. */
export function HistoryPanel({ draft, players, numbers, head }: {
  draft: MockDraft; players: Players; numbers?: PickNumbers; head?: ReactNode;
}) {
  const teams = draft.league.leagueSize;
  return (
    <section aria-label="History" className={PANEL}>
      {head ?? <h2 className={HEAD}>History</h2>}
      <div className={BODY}>
        {draft.picks.length === 0 ? <p className="py-2 text-sm text-muted">No picks yet.</p> : null}
        <ol reversed className="flex flex-col">
          {draft.picks.map((id, pick) => {
            const p = players.get(id)!, by = teamAt(pick, teams), yours = by === draft.userTeam;
            return (
              <li key={id} className="flex gap-2 border-b border-rule py-1.5 text-sm">
                <span className="w-10 shrink-0 text-right text-muted tabular-nums">{pickLabel(pick, teams, numbers)}</span>
                <span>
                  <span className="font-semibold">{p.name}</span> drafted by{" "}
                  <span className={yours ? "bg-ink px-1 font-semibold text-ground" : "font-semibold"}>{yours ? "you" : teamName(by, draft)}</span>
                  <span className="mt-0.5 flex items-center gap-1"><ClubTag club={p.team} /><FantasyPositionTags positions={p.positions} /></span>
                </span>
              </li>
            );
          }).reverse()}
        </ol>
      </div>
    </section>
  );
}

/** One slot of a side: a starter's slot as a chip (an interchange player's own positions), then the player, his club
 * and any other position he can play. */
export function SideRow({ group, player, open, children }: {
  group: SlotGroup | "Over"; player: MockPlayer | undefined; open: string; children?: ReactNode;
}) {
  const starter = group !== "BENCH" && group !== "Over";
  const others = starter && player ? player.positions.filter((p) => p !== group) : [];
  return (
    <div className="flex min-h-9 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      <span className="flex min-w-[4.5rem] shrink-0">
        {group === "Over" ? <span className="cond text-muted">Over</span>
          : <FantasyPositionTags positions={starter ? [group] : player?.positions ?? []} />}
      </span>
      {player ? <>
        <ClubTag club={player.team} />
        <span className="font-semibold">{player.name}</span>
        {others.length > 0 ? <span className="flex items-center gap-1 text-xs text-muted">{group === "FLEX" ? null : "also "}<FantasyPositionTags positions={others} /></span> : null}
      </> : <span className="text-muted">{open}</span>}
      {children}
    </div>
  );
}

const slotName = (g: SlotGroup) => (g === "BENCH" ? "INT" : g);

/** The user's side in its slots, starters then interchange, then anyone beyond the league's slots. Any player can be
 * moved to another slot his positions allow. */
export function TeamPanel({ team, players, loads, readOnly, onMove }: {
  team: DraftTeam; loads: ByeLoad[]; players: Players; readOnly: boolean; onMove: (id: string, group: SlotGroup) => void;
}) {
  const [moving, setMoving] = useState<string | null>(null);
  const line = (group: SlotGroup | "Over", id: string | null, key: string) => {
    const p = id === null ? undefined : players.get(id);
    const options = p ? moveOptions(p.id, p.positions, team) : [];
    return (
      <li key={key} className="border-b border-rule py-0.5">
        <SideRow group={group} player={p} open="Open">
          {p && options.length > 0 ? (
            <button type="button" className={`${rowButton} ml-auto h-8! px-2.5`} disabled={readOnly} aria-expanded={moving === p.id}
                    aria-label={`Move ${p.name}`} onClick={() => setMoving(moving === p.id ? null : p.id)}>Move</button>
          ) : null}
        </SideRow>
        {p && moving === p.id ? (
          <div role="group" aria-label={`Move ${p.name} to`} className="flex flex-wrap items-center gap-1 pb-1 text-sm">
            <span className="min-w-[4.5rem] text-muted">Play at</span>
            {options.map((g) => (
              <button key={g} type="button" className={`${rowButton} px-3`} disabled={readOnly}
                      onClick={() => { onMove(p.id, g); setMoving(null); }}>{slotName(g)}</button>
            ))}
          </div>
        ) : null}
      </li>
    );
  };
  const slots = (bench: boolean) => team.slots.flatMap((s, i) =>
    ((s.group === "BENCH") === bench ? [line(s.group, s.playerId, `${i}`)] : []));
  const bench = slots(true);
  return (
    <section aria-label="My team" className={PANEL}>
      <h2 className={HEAD}>My team</h2>
      <ByeStrip loads={loads} />
      <div className={BODY}>
        <ol className="flex flex-col">{slots(false)}</ol>
        {bench.length > 0 ? <><InterchangeRule /><ol aria-label="Interchange" className="flex flex-col">{bench}</ol></> : null}
        {team.over.length > 0 ? <ol className="flex flex-col">{team.over.map((id) => line("Over", id, id))}</ol> : null}
      </div>
    </section>
  );
}
