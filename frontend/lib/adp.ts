// ADP (average draft position) platforms, mirrored from backend/app/fantasy.py ADP_PLATFORMS. Lower = picked earlier.
import type { FantasyPlayerRow } from "@/lib/api";

export type AdpPlatform = "afl" | "keeper" | "slyder";
export const ADP_PLATFORMS: readonly { id: AdpPlatform; label: string }[] = [
  { id: "afl", label: "AFL Fantasy" },
  { id: "keeper", label: "Keeper Fantasy" },
  { id: "slyder", label: "Slyder Fantasy" },
];
export const DEFAULT_ADP_PLATFORM: AdpPlatform = "afl";
export const isAdpPlatform = (v: unknown): v is AdpPlatform => ADP_PLATFORMS.some((p) => p.id === v);

export function adpOf(row: Pick<FantasyPlayerRow, "adp">, platform: AdpPlatform): number | null {
  return row.adp?.[platform] ?? null;
}
