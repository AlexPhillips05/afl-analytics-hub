"use client";

import { type Dispatch, useState } from "react";

import type { FantasyPlayerRow } from "@/lib/api";
import type { DraftAction } from "@/lib/draft/state";
import { type BestAvailable, type DraftTeam, eligibleGroups } from "@/lib/draft/team";
import type { SlotGroup } from "@/lib/draft/types";
import { DRAFT_POSITIONS } from "@/lib/draft/vorp";
import { team as clubFor } from "@/lib/teams";
import { FantasyPositionTags } from "@/components/fantasy-position-tags";

const small = "inline-flex h-8 items-center text-sm font-semibold text-muted underline transition-colors duration-150 "
  + "hover:text-ink focus-visible:outline-2 "
  + "focus-visible:outline-offset-2 focus-visible:outline-focus";

/**
 * My team: one team's slots by position then bench, each filled slot with its player (pinned ones marked), each open
 * slot with the best available player for it; a player can be moved to any slot his positions allow. Desktop: a
 * sticky panel beside the board; phones: a strip that opens the panel below it.
 */
export function DraftMyTeam({ team, best, rows, offBoard, dispatch }: {
  team: DraftTeam; best: BestAvailable; rows: Map<string, FantasyPlayerRow>;
  offBoard: { playerId: string; name?: string }[]; dispatch: Dispatch<DraftAction>;
}) {
  const [open, setOpen] = useState(false);
  const [moving, setMoving] = useState<string | null>(null);
  const name = (id: string | null) => (id ? rows.get(id)?.name ?? "Unknown player" : "");
  const needs = [...DRAFT_POSITIONS, "FLEX" as const].filter((p) => team.needs[p] > 0);
  const benchText = team.benchOpen > 0 ? ` · INT ${team.benchOpen}` : "";
  const needsText = `Needs ${needs.join(" ") || "no starters"}${benchText}`;
  const slotOf = (id: string) => team.slots.find((s) => s.playerId === id);
  const label = (g: SlotGroup) => (g === "BENCH" ? "INT" : g);

  /** The group's slots other than the mover's own (a mover is never moved into, or swapped with, himself). */
  const othersIn = (id: string, group: SlotGroup) => team.slots.filter((s) => s.group === group && s.playerId !== id);

  function moveTo(id: string, group: SlotGroup) {
    const others = othersIn(id, group);
    if (others.some((s) => s.playerId === null || !s.pinned)) {
      dispatch({ type: "pin", playerId: id, group });
      setMoving(null);
    } else {
      // Every other slot in the group holds a pinned player: swap with the first (the options list each one, below).
      swap(id, group, others[0].playerId!);
    }
  }
  function swap(id: string, group: SlotGroup, occupant: string) {
    const from = slotOf(id)?.group;
    const fits = from !== undefined && eligibleGroups(rows.get(occupant)?.positions ?? []).includes(from);
    dispatch({ type: "pin", playerId: id, group, swap: { playerId: occupant, group: fits ? from : undefined } });
    setMoving(null);
  }

  const options = (id: string) => eligibleGroups(rows.get(id)?.positions ?? []).flatMap((g) => {
    if (slotOf(id)?.group === g) {
      // His own group is no move, but an unpinned player can be pinned where he already is.
      return slotOf(id)?.pinned ? [] : [{
        key: `here-${g}`, text: `Pin here (${label(g)})`,
        go: () => {
          dispatch({ type: "pin", playerId: id, group: g });
          setMoving(null);
        },
      }];
    }
    const others = othersIn(id, g);
    if (others.length === 0) return [];
    const allPinned = others.every((s) => s.playerId !== null && s.pinned);
    return allPinned
      ? others.map((s) => ({
        key: `${g}-${s.playerId}`, text: `${label(g)} (swap with ${name(s.playerId)})`,
        go: () => swap(id, g, s.playerId!),
      }))
      : [{ key: g, text: label(g), go: () => moveTo(id, g) }];
  });

  const slotItem = (s: DraftTeam["slots"][number], i: number) => {
    // The best available shows once per group, beside its first open slot (the rest just say Open).
    const firstOpen = s.playerId === null
      && team.slots.findIndex((t) => t.group === s.group && t.playerId === null) === i;
    const bestId = firstOpen
      ? (s.group === "BENCH" ? best.bench : best.byPosition[s.group]) ?? null : null;
    const row = s.playerId ? rows.get(s.playerId) : undefined;
    return (
      <li key={i} aria-label={`${label(s.group)} slot: ${s.playerId ? name(s.playerId) : "open"}`}
          className="flex flex-col gap-1 border-b border-rule py-1.5">
        <div className="flex items-baseline gap-2 text-sm">
          {/* Starters wear their slot's position chip; bench players keep their own positions. */}
          <span className="flex w-[4.5rem] shrink-0">
            <FantasyPositionTags positions={s.group === "BENCH" ? (row?.positions ?? []) : [s.group]} />
          </span>
          {row ? (
            <>
              <span className="font-semibold">{row.name}</span>
              <span className="text-xs text-muted">{clubFor(row.team).code}{s.pinned ? " · pinned" : ""}</span>
              <span className="ml-auto flex gap-2">
                <button type="button" className={small} aria-label={`Move ${row.name}`}
                        onClick={() => setMoving(moving === row.player_id ? null : row.player_id)}>Move</button>
                <button type="button" className={small} aria-label={`Remove ${row.name} from my team`}
                        onClick={() => dispatch({ type: "unmark", playerId: row.player_id })}>Remove</button>
                {s.pinned ? (
                  <button type="button" className={small}
                          onClick={() => dispatch({ type: "unpin", playerId: row.player_id })}>Unpin</button>
                ) : null}
              </span>
            </>
          ) : (
            <span className="text-muted">
              Open{bestId ? <> · best: <span className="text-ink">{name(bestId)}</span></> : null}
            </span>
          )}
        </div>
        {row && moving === row.player_id ? (
          <div role="group" aria-label={`Move ${row.name} to`} className="flex flex-wrap gap-1 pl-20">
            {options(row.player_id).map((o) => (
              <button key={o.key} type="button" onClick={o.go}
                      className={"h-9 px-2 text-sm font-semibold ring-[1.5px] ring-rule-strong ring-inset "
                        + "transition-colors duration-150 hover:bg-ink hover:text-ground focus-visible:outline-2 "
                        + "focus-visible:outline-offset-2 focus-visible:outline-focus"}>
                {o.text}
              </button>
            ))}
          </div>
        ) : null}
      </li>
    );
  };
  const starters = team.slots.flatMap((s, i) => (s.group === "BENCH" ? [] : [slotItem(s, i)]));
  const bench = team.slots.flatMap((s, i) => (s.group === "BENCH" ? [slotItem(s, i)] : []));

  const panel = (
    <div className="flex flex-col">
      <ol className="flex flex-col">{starters}</ol>
      {bench.length > 0 ? (
        <>
          {/* The interchange bench under a heavy rule, as the board's tier rules. */}
          <p aria-hidden="true" className="relative mt-2 h-6">
            <span className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 bg-rule-strong" />
            <span className="cond relative bg-ground pr-3 text-[0.8125rem] leading-6 tracking-[0.08em] text-ink">INT</span>
          </p>
          <ol aria-label="Interchange" className="flex flex-col">{bench}</ol>
        </>
      ) : null}
      <ol className="flex flex-col">
      {team.over.map((id) => (
        <li key={id} aria-label={`Over: ${name(id)}`} className="py-1.5 text-sm">
          <span className="cond mr-2 text-muted">Over</span>{name(id)}
          <span className="text-xs text-muted"> · more players than your league&apos;s slots</span>
        </li>
      ))}
      </ol>
    </div>
  );

  return (
    // Under a heavy rule, as the player panel's blocks. From 1440px a sticky column beside the board; below that a
    // strip above it (count and needs on one line) whose Show opens the slots.
    <aside aria-label="My team" className={"flex flex-col gap-2 border-t-[3px] border-rule-strong pt-2 min-[90rem]:sticky "
                + "min-[90rem]:top-4 min-[90rem]:max-h-[calc(100vh-2rem)] min-[90rem]:overflow-y-auto"}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="cond text-lg">My team</h2>
        <span className="text-sm text-muted">{team.filled} of {team.size}</span>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
                className={"ml-auto inline-flex h-10 items-center text-sm font-semibold text-muted underline "
                  + "transition-colors duration-150 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 "
                  + "focus-visible:outline-focus min-[90rem]:hidden"}>
          {open ? "Hide" : "Show"}
        </button>
        <span className="basis-full text-sm">{needsText}</span>
      </div>
      {offBoard.length > 0 ? (
        <div className="text-sm text-muted">
          <p className="cond text-xs">Not on the board</p>
          <ul>
            {offBoard.map((o) => (
              <li key={o.playerId} className="flex items-baseline gap-2">
                {o.name ?? "Unknown player"}
                <button type="button" className={small} aria-label={`Remove ${o.name ?? "Unknown player"} from my team`}
                        onClick={() => dispatch({ type: "unmark", playerId: o.playerId })}>Remove</button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className={`${open ? "block" : "hidden"} min-[90rem]:block`}>{panel}</div>
    </aside>
  );
}
