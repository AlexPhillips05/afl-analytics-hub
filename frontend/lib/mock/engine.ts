// Running a mock draft: who picks next, the computer teams' picks, the user's automatic pick and undo. Pure.
import { leagueFrom } from "@/lib/draft/pool";
import { choose, type Shape, shapeOf } from "@/lib/mock/choose";
import { opinions } from "@/lib/mock/opinions";
import { teamAt, teamPicks } from "@/lib/mock/order";
import { isFinished, type MockDraft, type MockPlayer } from "@/lib/mock/types";

/** What stays the same all draft; work it out once per draft (it holds every team's opinions). */
export type Engine = { players: Map<string, MockPlayer>; scores: Map<string, number>[]; rank: Map<string, number>; shape: Shape };

export const engineFor = (draft: MockDraft): Engine => ({
  players: new Map(draft.market.map((p) => [p.id, p])),
  scores: opinions(draft.market, draft.league.leagueSize, draft.seed),
  rank: new Map(draft.market.map((p, i) => [p.id, i + 1])),
  shape: shapeOf(leagueFrom(draft.league)),
});

export const onClock = (d: MockDraft): number => teamAt(d.picks.length, d.league.leagueSize);
export const isUsersPick = (d: MockDraft): boolean => !isFinished(d) && onClock(d) === d.userTeam;

const availableIn = (d: MockDraft): MockPlayer[] => {
  const gone = new Set(d.picks);
  return d.market.filter((p) => !gone.has(p.id));
};
const rosterOf = (d: MockDraft, team: number, e: Engine): string[][] =>
  teamPicks(d.picks, team, d.league.leagueSize).map((id) => e.players.get(id)!.positions);

/** The draft with one more pick; he leaves the user's queue whoever takes him. No-op if he's gone or it's over. */
export function pick(d: MockDraft, id: string): MockDraft {
  if (isFinished(d) || d.picks.includes(id) || !d.market.some((p) => p.id === id)) return d;
  return { ...d, picks: [...d.picks, id], queue: d.queue.filter((q) => q !== id) };
}

/** The pick of the computer team on the clock. */
export function computerPick(d: MockDraft, e: Engine): MockDraft {
  if (isFinished(d) || isUsersPick(d)) return d;
  const team = onClock(d), scores = e.scores[team];
  const player = choose(availableIn(d), (p) => scores.get(p.id)!, rosterOf(d, team, e), e.shape);
  return player ? pick(d, player.id) : d;
}

/** Every computer pick up to the user's next pick, or the end. */
export function skipToUser(d: MockDraft, e: Engine): MockDraft {
  let now = d;
  while (!isFinished(now) && !isUsersPick(now)) {
    const next = computerPick(now, e);
    if (next === now) break;
    now = next;
  }
  return now;
}

/** Time's up: the first player left in the user's queue, else the best in market order who suits their side. */
export function autoPick(d: MockDraft, e: Engine): MockDraft {
  if (!isUsersPick(d)) return d;
  const queued = d.queue.find((id) => !d.picks.includes(id));
  if (queued !== undefined) return pick(d, queued);
  const player = choose(availableIn(d), (p) => e.rank.get(p.id)!, rosterOf(d, d.userTeam, e), e.shape);
  return player ? pick(d, player.id) : d;
}

/** Back to the user's latest pick: it and everything after it is undone. No-op before their first pick. */
export function undo(d: MockDraft): MockDraft {
  for (let i = d.picks.length - 1; i >= 0; i--) {
    if (teamAt(i, d.league.leagueSize) === d.userTeam) {
      const picks = d.picks.slice(0, i);
      return d.pins ? { ...d, picks, pins: Object.fromEntries(Object.entries(d.pins).filter(([id]) => picks.includes(id))) } : { ...d, picks };
    }
  }
  return d;
}
export const canUndo = (d: MockDraft): boolean => undo(d) !== d;
