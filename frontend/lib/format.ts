// Display formatting shared by components. Pure: no React, no fetching.

export const SITE_TIME_ZONE = "Australia/Melbourne"; // server-side default before the viewer's own zone is known

/** 0.6151 -> "62%" */
export function percent(probability: number): string {
  return `${Math.round(probability * 100)}%`;
}

/** 0.7202 -> "72.0%" */
export function percentOneDp(fraction: number): string {
  return `${(fraction * 100).toFixed(1)}%`;
}

/**
 * The predicted margin from the tipped team's side, as words. The tip comes from the Elo win probability and the
 * margin from a separate model, so in near coin-flips (|margin| < 1.5) they can point different ways: those read
 * "a point either way" rather than a negative margin.
 */
export function tipMarginText(predHomeMargin: number, tipIsHome: boolean): string {
  const points = tipPoints(predHomeMargin, tipIsHome);
  if (points <= 0) return "a point either way";
  return `by ${points} ${points === 1 ? "pt" : "pts"}`;
}

/** The predicted margin towards the tipped club, as printed (whole points; 0 or less in a near coin-flip). */
function tipPoints(predHomeMargin: number, tipIsHome: boolean): number {
  return Math.round(tipIsHome ? predHomeMargin : -predHomeMargin);
}

/** A result, from the home and away scores and club codes: "SYD won 71–83", home first as on the bar; "Drawn 80–80". */
export function resultScore(h: number, a: number, homeCode: string, awayCode: string): string {
  return `${h === a ? "Drawn" : `${h > a ? homeCode : awayCode} won`} ${h}–${a}`;
}

export type PredictedScore = { home: number; away: number } | { each: number };

/**
 * The predicted score: the predicted total split around the printed margin, so "by 14 pts" always goes with two scores
 * 14 apart. Home first, as the clubs sit on the bar. A near coin-flip ("a point either way"): about the same score each.
 */
export function predictedScore(total: number, predHomeMargin: number, tipIsHome: boolean): PredictedScore {
  const points = tipPoints(predHomeMargin, tipIsHome);
  if (points <= 0) return { each: Math.round(total / 2) };
  const loser = Math.round((total - points) / 2);
  const winner = loser + points;
  return tipIsHome ? { home: winner, away: loser } : { home: loser, away: winner };
}

/** The 10-90% margin range in words, from the tipped club's side: "Geelong by 29 and Sydney by 57" (after "between"). */
export function marginRangeText(predHomeMargin: number, spread: number, tipped: string, other: string, tipIsHome: boolean): string {
  const margin = tipIsHome ? predHomeMargin : -predHomeMargin;
  const low = Math.round(margin - spread);
  const high = Math.round(margin + spread);
  if (low > 0) return `${tipped} by ${low} and ${tipped} by ${high}`;
  return `${low === 0 ? "a draw" : `${other} by ${-low}`} and ${tipped} by ${high}`;
}

/** "2026-09-26" -> "26 September 2026". A calendar date: formatted in UTC so no time zone can shift the day. */
export function longDate(isoDate: string): string {
  return new Date(`${isoDate}T00:00:00Z`).toLocaleDateString("en-AU", {
    day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
  });
}

/** "by 9 pts" -> "By 9 pts": a phrase that starts its own line or item. */
export function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Monash bits, signed to two decimals: 0.1658 -> "+0.17", -0.6999 -> "−0.70" (true minus sign). */
export function signedBits(bits: number): string {
  const rounded = Math.round(bits * 100) / 100;
  return `${rounded < 0 ? "−" : "+"}${Math.abs(rounded).toFixed(2)}`;
}

/** "Wed 17 Mar · 7:30pm AEDT" for an ISO UTC time, in the given IANA time zone. */
export function gameTime(iso: string, timeZone: string): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-AU", {
      timeZone,
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
      timeZoneName: "short",
    })
      .formatToParts(new Date(iso))
      .map((p) => [p.type, p.value]),
  );
  return `${parts.weekday} ${parts.day} ${parts.month} · ${parts.hour}:${parts.minute}${parts.dayPeriod.toLowerCase()} ${parts.timeZoneName}`;
}
