// Draft mode's state changes. Pure.
import type { DraftKind, DraftSettings, DraftState, RankingsSource, SlotGroup, YourRankings } from "@/lib/draft/types";

export type DraftAction =
  | { type: "load"; state: DraftState }
  | { type: "mark"; playerId: string; kind: DraftKind; name?: string }
  | { type: "unmark"; playerId: string }
  | { type: "undo" }
  | { type: "clear" }
  /** Pin a drafted player to a slot group; `swap` moves a pinned occupant out (pinned to `group`, else unpinned). */
  | { type: "pin"; playerId: string; group: SlotGroup; swap?: { playerId: string; group?: SlotGroup } }
  | { type: "unpin"; playerId: string }
  | { type: "settings"; settings: Partial<DraftSettings> }
  | { type: "choose"; source: RankingsSource }
  | { type: "rankings"; rankings: YourRankings | null };

const withPin = (pick: DraftState["picks"][number], pin: SlotGroup | undefined) => {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { pin: _old, ...rest } = pick;
  return pin === undefined ? rest : { ...rest, pin };
};

export function draftReducer(state: DraftState, action: DraftAction): DraftState {
  switch (action.type) {
    case "load":
      return action.state;
    case "mark": {
      const existing = state.picks.find((p) => p.player_id === action.playerId);
      if (existing?.kind === action.kind) return state;
      const rest = state.picks.filter((p) => p.player_id !== action.playerId);
      return { ...state, picks: [...rest, {
        player_id: action.playerId, kind: action.kind, ...(action.name === undefined ? {} : { name: action.name }),
      }] };
    }
    case "unmark":
      return { ...state, picks: state.picks.filter((p) => p.player_id !== action.playerId) };
    case "undo":
      return { ...state, picks: state.picks.slice(0, -1) };
    case "clear":
      return { ...state, picks: [] };
    case "pin":
      return {
        ...state,
        picks: state.picks.map((p) => {
          if (p.player_id === action.playerId) return withPin(p, action.group);
          if (action.swap && p.player_id === action.swap.playerId) return withPin(p, action.swap.group);
          return p;
        }),
      };
    case "unpin":
      return { ...state, picks: state.picks.map((p) => (p.player_id === action.playerId ? withPin(p, undefined) : p)) };
    case "settings":
      return { ...state, settings: { ...state.settings, ...action.settings } };
    case "choose":
      return { ...state, chosen: true, settings: { ...state.settings, source: action.source } };
    case "rankings":
      return {
        ...state, rankings: action.rankings,
        // Removing the imported CSV only moves the board off it when it was the source in use (My list stays).
        settings: action.rankings === null && state.settings.source === "yours"
          ? { ...state.settings, source: "model" } : state.settings,
      };
  }
}
