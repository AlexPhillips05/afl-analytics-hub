"use client";

import { useMemo, useState, useSyncExternalStore } from "react";

import { ChevronIcon, SideBySideIcon, StackedIcon } from "@/components/icons";
import Link from "@/components/link";
import { button, solid, viewButton } from "@/components/mock/buttons";
import { MockResults } from "@/components/mock/mock-results";
import { PickBoard } from "@/components/mock/pick-board";
import { PlayerList } from "@/components/mock/player-list";
import { RoomBand } from "@/components/mock/room-band";
import { HEAD, HistoryPanel, NeedsLine, QueuePanel, TeamPanel } from "@/components/mock/side-panels";
import { useDraftSounds } from "@/components/mock/use-draft-sounds";
import { useMockDraft } from "@/components/mock/use-mock-draft";
import { SEGMENT, segmentState } from "@/components/segmented";
import type { FantasyBoard } from "@/lib/api";
import type { Byes } from "@/lib/byes";
import { leagueFrom } from "@/lib/draft/pool";
import { readList } from "@/lib/list/storage";
import { byeLoads } from "@/lib/mock/byes";
import { isUsersPick, pick, skipToUser, undo } from "@/lib/mock/engine";
import { moveTo } from "@/lib/mock/pins";
import { hush, play } from "@/lib/mock/sound";
import { teamPicks } from "@/lib/mock/order";
import { newDraft } from "@/lib/mock/start";
import { isFinished } from "@/lib/mock/types";
import { mockView, positionValue } from "@/lib/mock/view";
import { SITE_NAME } from "@/lib/site";

const WIDE = "(min-width: 1024px)";
const watchWide = (heard: () => void) => {
  const media = window.matchMedia(WIDE);
  media.addEventListener("change", heard);
  return () => media.removeEventListener("change", heard);
};
/** The site's disclosure motion (the record strip's Bookmakers group). */
const SLIDE = "duration-300 ease-out-quart motion-reduce:transition-none";
const LAYOUTS = [
  { id: "side", label: "Side by side", Icon: SideBySideIcon }, { id: "top", label: "Board on top", Icon: StackedIcon },
] as const;
type Tab = "players" | "board" | "queue" | "history" | "team";
const TABS: { id: Tab; label: string }[] = [
  { id: "players", label: "Players" }, { id: "board", label: "Board" }, { id: "queue", label: "Queue" },
  { id: "history", label: "History" }, { id: "team", label: "My team" },
];

const NO_BYES: Byes = {};

