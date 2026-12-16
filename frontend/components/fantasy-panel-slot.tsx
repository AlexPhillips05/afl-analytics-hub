"use client";

import { useRouter } from "next/navigation";
import {
  createContext, type ReactNode, useCallback, useContext, useEffect, useState, useSyncExternalStore, useTransition,
} from "react";

import { roundLabel } from "@/lib/fantasy";

/** The panel's height transition, ms (the tips page's Working disclosure). */
export const PANEL_MS = 300;

const REDUCED = "(prefers-reduced-motion: reduce)";
function subscribeReduced(onChange: () => void) {
  const query = window.matchMedia?.(REDUCED);
  query?.addEventListener("change", onChange);
  return () => query?.removeEventListener("change", onChange);
}
/** Whether the reader asked for reduced motion (false on the server). */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribeReduced, () => window.matchMedia?.(REDUCED).matches ?? false, () => false);
}

/**
 * The open player lives in the URL (`?player=`), so opening one is a navigation and his details come from the
 * server. This context lets the board answer a click at once: the toggle turns and the panel's slot starts opening
 * (with a placeholder) while the navigation runs, then the server's panel takes its place. Closing collapses the panel
 * first and navigates once it has, so the panel keeps its content as it closes. `openPlayer` is the player being
 * opened or closed to (null) while that runs, else the URL's.
 */
type Panels = {
  openPlayer: string | null;
  go: (href: string, next: string | null) => void;
  /** False until the board has mounted: a panel already open on page load is shown open, not animated in. */
  mounted: boolean;
};

const PanelsContext = createContext<Panels | null>(null);

export const useFantasyPanels = () => useContext(PanelsContext);

const subscribeNothing = () => () => {};

export function FantasyPanels({ player, children }: { player: string | undefined; children: ReactNode }) {
  const router = useRouter();
  const reduced = useReducedMotion();
  const [isPending, startTransition] = useTransition();
  // A close waiting for its collapse to finish before it navigates.
  const [closing, setClosing] = useState(false);
  const [target, setTarget] = useState<string | null>(null);
  // True once hydrated (false in the server render and the hydration pass).
  const mounted = useSyncExternalStore(subscribeNothing, () => true, () => false);
  const go = useCallback((href: string, next: string | null) => {
    setTarget(next);
    const navigate = () => {
      setClosing(false);
      startTransition(() => router.push(href, { scroll: false }));
    };
    if (next === null && !reduced) {
      setClosing(true);
      window.setTimeout(navigate, PANEL_MS);
    } else {
      navigate();
    }
  }, [router, reduced]);
  const openPlayer = closing || isPending ? target : (player ?? null);
  return <PanelsContext.Provider value={{ openPlayer, go, mounted }}>{children}</PanelsContext.Provider>;
}

/**
 * What the placeholder needs to take the loaded panel's size: the season and the round the board is after (for the
 * block titles), whether it's a backtest (the next game is one line, the season block shows the whole season), and
 * from the board how many round-strip and game cells the panel will hold. Without it the placeholder assumes a live
 * player with a full season ahead.
 */
export type PanelShape = {
  season: number; round: number; backtest: boolean; gamesSoFar: number; gamesLeft: number; roundsLeft: number;
};

// The loaded panel's fixed parts (fantasy-player-panel and its blocks), so the placeholder opens to its size.
const GHOST_FILL = "bg-[color-mix(in_srgb,var(--rule)_55%,transparent)]";
const CELL_GRID = "grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-1";

/** Text drawn as grey bars: the words themselves, transparent on a highlight, so it wraps line for line as the
 * loaded panel's text does. */
function GhostText({ text, className }: { text: string; className: string }) {
  return (
    <p className={className}>
      <span className={`${GHOST_FILL} text-transparent [box-decoration-break:clone]`}>{text}</span>
    </p>
  );
}

function GhostBlock({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-3 border-t-[3px] border-rule pt-2">
      <GhostText text={title} className="cond text-lg leading-tight" />
      {children}
    </div>
  );
}

function GhostCells({ count, height, caption }: { count: number; height: string; caption: string }) {
  return (
    <div className="flex flex-col gap-2">
      <div className={CELL_GRID}>
        {Array.from({ length: count }, (_, i) => <span key={i} className={`block ${GHOST_FILL} ${height}`} />)}
      </div>
      <GhostText text={caption} className="text-xs leading-4" />
    </div>
  );
}

/**
 * Stand-in for a panel whose details are on their way, built like the panel so it opens to the same size: his name,
 * then the three blocks with grey ghosts of their parts (titles and captions as their own words, the next game's
 * working, the round strip's cells, the season chart and its game cells) in the same grids, so they wrap as the loaded
 * panel's do at any width.
 */
