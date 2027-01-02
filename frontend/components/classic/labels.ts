import type { SettingName } from "@/lib/classic-squad/state";
import type { Line, Slot } from "@/lib/classic-squad/types";

export const LINE_NAMES: Record<Line, string> = {
  DEF: "Defenders", MID: "Midfielders", RUC: "Rucks", FWD: "Forwards",
};
/** One player of a place. */
export const SLOT_ONE: Record<Slot, string> = {
  DEF: "defender", MID: "midfielder", RUC: "ruck", FWD: "forward", UTIL: "utility",
};
export const SETTING_NAMES: Record<SettingName, string> = {
  fast: "Fast start", balanced: "Balanced", build: "Build value",
};
