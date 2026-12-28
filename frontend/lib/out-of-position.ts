// DPP watch (/fantasy/dpp-watch; "out of position" in the code): URL params, filters and the evidence in words. Pure.
import type { ListedPosition, OutOfPositionPlayer, PlayedRole, PositionGain, RoleReason, RoleSwap, UpdateCall } from "@/lib/api";
import { matchesSearch, roundLabel, SEARCH_MAX } from "@/lib/fantasy";
import { DEFAULT_WINDOW, TREND_WINDOWS } from "@/lib/trends";

export const OUT_OF_POSITION_PATH = "/fantasy/dpp-watch";
export const LISTED = ["DEF", "MID", "RUC", "FWD"] as const satisfies readonly ListedPosition[];
export const PLAYED = ["DEF", "INS", "OUT", "RUC", "FWD"] as const satisfies readonly PlayedRole[];
export const ROLE_LABELS: Record<PlayedRole, string> = {
  DEF: "Defence", INS: "Inside midfield", OUT: "Outside midfield", RUC: "Ruck", FWD: "Forward",
};
/** A role as the table shows it: the AFL Fantasy position it would earn, and for a midfielder which kind. */
export const ROLE_CHIP: Record<PlayedRole, { position: ListedPosition; kind?: string }> = {
  DEF: { position: "DEF" }, INS: { position: "MID", kind: "Inside" }, OUT: { position: "MID", kind: "Outside" },
  RUC: { position: "RUC" }, FWD: { position: "FWD" },
};
const NAMED: Record<ListedPosition, string> = { DEF: "in defence", MID: "in midfield", RUC: "in ruck", FWD: "forward" };

/** The Position updates view's filter: flagged = strong or possible just before the update. */
export const CALL_FILTERS = ["flagged", "earlier", "missed"] as const;
export type CallFilter = (typeof CALL_FILTERS)[number];
export const CALL_FILTER_LABELS: Record<CallFilter, string> = {
  flagged: "Flagged", earlier: "Earlier", missed: "Not flagged",
};

export type OutOfPositionParams = {
  view?: "updates"; call?: CallFilter;
  season?: number; round?: number; window?: number; listed?: ListedPosition; playing?: PlayedRole; q?: string;
};

type Raw = Record<string, string | string[] | undefined>;
const one = (raw: Raw, key: string) => {
  const v = raw[key];
  return Array.isArray(v) ? v[0] : v;
};

export function parseOutOfPositionParams(raw: Raw): OutOfPositionParams {
  const season = one(raw, "season");
  const round = one(raw, "round");
  return {
    view: one(raw, "view") === "updates" ? "updates" : undefined,
    call: CALL_FILTERS.find((c) => c === one(raw, "call")),
    season: season && /^\d{4}$/.test(season) ? Number(season) : undefined,
    round: round && /^(-1|\d{1,2})$/.test(round) ? Number(round) : undefined,
    // Left out when it is the default, so the plain URL stays plain.
    window: TREND_WINDOWS.find((w) => w !== DEFAULT_WINDOW && String(w) === one(raw, "window")),
    listed: LISTED.find((p) => p === one(raw, "listed")),
    playing: PLAYED.find((p) => p === one(raw, "playing")),
    q: one(raw, "q")?.trim().slice(0, SEARCH_MAX) || undefined,
  };
}

export function outOfPositionHref(params: OutOfPositionParams, overrides: Partial<OutOfPositionParams>): string {
  const next = { ...params, ...overrides };
  // Each view keeps only its own filters.
  if (next.view === "updates") next.round = next.listed = next.playing = undefined;
  else next.call = undefined;
  const q = new URLSearchParams();
  for (const key of ["view", "season", "round", "window", "listed", "playing", "call", "q"] as const) {
    if (next[key] !== undefined) q.set(key, String(next[key]));
  }
  const s = q.toString();
  return s ? `${OUT_OF_POSITION_PATH}?${s}` : OUT_OF_POSITION_PATH;
}

export const filterPlayers = (players: OutOfPositionPlayer[], p: OutOfPositionParams) =>
  players.filter((x) => (!p.listed || x.listed.includes(p.listed)) && (!p.playing || x.role === p.playing)
    && matchesSearch(x.name, p.q));

const share = (v: number | null) => `${Math.round((v ?? 0) * 100)}%`;
const each = (v: number | null) => (v ?? 0).toFixed(1);

