// The pre-draft list: one overall order of players with the user's tier breaks mixed in. Saved per season in
// localStorage (lib/list/storage.ts). Position ranks and tier numbers are derived (lib/list/ranks.ts), never stored.
import type { AdpPlatform } from "@/lib/adp";

/** The user's own note on a player: hotter or cooler on him than the numbers. */
export type Mark = "hot" | "cold";
/** A player (by id, with his name for when he leaves the board) or a tier break (`key`: a stable id). */
export type ListEntry = { kind: "player"; id: string; name: string; mark?: Mark } | { kind: "tier"; key: string };
export type ListSource = "avg" | "vorp" | "last" | "market" | `adp:${AdpPlatform}`;
export type PreDraftList = { version: 1; season: number; entries: ListEntry[]; source: ListSource; updatedAt: string };

export const entryId = (e: ListEntry): string => (e.kind === "player" ? e.id : e.key);
