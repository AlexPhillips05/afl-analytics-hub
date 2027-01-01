"use client";

import { useEffect, useMemo, useState } from "react";

import { type BoardDraft, FantasyBoardTable, FantasyKey } from "@/components/fantasy-board";
import type { PanelDetail } from "@/components/fantasy-player-panel";
import { DraftImport } from "@/components/draft/draft-import";
import { DraftMyTeam } from "@/components/draft/draft-my-team";
import { DraftSourceChooser } from "@/components/draft/draft-source-chooser";
import { DraftBar, DRAFT_ACTION } from "@/components/draft/draft-bar";
import { ImportIcon } from "@/components/icons";
import { ICON_ACTION } from "@/components/segmented";
import { useDraft } from "@/components/draft/use-draft";
import type { FantasyBoard, FantasyPlayerRow } from "@/lib/api";
import type { Byes } from "@/lib/byes";
import { download } from "@/lib/download";
import { boardLines, exportCsv, exportFileName } from "@/lib/draft/csv-export";
import { buildPool, type DraftPool, leagueFrom } from "@/lib/draft/pool";
import { type BestAvailable, bestAvailable, bestByOrder, bestTags, type DraftTeam, placeTeam } from "@/lib/draft/team";
import type { DraftState } from "@/lib/draft/types";
import { boardGroups, type BoardGroup, type FantasyParams, listHref, matchesSearch, mergeTaken, sortRows } from "@/lib/fantasy";
import { marksOf } from "@/lib/list/marks";
import { listGroups, orderedPlayers } from "@/lib/list/ranks";
import { readList } from "@/lib/list/storage";
import type { PreDraftList } from "@/lib/list/types";

export type DraftView = {
  pool: DraftPool; team: DraftTeam; best: BestAvailable; shown: FantasyPlayerRow[]; sort: "avg" | "total" | "vorp" | "last";
  /** Set when My list is in use: the board's own order and tiers. */
  groups?: BoardGroup[];
};

/** Everything the draft board shows, from the whole board, the page settings and the draft state. Pure. */
export function draftView(board: FantasyBoard, params: FantasyParams, state: DraftState,
  list: PreDraftList | null = null): DraftView {
  const league = leagueFrom(params);
  const pool = buildPool({
    players: board.players, remainingRounds: board.remaining_rounds, league, state, basis: params.basis,
  });
  const rowOf = new Map(board.players.map((r) => [r.player_id, r]));
  const team = placeTeam(state.picks.filter((p) => p.kind === "drafted" && rowOf.has(p.player_id)).map((p) => ({
    playerId: p.player_id, positions: rowOf.get(p.player_id)!.positions, pin: p.pin,
  })), league);
  const available = pool.rows.filter((r) => pool.status.get(r.player_id) === "available");
  const showStatus = (r: FantasyPlayerRow) => {
    const s = pool.status.get(r.player_id);
    return s === "available" || (s === "taken" && state.settings.showTaken);
  };
  if (state.settings.source === "list" && list !== null) {
    const poolRow = new Map(pool.rows.map((r) => [r.player_id, r]));
    const inList = orderedPlayers(list.entries, poolRow);
    const listed = new Set(inList.map((r) => r.player_id));
    // Players on the board but not in the saved list (new since it was saved) follow, in model-average order.
    const extra = sortRows(pool.rows.filter((r) => !listed.has(r.player_id)), "avg");
    const ordered = [...inList, ...extra];
    const isAvailable = (r: FantasyPlayerRow) => pool.status.get(r.player_id) === "available";
    const best = bestByOrder(ordered.filter(isAvailable), team);
    const shown = ordered.filter(showStatus)
      .filter((r) => params.position === "ALL" || r.positions.includes(params.position));
    const shownRow = new Map(shown.map((r) => [r.player_id, r]));
    const groups = listGroups(list.entries, shownRow);
    const extraShown = extra.filter((r) => shownRow.has(r.player_id));
    if (extraShown.length > 0) {
      groups.push({ label: "Not in your list", rows: extraShown, start: groups.reduce((n, g) => n + g.rows.length, 0) });
    }
    return { pool, team, best, shown, sort: "vorp", groups };
  }
  const best = bestAvailable(available, pool.replacement, team);
  const shown = pool.rows.filter(showStatus)
    .filter((r) => params.position === "ALL" || r.positions.includes(params.position));
  // Draft mode sorts by average, total or VORP only (games and next-game chance stay outside it).
  const sort = params.sort === "avg" || params.sort === "total" || params.sort === "last" ? params.sort : "vorp";
  return { pool, team, best, shown, sort };
}