export function PanelPlaceholder({ name, shape }: { name: string; shape?: PanelShape }) {
  const { round = -1, backtest = false, gamesSoFar = 0, gamesLeft = 0, roundsLeft = 24 } = shape ?? {};
  // A backtest panel shows his whole season (his games so far and, after this point, about his expected games); a
  // live one his games so far (none yet before his first).
  const games = backtest ? gamesSoFar + Math.round(gamesLeft) : gamesSoFar;
  return (
    <div role="status" className="flex flex-col gap-5 bg-surface px-4 py-4 md:px-6">
      <p className="text-lg leading-6 font-semibold">
        {name} <span className="font-normal text-muted">· loading</span>
        <span className="sr-only">: loading his details</span>
      </p>
      <div aria-hidden="true"
           className="grid animate-pulse gap-6 motion-reduce:animate-none lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1fr)_minmax(0,1.25fr)] lg:gap-8">
        <GhostBlock title="Next game">
          {/* The working: game lines, nine stats and the total (a backtest adds what he scored); a backtest with no
              games left, one line. */}
          {backtest && gamesLeft < 0.5 ? <GhostText text="No more games after this round" className="text-sm leading-6" />
            : <span className={`block ${GHOST_FILL} ${backtest ? "h-[441px]" : "h-[405px]"}`} />}
        </GhostBlock>
        <GhostBlock title={backtest ? `After ${roundLabel(round)}, as it happened` : "Rest of season"}>
          {roundsLeft > 0 ? (
            <GhostCells count={roundsLeft} height="h-16" caption={backtest
              ? "His score in each round after this point; a dash where he had no game."
              : "Expected score if he plays; the fluoro deepens with his chance of playing (solid at 90%+)."} />
          ) : <GhostText text="No rounds left this season." className="text-sm leading-6" />}
        </GhostBlock>
        <GhostBlock title={backtest ? "The season" : "Season so far"}>
          {/* The chart (176px, 20px for its round labels, 4px gap) and its legend, which wraps on narrow blocks. */}
          <div className="flex flex-col gap-1">
            <span className={`block ${GHOST_FILL} mb-5 h-44`} />
            <GhostText className="text-xs leading-4" text="···· Projected season average, 10–90% Outcome Range ···· ·· His score" />
          </div>
          {games > 0 ? (
            <GhostCells count={games} height="h-[106px]" caption="Each game: round, opponent, his score and time on ground." />
          ) : <GhostText text="No games played yet this season." className="text-sm leading-6" />}
        </GhostBlock>
      </div>
    </div>
  );
}

/**
 * The height animation around a player's panel (the tips page's Working disclosure: grid rows 0fr to 1fr, 300ms
 * ease-out-quart; none under reduced motion). `present` stays true while a closed panel collapses.
 */
function usePanelMotion(playerId: string, hasPanel: boolean) {
  const ctx = useFantasyPanels();
  const reduced = useReducedMotion();
  const open = ctx ? ctx.openPlayer === playerId : hasPanel;
  // Open on page load: shown open at once. Opened later (a click, a navigation): animated in from collapsed.
  const [expanded, setExpanded] = useState(open && !(ctx?.mounted ?? false));
  const [present, setPresent] = useState(open);
  useEffect(() => {
    if (!open) return;
    // Two frames, so the collapsed state paints before the transition to open starts.
    let second = 0;
    const first = requestAnimationFrame(() => {
      setPresent(true);
      second = requestAnimationFrame(() => setExpanded(true));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [open]);
  const done = () => {
    if (open) return;
    setPresent(false);
    setExpanded(false);
  };
  return { open, present: open || (present && !reduced), expanded: open && (expanded || reduced), done };
}

function Motion({ expanded, done, children }: { expanded: boolean; done: () => void; children: ReactNode }) {
  return (
    <div onTransitionEnd={(e) => { if (e.target === e.currentTarget) done(); }}
         className={`grid transition-[grid-template-rows] duration-300 ease-out-quart motion-reduce:transition-none ${
           expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}

/** The board's panel row under a player's row: rendered only while he is open, opening or closing. */
export function FantasyPanelRow({ playerId, name, shape, columns, children }: {
  playerId: string; name: string; shape?: PanelShape; columns: number; children?: ReactNode;
}) {
  const { open, present, expanded, done } = usePanelMotion(playerId, children != null);
  if (!present) return null;
  // The server's panel once it has his details (and while he closes: the URL changes after the collapse); a
  // placeholder while they load.
  const content = children ?? <PanelPlaceholder name={name} shape={shape} />;
  return (
    <tr data-panel={open ? playerId : undefined}>
      {/* Pinned to the scroll box's width, so the panel stays in view when the board scrolls. */}
      <td colSpan={columns} className={`p-0 ${open || expanded ? "border-b border-rule" : ""}`}>
        <Motion expanded={expanded} done={done}>
          <div className="sticky left-0 w-[100cqw]">{content}</div>
        </Motion>
      </td>
    </tr>
  );
}

/** This round's panel block: it only exists once the server has it, so it opens from collapsed when it arrives, and
 * collapses before the URL drops him. */
export function FantasyPanelBlock({ playerId, children }: { playerId: string; children: ReactNode }) {
  const { expanded, done } = usePanelMotion(playerId, true);
  return <Motion expanded={expanded} done={done}>{children}</Motion>;
}
