"use client";

import {
  closestCenter, DndContext, type DragEndEvent, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor, useSensor,
  useSensors,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import Link from "@/components/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { ClubChip } from "@/components/club-swatch";
import { headBase, linkClass, ruled } from "@/components/fantasy-board";
import { ListRow, NewTag, PLAYER_CELL, RANK_CELL, TIGHT, useCoarsePointer } from "@/components/list/list-row";
import { ListToolbar, nextLimit, useAdpPlatform, useShowByes, useShowLimit } from "@/components/list/list-toolbar";
import { FirstTierRule, LIST_COLUMNS, TierRule } from "@/components/list/tier-rule";
import { PlayerSheet } from "@/components/list/player-sheet";
import { HOLD_TOLERANCE, LIFT_MS, useHold } from "@/components/list/use-hold";
import { usePreDraftList } from "@/components/list/use-pre-draft-list";
import { Notice } from "@/components/notice";
import { TopScrollbar } from "@/components/top-scrollbar";
import { ADP_PLATFORMS, adpOf } from "@/lib/adp";
import type { FantasyBoard } from "@/lib/api";
import { byeLabel, type Byes } from "@/lib/byes";
import { download } from "@/lib/download";
import { type FantasyParams, listHref, matchesSearch } from "@/lib/fantasy";
import { listCsv, listFileName } from "@/lib/list/csv";
import { importList, type ListSkipped } from "@/lib/list/csv-import";
import { marksOf, withMarks } from "@/lib/list/marks";
import { listLines } from "@/lib/list/ranks";
import { type ListSort, type ListSortKey, nextSort, SORT_LABELS, sortLines } from "@/lib/list/sort";
import { entryId, type ListEntry, type Mark } from "@/lib/list/types";
import { team } from "@/lib/teams";

const HEAD = `${ruled} ${headBase} px-2 text-muted`;
/** Shown under the toolbar while no platform has ADP for the season. */
const PLATFORM_NAMES = ADP_PLATFORMS.map((p) => p.label);
export const NO_ADP = `ADP shows once drafting opens on ${
  PLATFORM_NAMES.length > 1 ? `${PLATFORM_NAMES.slice(0, -1).join(", ")} or ${PLATFORM_NAMES.at(-1)}` : PLATFORM_NAMES[0]}.`;

/**
 * The pre-draft list: every player on the board in the user's own order, with their tier breaks. Drag a row (mouse,
 * press-and-hold on touch, or keyboard) or type a rank. Saved per season in this browser.
 */
// A tier break's id. Not crypto.randomUUID: that needs a secure context, and the dev server is often opened from a
// phone over plain http on the LAN.
let tierCount = 0;
const tierKey = () => `t-${Date.now().toString(36)}-${(tierCount++).toString(36)}`;

/** dnd-kit's edge scrolling, 1.5x its default (acceleration 10) so a long drag up or down the list moves on. */
const AUTO_SCROLL = { acceleration: 15, threshold: { x: 0.2, y: 0.2 } };

export function PreDraftList({ board, params, byes = {} }: {
  board: FantasyBoard; params: FantasyParams;
  /** Each club's byes to come; empty hides the Byes switch. */
  byes?: Byes;
}) {
  const { state, dispatch, ready, notice } = usePreDraftList(board.season, board.players);
  const [platform, setPlatform] = useAdpPlatform();
  const [limit, setLimit] = useShowLimit();
  const [showByes, setShowByes] = useShowByes();
  const coarse = useCoarsePointer();
  const [active, setActive] = useState<string | null>(null);
  // The player whose options are open (touch screens).
  const [options, setOptions] = useState<string | null>(null);
  const hold = useHold(setOptions);
  const [flash, setFlash] = useState<string | null>(null);
  // A view-only sort by a column (null = the list's own order).
  const [sort, setSort] = useState<ListSort>(null);
  // The last import's outcome, shown above the list until the next one.
  const [imported, setImported] = useState<{ fileName: string; matched: number; skipped: ListSkipped[] } | { error: string } | null>(null);
  const rowOf = useMemo(() => new Map(board.players.map((r) => [r.player_id, r])), [board.players]);
  const lines = useMemo(() => listLines(state.entries, rowOf), [state.entries, rowOf]);
  useEffect(() => {
    if (flash === null) return;
    const timer = window.setTimeout(() => setFlash(null), 2500); // the row-flash animation's length
    return () => window.clearTimeout(timer);
  }, [flash]);
  const filtered = params.position !== "ALL" || Boolean(params.q);
  // Sorted by a column: the players in that order, tier breaks dropped (they belong to the list's own order).
  const ordered = useMemo(() => (sort === null ? lines : sortLines(lines, sort, platform)), [lines, sort, platform]);
  // Filtered views hide tier breaks and players who don't match; drags reorder the visible players among themselves.
  const visible = useMemo(() => ordered.filter((l) => (l.kind === "tier" ? !filtered
    : (params.position === "ALL" || (l.row?.positions ?? []).includes(params.position)) && matchesSearch(l.entry.name, params.q))),
  [ordered, filtered, params.position, params.q]);
  // Only the first `limit` players are drawn (a search shows every match): every drawn row is a drag target, and
  // hundreds of them made the first grab slow. Tier breaks among them come along.
  const shownLines = useMemo(() => {
    if (limit === null || params.q) return visible;
    const out: typeof visible = [];
    let count = 0;
    for (const l of visible) {
      if (l.kind === "player" && count === limit) break;
      if (l.kind === "player") count += 1;
      out.push(l);
    }
    while (out.at(-1)?.kind === "tier") out.pop();
    return out;
  }, [visible, limit, params.q]);
  const ids = useMemo(() => shownLines.map((l) => (l.kind === "tier" ? l.key : l.entry.id)), [shownLines]);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    // A short press lifts the row, so a swipe still scrolls the page.
    useSensor(TouchSensor, { activationConstraint: { delay: LIFT_MS, tolerance: HOLD_TOLERANCE } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = ({ active: a, over }: DragEndEvent) => {
    setActive(null);
    if (over && a.id !== over.id) dispatch({ type: "move", activeId: String(a.id), overId: String(over.id) });
  };
  const visiblePlayers = visible.filter((l) => l.kind === "player").length;
  const toRank = useCallback((playerId: string, rank: number) => {
    dispatch({ type: "toRank", playerId, rank, onBoard: (id) => rowOf.has(id) });
    // A rank past the rows drawn would move him out of sight: draw enough rows to show where he went.
    if (limit !== null && !params.q && rank > limit) setLimit(nextLimit(rank));
    setFlash(playerId);
    // His pinned cell, not the row: a row wider than the screen would scroll the table sideways as well.
    requestAnimationFrame(() => document.querySelector(`[data-player="${CSS.escape(playerId)}"] th`)
      ?.scrollIntoView?.({ block: "center", behavior: "smooth" }));
  }, [dispatch, rowOf, limit, params.q, setLimit]);
  const onAddTier = useCallback((id: string) => dispatch({ type: "addTier", afterId: id, key: tierKey() }), [dispatch]);
  const onMark = useCallback((id: string, mark: Mark) => dispatch({ type: "mark", id, mark }), [dispatch]);
  const onRemove = useCallback((id: string) => dispatch({ type: "remove", id }), [dispatch]);
  const onSort = useCallback((key: ListSortKey) => setSort((s) => nextSort(s, key)), []);
  // Copies the sorted order (every player, whatever the filter) into the list; tier breaks go, as with Start from.
  const applySortedOrder = () => {
    if (sort === null) return;
    if (!window.confirm(`Replace your list's order with this one, by ${SORT_LABELS[sort.key]}? Tier breaks are cleared. You can undo this.`)) return;
    dispatch({ type: "import", entries: sortLines(lines, sort, platform).map((l) => l.entry), rows: board.players });
    setSort(null);
  };
  if (!ready) return <p className="text-sm text-muted">Loading your list…</p>;
  const lastSeason = board.season - 1;
  const nameOf = (id: string) => (state.entries.find((e) => entryId(e) === id) as { name?: string } | undefined)?.name ?? "Tier break";
  const players = lines.filter((l) => l.kind === "player").length;
  // Filtered views hide tier breaks, so the fixed "Tier 1" head goes with them.
  const hasTiers = !filtered && sort === null && lines.some((l) => l.kind === "tier");
  const noAdp = board.players.every((r) => ADP_PLATFORMS.every((p) => adpOf(r, p.id) === null));
  const option = state.entries.find((e) => e.kind === "player" && e.id === options) as Extract<ListEntry, { kind: "player" }> | undefined;
  const lifted = active === null ? undefined : rowOf.get(active);
  return (
    <div className="flex flex-col gap-3">
      {notice === "reset" ? <Notice title="Your saved list couldn't be read, so it was reset" >Start again from any order below.</Notice> : null}
      {notice === "unavailable" ? <p className="text-sm text-muted">This browser isn&apos;t saving, so your list will be lost when you leave.</p> : null}
      {state.added.length > 0 ? (
        <div className="flex items-center gap-2">
          <NewTag />
          <p className="text-sm">{state.added.length} new player{state.added.length === 1 ? "" : "s"} at the bottom</p>
        </div>
      ) : null}
      <ListToolbar params={params} limit={limit} onLimit={setLimit} players={visiblePlayers} rows={board.players} lastSeason={lastSeason} canUndo={state.past.length > 0}
                   platform={platform} onPlatform={setPlatform}
                   byes={Object.keys(byes).length > 0 ? showByes : undefined} onByes={setShowByes}
                   onUndo={() => dispatch({ type: "undo" })}
                   onReseed={(source) => {
                     if (window.confirm("Replace your list? This clears your order and tier breaks.")) {
                       dispatch({ type: "reseed", source, rows: board.players });
                     }
                   }}
                   onExport={() => download(listFileName(board.season), listCsv(lines))}
                   onImport={async (file) => {
                     const out = importList(await file.text(), board.players);
                     if (!out.ok) { setImported({ error: out.error }); return; }
                     if (!window.confirm(`Replace your list with the ${out.matched} players in ${file.name}? You can undo this.`)) return;
                     // A file without a mark column only sets the order: the marks stay.
                     const entries = out.hasMarks ? out.entries : withMarks(out.entries, marksOf(state.entries));
                     dispatch({ type: "import", entries, rows: board.players });
                     setImported({ fileName: file.name, matched: out.matched, skipped: out.skipped });
                   }} />
      {imported ? <ImportNote result={imported} onClose={() => setImported(null)} /> : null}
      {noAdp ? <p className="-mt-1 text-xs text-muted [word-spacing:0.08em]">{NO_ADP}</p> : null}
      {sort !== null ? (
        <p role="status" className="text-sm [word-spacing:0.08em]">
          {/* One string, so no space between the parts can be lost. */}
          {`Sorted by ${SORT_LABELS[sort.key]}, ${sort.dir === "desc" ? "highest" : "lowest"} first. Your list and its ranks `
            + "haven\u2019t changed; dragging and tier breaks are off while sorted \u00b7 "}
          <button type="button" className={`${linkClass} font-semibold`} onClick={() => setSort(null)}>Back to my order</button>
          {" "}&middot;{" "}
          <button type="button" className={`${linkClass} font-semibold`} onClick={applySortedOrder}>Use this order</button>
        </p>
      ) : null}
      <DndContext sensors={sensors} collisionDetection={closestCenter} autoScroll={AUTO_SCROLL}
                  onDragStart={({ active: a }) => setActive(String(a.id))} onDragCancel={() => setActive(null)}
                  onDragEnd={onDragEnd}
                  accessibility={{ announcements: {
                    onDragStart: ({ active: a }) => `Picked up ${nameOf(String(a.id))}.`,
                    onDragOver: ({ active: a, over }) => (over ? `${nameOf(String(a.id))} is over ${nameOf(String(over.id))}.` : undefined),
                    onDragEnd: ({ active: a, over }) => (over ? `${nameOf(String(a.id))} moved to ${nameOf(String(over.id))}'s place.` : `${nameOf(String(a.id))} dropped.`),
                    onDragCancel: ({ active: a }) => `Move cancelled. ${nameOf(String(a.id))} is back where it was.`,
                  } }}>
        <SortableContext items={ids} strategy={verticalListSortingStrategy} disabled={sort !== null}>
          {/* Bleeds to the screen edge on phones, as the Rankings board (the pinned name paints the strip to its left).
              Not `relative`: a positioned scroll box makes dnd-kit's touch drag scroll the page and overshoot. */}
          <TopScrollbar edge="-mx-4 sm:mx-0" className="-mx-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
            <table className="w-full border-separate border-spacing-0 text-sm" aria-describedby="list-how-to">
              <caption className="sr-only">Your {board.season} pre-draft list: {players} players in your order, with your tier breaks.</caption>
              <thead>
                <tr>
                  <th scope="col" className={`${HEAD} ${RANK_CELL} pl-0 text-right`}>Rank</th>
                  <th scope="col" className={`${HEAD} ${PLAYER_CELL} pl-7 text-left`}>Player</th>
                  {coarse ? null : <th scope="col" className={`${HEAD} px-0`}><span className="sr-only">Mark hot or cold, or add a tier break</span></th>}
                  <th scope="col" className={`${ruled} ${headBase} ${TIGHT} text-left text-muted`}>Pos</th>
                  <SortHead column="avg" label="Proj avg" sort={sort} onSort={onSort} tight />
                  <th scope="col" title="Place at each of his positions by projected average, whatever your order"
                      className={`${HEAD} text-left`}>Pos rank</th>
                  <SortHead column="games" label={"Games"} sort={sort} onSort={onSort} />
                  <SortHead column="total" label={"Total"} sort={sort} onSort={onSort} />
                  <SortHead column="vorp" label={"VORP"} sort={sort} onSort={onSort} />
                  <SortHead column="last" label={`${lastSeason} avg`} sort={sort} onSort={onSort} />
                  <SortHead column="adp" label="ADP" sort={sort} onSort={onSort}
                            title="Average draft position: lower is picked earlier">
                    <span className="font-normal normal-case">· {ADP_PLATFORMS.find((p) => p.id === platform)!.label}</span>
                  </SortHead>
                </tr>
              </thead>
              <tbody {...(coarse ? hold : {})}>
                {hasTiers ? <FirstTierRule /> : null}
                {shownLines.map((l) => (l.kind === "tier" ? (
                  <TierRule key={l.key} id={l.key} tier={l.tier} onRemove={() => dispatch({ type: "remove", id: l.key })} />
                ) : (
                  <ListRow key={l.entry.id} line={l} platform={platform} isNew={state.added.includes(l.entry.id)}
                           flash={flash === l.entry.id} onRank={toRank} lastSeason={lastSeason} coarse={coarse} fixed={sort !== null}
                           bye={showByes && l.row ? byeLabel(byes[l.row.team]) : null}
                           onAddTier={onAddTier} onMark={onMark} onOptions={setOptions} onRemove={onRemove} />
                )))}
                {visible.length === 0 ? (
                  <tr>
                    <td colSpan={LIST_COLUMNS} className="py-4 text-sm text-muted">
                      {params.q ? <>No players match &ldquo;{params.q}&rdquo; &middot;{" "}</> : <>No players here &middot;{" "}</>}
                      <Link href={listHref(params, { q: undefined, position: "ALL" })} scroll={false} className={linkClass}>
                        {params.q ? "Clear search" : "Show all players"}
                      </Link>
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </TopScrollbar>
          {shownLines.length < visible.length ? (
            <p className="text-sm text-muted [word-spacing:0.08em]">
              Showing the top {limit} of {visiblePlayers} players &middot;{" "}
              <button type="button" className={`${linkClass} font-semibold`} onClick={() => setLimit(nextLimit((limit ?? 0) + 1))}>
                Show more
              </button>
              {" "}&middot;{" "}
              <button type="button" className={`${linkClass} font-semibold`} onClick={() => setLimit(null)}>Show all</button>
            </p>
          ) : null}
        </SortableContext>
        {/* The lifted row: chip and name on the surface in a 1.5px ink ring (no shadow, never fluoro: it's the user's
            list, not the model). A tier break lifts as its caption. */}
        <DragOverlay>
          {active ? (
            <div className="flex h-9 pointer-coarse:h-12 w-[min(22rem,80vw)] cursor-grabbing items-center gap-2 bg-surface px-3 ring-[1.5px] ring-ink">
              {lifted ? <ClubChip club={team(lifted.team)} /> : null}
              <span className="text-sm font-semibold">{nameOf(active)}</span>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
      {option ? (
        <PlayerSheet key={option.id} name={option.name} club={rowOf.get(option.id)?.team} mark={option.mark}
                     onMark={(mark) => onMark(option.id, mark)} onAddTier={sort === null ? () => onAddTier(option.id) : undefined}
                     onClose={() => setOptions(null)} />
      ) : null}
      <p id="list-how-to" className="sr-only">Drag a row by its handle, or focus the handle and press Space, the arrow keys, then Space. Or type a rank.</p>
    </div>
  );
}

/** What the last import did: how many players it placed, and each row it skipped with the reason. */
function ImportNote({ result, onClose }: {
  result: { fileName: string; matched: number; skipped: ListSkipped[] } | { error: string }; onClose: () => void;
}) {
  const close = (
    <button type="button" onClick={onClose} className={`${linkClass} ml-2 text-sm font-semibold`}>Dismiss</button>
  );
  if ("error" in result) {
    return <p role="alert" className="text-sm [word-spacing:0.08em]">Couldn&apos;t import that file: {result.error}{close}</p>;
  }
  return (
    <div role="status" className="flex flex-col gap-1 text-sm [word-spacing:0.08em]">
      <p>
        Imported {result.matched} player{result.matched === 1 ? "" : "s"} from {result.fileName}
        {result.skipped.length > 0 ? `; ${result.skipped.length} row${result.skipped.length === 1 ? "" : "s"} skipped` : ""}.
        {close}
      </p>
      {result.skipped.length > 0 ? (
        <details className="text-muted">
          <summary className="cursor-pointer font-semibold">Skipped rows</summary>
          <ul className="mt-1 flex flex-col gap-0.5">
            {result.skipped.map((s) => (
              <li key={s.line}>Row {s.line}: {s.player || "(blank)"}, {s.reason}</li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

/** A sortable column head: a button (the list's own order is the default, so these sort the view, not the URL),
 * inked with ▼ / ▲ while it sorts; the board's sort heads in look. */
function SortHead({ column, label, sort, onSort, title, tight = false, children }: {
  column: ListSortKey; label: string; sort: ListSort; onSort: (key: ListSortKey) => void; title?: string;
  /** Two lines and little padding on phones, for the column that must show without scrolling. */
  tight?: boolean;
  children?: React.ReactNode;
}) {
  const active = sort?.key === column ? sort.dir : null;
  return (
    <th scope="col" title={title} aria-sort={active === null ? undefined : active === "desc" ? "descending" : "ascending"}
        className={`${ruled} ${headBase} ${tight ? TIGHT : "px-2"} text-right ${active ? "text-ink" : "text-muted"}`}>
      <button type="button" onClick={() => onSort(column)}
              className="inline-flex items-end justify-end gap-0.5 uppercase
                transition-colors duration-150 hover:text-ink
                focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
        <span className={tight ? "max-sm:w-min max-sm:text-right max-sm:whitespace-normal" : ""}>{label}{children ? <> {children}</> : null}</span>
        {active ? <span aria-hidden="true" className="pb-px text-[0.625rem]">{active === "desc" ? "▼" : "▲"}</span> : null}
      </button>
    </th>
  );
}