/** The draft board as a CSV: the rows shown (position filter, search, taken when shown), with a status column. */
export function draftExport(view: DraftView, params: FantasyParams, board: FantasyBoard, state: DraftState) {
  const taken = view.shown.filter((r) => view.pool.status.get(r.player_id) === "taken");
  const available = view.groups
    ? view.groups.flatMap((g) => g.rows).filter((r) => view.pool.status.get(r.player_id) === "available")
    : sortRows(view.shown.filter((r) => view.pool.status.get(r.player_id) === "available"), view.sort);
  const groups = view.groups ?? mergeTaken(boardGroups(available, view.sort), taken, view.sort);
  const rankOf = new Map(available.map((r, i) => [r.player_id, i + 1]));
  const lines = boardLines(groups, rankOf)
    .filter((l) => !params.q || matchesSearch(l.row.name, params.q))
    .map((l) => ({ ...l, status: view.pool.status.get(l.row.player_id) ?? "available" }));
  const yours = state.settings.source === "yours" && state.rankings !== null;
  return { name: exportFileName({ season: board.season, round: board.round, yours }), csv: exportCsv(lines) };
}

/**
 * Draft mode's board: the whole season pool in the browser. Taken and Draft buttons on every row; VORP, tiers and the
 * best player for each open slot recompute on every change; marks saved per season in this browser.
 */