/** Kick-ins worth mentioning (the API's KICK_IN_SHARE: from here they mean defence, short of regular centre bounces). */
const KICK_INS = 0.1;

/** The evidence behind a call: where he was named, then the stat that speaks to the role (and any kick-ins). */
export function reasons(p: OutOfPositionPlayer): string[] {
  const sheet = p.named ? `Named ${NAMED[p.named]} ${p.named_games} of ${p.games}` : "No regular named position";
  const kicks = (p.kick_in_share ?? 0) >= KICK_INS ? `${share(p.kick_in_share)} of kick-ins` : null;
  const stat = {
    INS: `${share(p.cba_share)} of centre bounces`,
    OUT: `${share(p.cba_share)} of centre bounces`,
    RUC: `${share(p.ruck_share)} of ruck contests`,
    DEF: kicks ?? `${each(p.stops)} intercepts and spoils a game`,
    FWD: `${each(p.shots)} shots at goal a game`,
  }[p.role];
  const was = p.was ? `Was ${p.was === "INS" ? "an inside" : "an outside"} midfielder` : null;
  return [sheet, stat, p.role !== "DEF" ? kicks : null, was].filter((r) => r !== null);
}

export const isFlagged = (call: UpdateCall) => call === "strong" || call === "possible";

export const filterGains = (gains: PositionGain[], p: OutOfPositionParams) =>
  gains.filter((g) => (!p.call || (p.call === "flagged" ? isFlagged(g.call) : g.call === p.call)) && matchesSearch(g.name, p.q));

/** How many positions were added and how many we flagged. Players with no positions before can't be flagged: left out. */
export function tally(gains: PositionGain[]) {
  const count = (test: (g: PositionGain) => boolean) => gains.filter(test).length;
  return {
    added: count((g) => g.call !== "unlisted"),
    flagged: count((g) => isFlagged(g.call)),
    earlier: count((g) => g.call === "earlier"),
  };
}

/** The line under our call: the role we saw, and for an earlier call when we last saw it. */
export function callDetail(g: PositionGain): string | null {
  if (g.call === "unlisted") return "No AFL Fantasy position before this";
  if (g.role === null) return null;
  const role = `Playing ${ROLE_LABELS[g.role].toLowerCase()}`;
  if (g.call !== "earlier" || g.flagged_round === null) return role;
  return `${role}, last flagged ${g.flagged_round === -1 ? "pre-season" : `after ${roundLabel(g.flagged_round)}`}`;
}

const JOBS: Record<RoleReason["job"], string> = {
  centre_bounces: "Centre bounces", ruck_contests: "Ruck contests", kick_ins: "Kick-ins",
};
const lower = (text: string) => text.replace(/\b[A-Z][a-z]+/g, (word) => word.toLowerCase()); // "ACL" stays

/** "ankle, 1-2 weeks"; before a season the estimate is months old, so only the injury. */
function injuryText(injury: string, estimate: string | null, preseason: boolean) {
  if (preseason || !estimate) return lower(injury);
  const back = /^season$/i.test(estimate) ? "out for the season" : /^tbc$/i.test(estimate) ? "return TBC" : lower(estimate);
  return `${lower(injury)}, ${back}`;
}

/** Why the role may have changed, in words: who is missing, then the player's share of the job with and without him. */
export function possibleReason({ job, players, with_share, without_share }: RoleReason, preseason: boolean) {
  const verb = preseason ? "was out" : "out";
  const missing = players.map((p) => p.status === "left" ? `${p.name} left the club`
    : p.injury ? `${p.name} ${verb} (${injuryText(p.injury, p.estimated_return, preseason)})` : `${p.name} ${verb}`);
  const first = players.length > 1 ? players[0].name : "him";
  return {
    missing: `${missing.join("; ")}.`,
    shares: `${JOBS[job]}: ${share(with_share)} with ${first}, ${share(without_share)} without.`,
  };
}

/** "swapped roles with Xavier O'Halloran, now playing forward"; before a season, "who finished the season playing". */
export const swapReason = ({ name, role }: RoleSwap, preseason: boolean) =>
  `swapped roles with ${name}, ${preseason ? "who finished the season" : "now"} playing ${ROLE_LABELS[role].toLowerCase()}.`;