/** The draft room: the saved draft for the board's season, run and shown in this tab. */
export function DraftRoom({ board, byes = NO_BYES }: {
  board: FantasyBoard;
  /** Each club's byes to come. */
  byes?: Byes;
}) {
  const room = useMockDraft(board.season);
  const { draft, engine, setup, change } = room;
  const wide = useSyncExternalStore(watchWide, () => window.matchMedia(WIDE).matches, () => true);
  const [tab, setTab] = useState<Tab>("players");
  const [closed, setClosed] = useState(false);       // the player list, leaving just the board
  const league = draft === null ? null : draft.league;      // the same object all draft
  const value = useMemo(() => (league === null ? null : positionValue(board, league)), [board, league]);
  const view = useMemo(() => (draft === null || value === null ? null : mockView(board, draft, value)), [board, draft, value]);
  const listOrder = useMemo(() => {
    const list = room.loaded ? readList(board.season).list : null;
    return list ? list.entries.flatMap((e) => (e.kind === "player" ? [e.id] : [])) : null;
  }, [room.loaded, board.season]);
  const loads = useMemo(() => {
    if (draft === null) return [];
    const of = new Map(draft.market.map((p) => [p.id, p]));
    return byeLoads(teamPicks(draft.picks, draft.userTeam, draft.league.leagueSize).map((id) => of.get(id)!), leagueFrom(draft.league), byes);
  }, [draft, byes]);
  const averages = useMemo(() => new Map(board.players.map((p) => [p.player_id, p.expected_season_avg])), [board]);

  useDraftSounds(draft === null || !room.owned ? null : {
    id: draft.id, picks: draft.picks.length, starting: room.starting, paused: room.paused, yours: isUsersPick(draft), over: isFinished(draft),
    secondsLeft: room.secondsLeft,
  }, setup?.sound !== false);

  if (!room.loaded) return <main className="p-6 text-sm text-muted">Loading your draft…</main>;
  if (!draft || !engine || !setup || !view) {
    return (
      <main className="flex flex-col items-start gap-3 p-6">
        <h1 className="cond text-2xl">No draft to show</h1>
        <p className="text-sm">Set up a mock draft first; it opens here.</p>
        <Link href="/fantasy/mock-draft" className={solid}>Set up a draft</Link>
      </main>
    );
  }

  const readOnly = !room.owned, over = isFinished(draft);
  const act = (next: typeof draft) => {
    if (!readOnly && next !== draft) change(next);
  };
  const canDraft = isUsersPick(draft) && !room.starting;
  const onDraft = (id: string) => {
    if (!canDraft) return;
    room.setPaused(false);                      // picking is as good as pressing Resume
    act(pick(draft, id));
  };
  const onQueue = (id: string) => act({
    ...draft, queue: draft.queue.includes(id) ? draft.queue.filter((q) => q !== id) : [...draft.queue, id],
  });
  const again = () => {
    room.restart(newDraft({
      season: draft.season, rows: board.players, seed: Math.floor(Math.random() * 2 ** 31), now: new Date(),
      setup: { ...setup, league: draft.league, order: draft.order, timer: draft.timer,
        position: setup.position === "random" ? "random" : draft.userTeam + 1 },
    }));
  };

  const players = (
    <PlayerList draft={draft} view={view} listOrder={listOrder} canDraft={canDraft} readOnly={readOnly}
                startSort={setup.sort} byes={byes} loads={loads} showByes={setup.byes === true} onShowByes={(on) => room.setSetup({ ...setup, byes: on })}
                onDraft={onDraft} onQueue={onQueue} />
  );
  const boardPanel = <PickBoard draft={draft} positions={view.positions} numbers={setup.numbers} />;
  // Board on top has no tabs: Queue and History share a column, their names its heading.
  const queueCount = draft.queue.length > 0 ? ` (${draft.queue.length})` : "";
  const head = wide && setup.layout === "top" ? (
    <div role="group" aria-label="Show" className={`${HEAD} flex gap-4`}>
      {(["queue", "history"] as const).map((id) => (
        <button key={id} type="button" aria-pressed={(tab === "history") === (id === "history")} onClick={() => setTab(id)}
                className="cond cursor-pointer text-muted transition-colors duration-150 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus aria-pressed:text-ink aria-pressed:underline aria-pressed:decoration-2 aria-pressed:underline-offset-4">
          {id === "queue" ? `Queue${queueCount}` : "History"}
        </button>
      ))}
    </div>
  ) : undefined;
  const history = <HistoryPanel draft={draft} players={engine.players} numbers={setup.numbers} head={head} />;
  const queue = <QueuePanel head={head} draft={draft} players={engine.players} positions={view.positions} canDraft={canDraft} readOnly={readOnly}
                            onDraft={onDraft} onChange={(q) => act({ ...draft, queue: q })} />;
  const team = <TeamPanel team={view.team} loads={loads} players={engine.players} readOnly={readOnly}
                          onMove={(id, group) => act(moveTo(draft, id, group, view.team))} />;
  const tabs = (shown: Tab[], now: Tab) => (
    <div role="group" aria-label="Show" className="flex flex-wrap">
      {TABS.filter((t) => shown.includes(t.id)).map((t) => (
        <button key={t.id} type="button" aria-pressed={now === t.id} onClick={() => setTab(t.id)}
                className={`${SEGMENT} max-sm:px-1.5! max-sm:text-[0.8125rem]! ${segmentState(now === t.id)}`}>
          {t.label}{t.id === "queue" ? queueCount : ""}
        </button>
      ))}
    </div>
  );
  /** At the list's corner: which layout, and the arrow that shuts and opens the list. */
  const corner = (turn: string, height: string) => (
    <div className="absolute top-0 right-0 flex gap-2 bg-ground">
      <div role="group" aria-label="Layout" className={`flex transition-[visibility] ${SLIDE} ${closed ? "invisible" : ""}`}>
        {LAYOUTS.map(({ id, label, Icon }) => (
          <button key={id} type="button" aria-pressed={setup.layout === id} aria-label={label} title={label}
                  onClick={() => room.setSetup({ ...setup, layout: id })}
                  className={`${viewButton} ${height} w-9 justify-center px-0! ${setup.layout === id ? "bg-ink text-ground" : ""}`}><Icon /></button>
        ))}
      </div>
      <button type="button" aria-expanded={!closed} aria-label={closed ? "Show players" : "Hide players"}
              title={closed ? "Show players" : "Hide players"} onClick={() => setClosed(!closed)}
              className={`${viewButton} ${height} w-9 justify-center px-0!`}>
        <ChevronIcon className={`transition-transform ${SLIDE} ${turn}`} />
      </button>
    </div>
  );
  const panels = { players, board: boardPanel, queue, history, team };
  // Side by side, the board is always there: its tab (chosen on a narrow window) means the players.
  const left = tab === "board" ? "players" : tab;
  const column = "relative flex min-h-0 flex-col gap-2 overflow-auto";

  return (
    <main className="flex h-dvh flex-col">
      <RoomBand draft={draft} setup={setup} paused={room.paused} readOnly={readOnly} secondsLeft={room.secondsLeft} starting={room.starting}
                onPause={() => {
                  hush();
                  room.setPaused(!room.paused);
                }} onSkip={() => {
                  hush();
                  room.begin();                 // no need to wait for the siren
                  act(skipToUser(draft, engine));
                }}
                onUndo={() => act(undo(draft))} onSetup={room.setSetup}
                onSound={() => {
                  const sound = setup.sound === false;
                  room.setSetup({ ...setup, sound });
                  if (sound) play("turn");      // so switching it on is heard
                }} />
      {readOnly ? (
        <p role="status" className="flex flex-wrap items-center gap-3 border-b border-rule px-4 py-2 text-sm">
          This draft is open in another tab. <button type="button" className={button} onClick={room.takeOver}>Use this tab</button>
        </p>
      ) : null}
      {!room.saved ? (
        <p role="status" className="border-b border-rule px-4 py-2 text-sm">
          Your browser couldn&apos;t save the last pick, so it will be lost if this tab closes.
        </p>
      ) : null}
      {over ? (
        <div className="relative min-h-0 overflow-auto">
          <MockResults key={draft.id} draft={draft} view={view} averages={averages} byes={byes} numbers={setup.numbers} readOnly={readOnly} onAgain={again} />
          <div className="p-4">{boardPanel}</div>
          {/* The room has no site footer. A new tab, so the results stay open. */}
          <p className="px-4 pt-2 pb-6 text-xs leading-5 text-muted">
            Enjoyed the mock draft? {SITE_NAME} is a free hobby project.{" "}
            <a href="/about/support" target="_blank" aria-label="Support the site (opens in a new tab)"
               className="font-semibold text-ink underline">Support the site</a>
          </p>
        </div>
      ) : (
        <>
          <div className="px-4 py-2"><NeedsLine team={view.team} /></div>
          {!wide ? (
            <div className={`${column} grow px-4 pb-4`}>{tabs(["players", "board", "queue", "history", "team"], tab)}{panels[tab]}</div>
          ) : setup.layout === "side" ? (
            <div className="flex min-h-0 grow gap-4 px-4 pb-4">
              {/* Slides shut to its arrow, the board taking the room. */}
              <div className={`relative shrink-0 overflow-hidden transition-[width] ${SLIDE} ${closed ? "w-9" : "w-[31rem]"}`}>
                <div inert={closed} className={`${column} h-full w-[31rem] transition-[opacity,visibility] ${SLIDE} ${closed ? "invisible opacity-0" : ""}`}>
                  {tabs(["players", "queue", "history", "team"], left)}{panels[left]}
                </div>
                {corner(closed ? "-rotate-90" : "rotate-90", "h-10")}
              </div>
              <div className="flex min-w-0 grow flex-col">{boardPanel}</div>
            </div>
          ) : (
            <div className="flex min-h-0 grow flex-col gap-5 px-4 pb-4">
              <div className="flex min-h-0 flex-1 flex-col">{boardPanel}</div>
              <div className={`relative shrink-0 overflow-hidden transition-[height] ${SLIDE} ${closed ? "h-8" : "h-[calc(50%-0.625rem)]"}`}>
                <div inert={closed} className={`grid h-full grid-cols-[2fr_1fr_1fr] grid-rows-[minmax(0,1fr)] gap-6 transition-[opacity,visibility] ${SLIDE} ${closed ? "invisible opacity-0" : ""}`}>
                  {players}<div className={column}>{tab === "history" ? history : queue}</div><div className={column}>{team}</div>
                </div>
                {corner(closed ? "rotate-180" : "", "h-8")}
              </div>
            </div>
          )}
        </>
      )}
    </main>
  );
}
