"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { AddPlayer } from "@/components/classic/add-player";
import { Asked } from "@/components/classic/asked";
import { BUILD_AROUND, BuildAround } from "@/components/classic/build-around";
import { PANEL_BUTTON, TEXT_BUTTON } from "@/components/classic/buttons";
import { Ground } from "@/components/classic/ground";
import { ImprovePanel } from "@/components/classic/improve-panel";
import { FOCUS_HOME, KeepFocus } from "@/components/classic/keep-focus";
import { addLabel } from "@/components/classic/player-box";
import { LoopholeAdvice, useLoophole } from "@/components/classic/loophole";
import { PastList } from "@/components/classic/past-list";
import { PlayerPanel } from "@/components/classic/player-panel";
import { Panel, Sheet } from "@/components/classic/sheet";
import { RoundStepper } from "@/components/classic/round-stepper";
import { ShowControls } from "@/components/classic/show-controls";
import { SquadBar, type SquadViewName } from "@/components/classic/squad-bar";
import { SquadKey } from "@/components/classic/squad-key";
import { SquadList } from "@/components/classic/squad-list";
import { SquadStatus } from "@/components/classic/squad-status";
import { TeamSetup } from "@/components/classic/team-setup";
import { NeedsTeam, TradesPanel } from "@/components/classic/trades-panel";
import { useSquad } from "@/components/classic/use-squad";
import { useTrades } from "@/components/classic/use-trades";
import { useWide } from "@/components/classic/use-wide";
import { Working } from "@/components/classic/working";
import { ClassicSwitch } from "@/components/classic/classic-switch";
import Link from "@/components/link";
import type { ClassicSquadBoard } from "@/lib/api";
import { squadCsv } from "@/lib/classic-squad/csv";
import type { First } from "@/lib/classic-squad/first";
import { readShow, SHOW, type Show, STATS, writeShow } from "@/lib/classic-squad/show";
import { AHEAD, type Slot, type Squad } from "@/lib/classic-squad/types";
import { VIEW_KEY } from "@/lib/classic-squad/view-choice";
import { download } from "@/lib/download";

/** What is open beside the squad (over it, on a small screen): a player, the list for an empty place, or the list to
 * build our squad around someone (only as a sheet: on a wide screen it is there whenever nothing is open). */
type Open = { player: string } | { slot: Slot } | { build: true } | null;