export function DraftBoard({ board, params, detail, byes }: {
  board: FantasyBoard; params: FantasyParams; detail?: PanelDetail; byes?: Byes;
}) {
  const { state, dispatch, ready, notice } = useDraft(board.season);
  const [importing, setImporting] = useState(false);
  const candidates = useMemo(
    () => board.players.map(({ player_id, name, team }) => ({ player_id, name, team })), [board.players]);
  const [list, setList] = useState<PreDraftList | null>(null);
  const [listLoaded, setListLoaded] = useState(false);
  const [listGone, setListGone] = useState(false);
  useEffect(() => {
    setList(readList(board.season).list); // eslint-disable-line react-hooks/set-state-in-effect -- localStorage exists only after mount
    setListLoaded(true);
  }, [board.season]);
  // A draft saved on My list whose list has since been deleted goes back to the model.
  useEffect(() => {
    if (ready && listLoaded && list === null && state.settings.source === "list") {
      dispatch({ type: "settings", settings: { source: "model" } });
      setListGone(true); // eslint-disable-line react-hooks/set-state-in-effect -- reacting to the loaded list
    }
  }, [ready, listLoaded, list, state.settings.source, dispatch]);
  const view = useMemo(() => draftView(board, params, state, list), [board, params, state, list]);
  const rows = useMemo(() => new Map(board.players.map((r) => [r.player_id, r])), [board.players]);
  const offBoard = useMemo(() => view.pool.offBoard.map((playerId) => (
    { playerId, name: state.picks.find((p) => p.player_id === playerId)?.name }
  )), [view.pool.offBoard, state.picks]);
  const boardDraft: BoardDraft = {
    taken: new Set(view.shown.filter((r) => view.pool.status.get(r.player_id) === "taken").map((r) => r.player_id)),
    tags: bestTags(view.best),
    marks: view.groups && list !== null ? marksOf(list.entries) : undefined,
    actions: (row) => view.pool.status.get(row.player_id) === "taken" ? (
      <button type="button" className={ROW_BUTTON} aria-label={`Undo taken: ${row.name}`}
              onClick={() => dispatch({ type: "unmark", playerId: row.player_id })}>Undo</button>
    ) : (
      <span className="flex shrink-0 gap-1">
        <button type="button" className={ROW_BUTTON} aria-label={`Taken: ${row.name}`}
                onClick={() => dispatch({ type: "mark", playerId: row.player_id, kind: "taken", name: row.name })}>Taken</button>
        <button type="button" className={ROW_BUTTON} aria-label={`Draft: ${row.name}`}
                onClick={() => dispatch({ type: "mark", playerId: row.player_id, kind: "drafted", name: row.name })}>Draft</button>
      </span>
    ),
  };
  // Until the saved draft loads, hold the page quiet rather than flash the unmarked board.
  if (!ready) return <p className="text-sm text-muted">Loading your draft…</p>;
  return (
    <div className="flex flex-col gap-3">
      {ready && !state.chosen && !importing ? (
        <DraftSourceChooser hasList={list !== null} listUrl={listHref(params)} onList={() => dispatch({ type: "choose", source: "list" })}
                            hasSaved={state.rankings !== null} savedName={state.rankings?.fileName}
                            onModel={() => dispatch({ type: "choose", source: "model" })}
                            onSaved={() => dispatch({ type: "choose", source: "yours" })}
                            onImport={() => setImporting(true)} />
      ) : null}
      {importing ? (
        <DraftImport players={candidates} remainingRounds={board.remaining_rounds}
                     onDone={(r) => {
                       dispatch({ type: "rankings", rankings: r });
                       dispatch({ type: "choose", source: "yours" });
                       setImporting(false);
                     }}
                     onCancel={() => setImporting(false)} />
      ) : null}
      <DraftBar state={state} dispatch={dispatch} notice={notice} hasList={list !== null}
                extra={(
                  <div className="flex items-end gap-1">
                    {/* Under My list the way back to the list sits beside the Rankings choice it belongs to. */}
                    {view.groups ? (
                      <a href={listHref(params)} className={DRAFT_ACTION}>Edit list</a>
                    ) : null}
                    {state.rankings ? (
                      <>
                        <span className="self-center text-sm text-muted">{state.rankings.fileName}</span>
                        <button type="button" className={DRAFT_ACTION} onClick={() => setImporting(true)}>Replace</button>
                        <button type="button" className={DRAFT_ACTION}
                                onClick={() => dispatch({ type: "rankings", rankings: null })}>Remove</button>
                      </>
                    ) : (
                      <button type="button" className={ICON_ACTION} aria-label="Import CSV" title="Import CSV"
                              onClick={() => setImporting(true)}><ImportIcon /></button>
                    )}
                  </div>
                )}
                takenCount={state.picks.filter((p) => p.kind === "taken").length}
                onExport={() => { const f = draftExport(view, params, board, state); download(f.name, f.csv); }} />
      {/* My team beside the board from 1440px (sticky), above it below that as a strip. */}
      <div className={"flex flex-col gap-4 min-[90rem]:grid min-[90rem]:grid-cols-[minmax(0,1fr)_17rem] "
        + "min-[90rem]:items-start min-[90rem]:gap-6"}>
        <div className="order-2 flex min-w-0 flex-col gap-3 min-[90rem]:order-1">
          <FantasyKey board={board} />
          {listGone ? (
            <p role="status" className="text-sm text-muted">
              Your pre-draft list is gone, so the board is back on the model.
            </p>
          ) : null}
          <FantasyBoardTable board={board} rows={view.shown} params={{ ...params, sort: view.sort }}
                             detail={detail} draft={boardDraft} groups={view.groups} byes={byes} />
        </div>
        <div className="order-1 min-[90rem]:order-2">
          <DraftMyTeam team={view.team} best={view.best} offBoard={offBoard} dispatch={dispatch}
                       rows={rows} />
        </div>
      </div>
    </div>
  );
}

// Below 1024px: 36x60px thumb targets on the row's second line; from 1024px a 28px pair at the row's start.
// 24px tall: the WCAG minimum target, sized to sit with the 20px club chip and the 14px name.
const ROW_BUTTON = "flex h-6 shrink-0 items-center justify-center px-1.5 text-[0.8125rem] font-semibold "
  + "ring-[1.5px] ring-rule-strong ring-inset "
  + "transition-colors duration-150 hover:bg-ink hover:text-ground focus-visible:outline-2 "
  + "focus-visible:outline-offset-2 focus-visible:outline-focus";
