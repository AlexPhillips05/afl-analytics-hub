"use client";

import { useSyncExternalStore } from "react";

import { SITE_TIME_ZONE } from "@/lib/format";

const noSubscription = () => () => {};
const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const serverTimeZone = () => SITE_TIME_ZONE;

/** "9 Dec" for an ISO time, in `timeZone`. */
export function dayMonth(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", timeZone }).format(new Date(iso));
}

/**
 * A date in the viewer's own time zone. The server renders Melbourne's date; the browser then shows the viewer's
 * (late evening in Perth is already tomorrow in Melbourne). useSyncExternalStore makes the switch without a hydration
 * mismatch, as GameTime does for game times.
 */
export function LocalDate({ iso }: { iso: string }) {
  const timeZone = useSyncExternalStore(noSubscription, browserTimeZone, serverTimeZone);
  return <time dateTime={iso}>{dayMonth(iso, timeZone)}</time>;
}
