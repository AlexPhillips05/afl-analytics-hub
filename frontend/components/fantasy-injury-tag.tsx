import type { InjuryNote } from "@/lib/api";
import { injuryText } from "@/lib/fantasy";

/** The injury mark: a 12px medical cross in ink (`className` sets its size). */
export function InjuryCross({ className = "size-3" }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 12 12" className={`shrink-0 text-ink ${className}`} fill="currentColor">
      <path d="M4 0h4v4h4v4H8v4H4V8H0V4h4z" />
    </svg>
  );
}

/** What the cross means, for the keys above the Season board and This round's views. */
export const INJURY_KEY = "On the AFL.com.au injury list (hover for details)";

/** The key's line for the cross: the mark, then what it means. */
export function InjuryKeyItem() {
  return (
    <span className="flex items-center gap-2 text-xs leading-4 text-muted">
      <InjuryCross />
      {INJURY_KEY}
    </span>
  );
}

/**
 * A player on the AFL.com.au injury list in force: the medical cross straight after his name. Its title, and the text
 * read to screen readers, give the injury and estimated return.
 */
export function InjuryTag({ note }: { note: InjuryNote }) {
  const text = injuryText(note);
  return (
    <span title={text} data-injury="" className="ml-1.5 inline-flex shrink-0 align-[-0.125rem]">
      <InjuryCross />
      <span className="sr-only">Injured: {text}</span>
    </span>
  );
}
