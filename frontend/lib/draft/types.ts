// Draft mode's saved state: an ordered pick log (the foothold for a later mock draft), its settings and your imported
// rankings. One per season, in localStorage (lib/draft/storage.ts).
import type { DraftPosition } from "@/lib/draft/vorp";

export type DraftKind = "taken" | "drafted";
/** A My team slot group: a starting position, FLEX (any position) or the bench. */
export type SlotGroup = DraftPosition | "FLEX" | "BENCH";
export type DraftPick = { player_id: string; kind: DraftKind; pin?: SlotGroup;
  /** The player's name when marked, so My team can name him if he later leaves the board. */
  name?: string };
/** "yours" = an imported CSV (switch label "Imported"; the bar's "Import CSV" link loads one); "list" = the pre-draft list. */
export type RankingsSource = "model" | "yours" | "list";
export type DraftSettings = {
  source: RankingsSource;
  /** Your rankings: players not in your file get the model's numbers, or leave the board. */
  missing: "fill" | "leave";
  showTaken: boolean;
};
export type YourRanking = { avg: number; games?: number };
export type YourRankings = { fileName: string; importedAt: string; rows: Record<string, YourRanking> };
export type DraftState = {
  version: 1;
  /** Whether the rankings chooser (Model / My list / an imported CSV) has been answered this season. */
  chosen: boolean;
  picks: DraftPick[];
  settings: DraftSettings;
  rankings: YourRankings | null;
};

export const DEFAULT_DRAFT_SETTINGS: DraftSettings = { source: "model", missing: "fill", showTaken: false };

export const emptyDraft = (): DraftState => ({
  version: 1, chosen: false, picks: [], settings: { ...DEFAULT_DRAFT_SETTINGS }, rankings: null,
});
