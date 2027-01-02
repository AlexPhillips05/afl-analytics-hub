import { useSyncExternalStore } from "react";

/** From here there is room for the open player beside the squad; below it he opens as a sheet. Tailwind's `xl`. */
const WIDE = "(min-width: 80rem)";

const query = () => (typeof window.matchMedia === "function" ? window.matchMedia(WIDE) : null);
const subscribe = (changed: () => void) => {
  const q = query();
  q?.addEventListener("change", changed);
  return () => q?.removeEventListener("change", changed);
};

export const useWide = (): boolean => useSyncExternalStore(subscribe, () => query()?.matches ?? true, () => true);
