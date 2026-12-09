"use client";

import { useSyncExternalStore } from "react";

import { gameTime, SITE_TIME_ZONE } from "@/lib/format";

const noSubscription = () => () => {};
const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const serverTimeZone = () => SITE_TIME_ZONE;

/**
 * A game's start time. The server renders Melbourne time (labelled); the browser then shows the viewer's own
 * zone (e.g. AWST in Perth). useSyncExternalStore makes that switch without a hydration mismatch.
 */
export function GameTime({ iso, confirmed }: { iso: string; confirmed: boolean }) {
  const timeZone = useSyncExternalStore(noSubscription, browserTimeZone, serverTimeZone);
  if (!confirmed) return <span>Date and time TBC</span>;
  return <time dateTime={iso}>{gameTime(iso, timeZone)}</time>;
}
