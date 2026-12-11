import { isPale, readableTextOn } from "@/lib/color";
import type { Team } from "@/lib/teams";

/**
 * A club's code on a 48x28px field of its colour (the ladder's club column, a round's byes). Decorative: whoever
 * uses it names the club in text too.
 */
export function ClubSwatch({ club }: { club: Team }) {
  return (
    <span
      className="cond inline-flex h-7 w-12 shrink-0 items-center justify-center text-base leading-none"
      style={{
        background: club.colour,
        color: readableTextOn(club.colour),
        boxShadow: `inset 0 0 0 1px ${isPale(club.colour) ? "var(--field-edge-pale)" : "var(--field-edge)"}`,
      }}
      aria-hidden="true"
    >
      {club.code}
    </span>
  );
}