/** Field or List, kept in this browser. `read`: the choice is known; until then the ground may be the wrong one. */
function useView(): { view: SquadViewName; read: boolean; choose: (v: SquadViewName) => void } {
  const [view, setView] = useState<SquadViewName>("ground");
  const [read, setRead] = useState(false);
  useLayoutEffect(() => {                                      // before the browser draws, so nothing is seen to change
    /* eslint-disable react-hooks/set-state-in-effect -- localStorage exists only after mount */
    try {
      if (window.localStorage.getItem(VIEW_KEY) === "list") setView("list");
    } catch { /* not saving */ }
    setRead(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);
  return {
    view, read, choose: (v) => {
      setView(v);
      try { window.localStorage.setItem(VIEW_KEY, v); } catch { /* not saving */ }
    },
  };
}

/** The stat and the price change, kept in this browser. */
function useShow(board: ClassicSquadBoard) {
  const [chosen, setChosen] = useState<Show>(SHOW);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage exists only after mount
  useLayoutEffect(() => { setChosen(readShow()); }, []);
  const seasonScores = useMemo(() => board.players.some((p) => p.recent.length > 0), [board]);
  const lastChanges = useMemo(() => board.players.some((p) => p.last_change != null), [board]);
  const show: Show = {
    stat: STATS[chosen.stat].season && !seasonScores ? SHOW.stat : chosen.stat,
    price: lastChanges && (chosen.price === "last" || board.ahead === null) ? "last" : "next",
  };
  const lastSeason = board.avg_season !== undefined && board.avg_season < board.season ? board.avg_season : null;
  return { show, seasonScores, lastChanges, lastSeason, onShow: (to: Show) => { setChosen(to); writeShow(to); } };
}

const boxOf = (id: string) => `[data-box="${CSS.escape(id)}"], [data-box-row="${CSS.escape(id)}"] button`;

/** Classic's squad: our best 30 or the visitor's own, on a ground or as a list. `first`: ours at Balanced, solved on
 * the server; null and the browser solves it. */
export function SquadPage({ board, first }: { board: ClassicSquadBoard; first: First | null }) {
  const squad = useSquad(board, first);
  const { view, read, choose } = useView();
  const wide = useWide();
  const shows = useShow(board);
  const trading = useTrades(squad, wide);
  const trick = useLoophole(board, squad);
  const { act, at, empty, ours, past, played, report, shown, stage, stuck } = squad;
  // Said on the squad for the coming round only: the one these trades are for.
  const outs = useMemo(() => new Set(at === 0 && trading.found !== null && typeof trading.found === "object"
    ? trading.found.best?.trades.map((t) => t.out) : []), [at, trading.found]);
  const round = past?.round ?? board.rounds[at];
  const everyRound = [...played.map((r) => r.round), ...board.rounds];
  const dim = !squad.settled && stuck === null;
  const [open, setOpen] = useState<Open>(null);
  // Our squad was solved without him, a change was undone, or the line is full: there is nothing to show any more.
  const stale = open !== null
    && (past && !("build" in open) ? true : "player" in open ? !shown || !(open.player in shown.slots)
      : "slot" in open ? !empty.includes(open.slot) : !ours || wide);
  if (stale) setOpen(null);
  const selected = open && !stale && "player" in open ? open.player : null;
  const adding = open && !stale && "slot" in open ? open.slot : null;
  const building = open !== null && !stale && "build" in open;
  const box = selected === null ? null : [
    ...squad.view.lines.flatMap((l) => [...l.field.flat(), ...l.bench]), squad.view.utility,
  ].find((b) => b?.id === selected) ?? null;

  // Where focus goes once what is open has closed, if it was inside: his box, whoever took his place, or the empty one.
  const area = useRef<HTMLDivElement>(null);
  const back = useRef<string | null>(null);
  const toggle = (id: string) => { back.current = boxOf(id); setOpen(id === selected ? null : { player: id }); };
  const toggleAdd = (slot: Slot) => {
    back.current = `[data-empty="${slot}"]`;
    setOpen(slot === adding ? null : { slot });
  };
  const closePanel = useCallback(() => setOpen(null), []);
  const closed = selected === null && adding === null && !building;
  useEffect(() => {
    if (!closed || back.current === null) return;
    const lost = document.activeElement === null || document.activeElement === document.body;
    if (lost) (document.querySelector<HTMLElement>(back.current) ?? area.current)?.focus({ preventScroll: true });
    back.current = null;
  }, [closed]);
  const aside = useRef<HTMLElement>(null);
  useEffect(() => { if (aside.current) aside.current.scrollTop = 0; }, [adding, selected]);   // his heading in view
  const to = board.ahead ?? board.rounds[AHEAD - 1] ?? board.rounds.at(-1) ?? 0;
  const priced = board.ahead !== null;
  const names = useMemo(() => new Map(board.players.map((p) => [p.player_id, p.name])), [board]);
  const list = (ids: string[]) => ids.map((id) => names.get(id)).join(", ");
  const onAdd = shown ? toggleAdd : null;
  // Changing ours makes it his squad, and a team kept meanwhile goes: never by one press.
  const sure = () => squad.state.aside === null || window.confirm(
    "Change our squad and make it yours? This clears the team you have kept. You can undo it.");
  const editTeam = () => {
    const made = squad.trades?.made ?? 0;
    const loses = made > 0
      ? `The ${made === 1 ? "trade" : `${made} trades`} you have made this round will count as part of it.`
      : squad.empty.length > 0 ? "You will have to fill it and set it as your team again." : null;
    if (!loses || window.confirm(`Edit your team? ${loses} You can undo it.`)) act({ type: "editTeam" });
  };
  const swapTo = (slots: Squad["slots"], id: string | null) => {
    if (!sure()) return;
    if (id) back.current = boxOf(id);
    act({ type: "swap", slots });
    setOpen(null);
  };
  const detail = box ? (
    <PlayerPanel board={board} squad={squad} box={box} at={at} focus={wide} onClose={closePanel} onSwap={swapTo}
                 onRemove={() => {
                   if (!sure()) return;
                   back.current = `[data-empty="${box.slot}"]`;
                   act({ type: "remove", id: box.id });
                   setOpen(null);
                 }} />
  ) : adding ? (
    <AddPlayer key={adding} board={board} squad={squad} slot={adding} beside={wide} onClose={closePanel}
               onAdd={(id) => {
                 back.current = empty.filter((s) => s === adding).length > 1 ? `[data-empty="${adding}"]` : boxOf(id);
                 act({ type: "add", id, slot: adding });
               }} />
  ) : building ? (
    <BuildAround board={board} squad={squad} onClose={closePanel}
                 onPick={(id) => { act({ type: "lock", id }); setOpen(null); }} />
  ) : null;
  const label = box?.name ?? (adding ? addLabel(adding) : BUILD_AROUND);
  const asAt = new Date(board.as_at).toLocaleDateString("en-AU", {
    day: "numeric", month: "long", timeZone: "Australia/Sydney",
  });
  // The short ones stay on one line beside what shares it on narrower screens, so the squad stays where it is.
  const [whose, shorter] = !ours ? [stage === "team" ? "Your team." : "Your own squad."]
    : stuck === "load" || stuck === "timeout" ? ["Our last squad."]
      : stuck ? ["The last squad that fitted.", "The last that fitted."]
        : board.rounds[0] > 1 ? ["Best squad at today's prices.", "Today's best squad."] : ["Our suggested 30."];
  const build = (at: "title" | "bar", className: string) => (ours ? (
    <button type="button" data-build={at} className={`${PANEL_BUTTON} ${className}`}
            onClick={() => { back.current = `[data-build="${at}"]`; setOpen({ build: true }); }}>
      {BUILD_AROUND}
    </button>
    // In the bar its room is kept without it: between 800 and 1000px it has a line of its own, and the ground stays put.
  ) : at === "bar" ? (
    <span aria-hidden="true" className={`${PANEL_BUTTON} invisible ${className}`}>{BUILD_AROUND}</span>
  ) : null);
  return (
    <KeepFocus>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="cond mr-auto text-[1.75rem] leading-none sm:mr-0 sm:text-[2rem]">Classic squad</h1>
        <ClassicSwitch on="squad" />
        {/* As tall with the button as without it, so the ground stays where it is. */}
        <div className="flex min-h-10 w-full items-center justify-between gap-3 max-[359px]:min-h-15 sm:min-h-5
          lg:w-auto">
          <p className="text-sm leading-5 text-muted">
            <span className="font-semibold text-ink">
              {shorter ? <span className="xl:hidden">{shorter}</span> : null}
              <span className={shorter ? "hidden xl:inline" : ""}>{whose}</span>
            </span>{" "}
            <span className="hidden sm:inline">
              {ours ? "Open a player to lock, swap or edit him."
                : stage === "team" ? "Open a player to keep, swap or edit him."
                  : "Open a player to swap or edit him."}{" "}
            </span>
            <span className="max-sm:block sm:ml-1">
              <Link href="/about/fantasy#classic-squad" className={TEXT_BUTTON}>How it works</Link>
            </span>
          </p>
          {build("title", "sm:hidden")}
        </div>
      </div>
      <SquadBar squad={squad} cap={board.rules.cap} to={to} priced={priced} dim={dim} view={view} held={!read}
                build={build("bar", "max-sm:hidden xl:hidden")}
                onView={choose}
                onExport={() => download(`classic-squad-${board.season}.csv`, squadCsv(squad.view, board.rounds[at]))} />
      <SquadStatus squad={squad} priced={priced} names={names} cap={board.rules.cap} wide={wide}
                   loophole={trick.waiting} />
      <div className="grid gap-x-6 gap-y-8 xl:grid-cols-[minmax(0,1fr)_20rem] wide:grid-cols-[minmax(0,1fr)_23.25rem]
        wide:gap-x-7">
        <div className="relative min-w-0">
          <div className="mb-7 flex flex-col gap-2.5 md:mb-3">
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
              <RoundStepper rounds={everyRound} at={squad.place} scored={past ? past.points : undefined} dim={dim}
                            projected={past ? past.projected : squad.roundPoints}
                            season={played.reduce((t, r) => t + (r.points ?? 0), 0)}
                            onRound={(to) => squad.setAt(to - played.length)} />
              <ShowControls {...shows} round={round} past={past !== null} priced={priced} stats={view === "ground"} />
            </div>
            <SquadKey round={round} past={past} price={priced || shows.lastChanges ? shows.show.price : null} />
          </div>
          {dim || squad.filling === "asking" ? (
            <Working key={dim ? "ours" : "fill"}
                     text={dim ? "Working out the best squad" : "Filling the empty places"} />
          ) : null}
          <div ref={area} data-focus-area="" tabIndex={-1} aria-label="The squad" role="group" aria-busy={dim}
               data-view-hold={read ? undefined : ""}
               className={`outline-none transition-opacity duration-150 ${dim ? "opacity-50" : ""}`}>
            {past ? (view === "ground"
              ? <Ground view={past.view} round={round} show={shows.show} selected={null} adding={null} onOpen={null}
                        onAdd={null} />
              : <PastList past={past} />
            ) : view === "ground" ? (
              <Ground view={squad.view} round={round} show={shows.show} selected={selected} adding={adding}
                      outs={outs} onOpen={toggle} onAdd={onAdd} />
            ) : (
              <SquadList board={board} view={squad.view} at={at} price={shows.show.price} selected={selected}
                         adding={adding} outs={outs} onOpen={toggle} onAdd={onAdd} known={squad.swapsKnown} />
            )}
          </div>
        </div>
        <aside ref={aside} aria-label="The squad's details" className="flex flex-col gap-5 xl:sticky xl:top-4
          xl:max-h-[calc(100dvh-2rem)] xl:self-start xl:overflow-y-auto xl:overscroll-contain">
          {detail && wide ? <Panel label={label} onClose={closePanel}>{detail}</Panel> : ours && wide ? (
            <section {...FOCUS_HOME} aria-label={BUILD_AROUND}
                     className="hidden border-t-[3px] border-rule-strong bg-surface px-4 py-3 xl:block">
              <BuildAround board={board} squad={squad} onPick={(id) => act({ type: "lock", id })} />
            </section>
          ) : null}
          <Asked squad={squad} names={names} />
          {/* One block for the keyboard's place: whichever panel takes over from the one just used gets it. */}
          <div {...FOCUS_HOME} className="contents">
            {stage === "team" ? (
              <TradesPanel board={board} squad={squad} names={names} trading={trading} auto={wide} onEdit={editTeam}
                           onApply={(slots) => swapTo(slots, null)} />
            ) : stage === "setup" ? <TeamSetup board={board} squad={squad} /> : (
              <>
                {/* No squad fits: there is nothing to improve until that is put right. */}
                {stuck !== null && typeof stuck === "object" ? null : (
                  <ImprovePanel board={board} squad={squad} names={names} auto={wide}
                                onApply={(slots) => swapTo(slots, null)} />
                )}
                {stage === "ours" ? <NeedsTeam squad={squad} /> : null}
              </>
            )}
          </div>
          {report && report.cameIn.length > 0 ? (
            <div className="border-t-[1.5px] border-rule-strong bg-surface px-4 py-3 text-sm leading-6">
              <h2 className="cond text-xl leading-tight">What changed</h2>
              <p className="mt-1 text-muted"><b className="font-semibold text-ink">In:</b> {list(report.cameIn)}</p>
              <p className="mt-1 text-muted"><b className="font-semibold text-ink">Out:</b> {list(report.wentOut)}</p>
            </div>
          ) : null}
          {/* Last, as it comes and goes: nothing anybody presses is under it. */}
          <LoopholeAdvice board={board} squad={squad} trick={trick} />
          <p className="text-xs leading-5 text-muted">
            {squad.notice === "unavailable" ? "This browser isn't saving, so your squad will be lost when you leave. "
              : null}
            Prices and ownership: AFL Fantasy, as at {asAt}{board.old ? ", and may be out of date" : ""}. Every other
            figure is ours.
            {priced ? null : " Our price figures are off for now, so the choice between points and money is too."}
          </p>
        </aside>
      </div>
      {detail && !wide ? <Sheet label={label} tall={box === null} onClose={closePanel}>{detail}</Sheet> : null}
    </KeepFocus>
  );
}
