// DPP watch (/fantasy/dpp-watch; "out of position" in the code): URL params, filters and the evidence in words. Pure.
import type { ListedPosition, OutOfPositionPlayer, PlayedRole } from "@/lib/api";
import { matchesSearch, SEARCH_MAX } from "@/lib/fantasy";
import { DEFAULT_WINDOW, TREND_WINDOWS } from "@/lib/trends";

export const OUT_OF_POSITION_PATH = "/fantasy/dpp-watch";
export const LISTED = ["DEF", "MID", "RUC", "FWD"] as const satisfies readonly ListedPosition[];
export const PLAYED = ["DEF", "INS", "OUT", "RUC", "FWD"] as const satisfies readonly PlayedRole[];
export const ROLE_LABELS: Record<PlayedRole, string> = {
  DEF: "Defence", INS: "Inside midfield", OUT: "Outside midfield", RUC: "Ruck", FWD: "Forward",
};
const NAMED: Record<ListedPosition, string> = { DEF: "in defence", MID: "in midfield", RUC: "in ruck", FWD: "forward" };

export type OutOfPositionParams = {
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
  const q = new URLSearchParams();
  for (const key of ["season", "round", "window", "listed", "playing", "q"] as const) {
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
