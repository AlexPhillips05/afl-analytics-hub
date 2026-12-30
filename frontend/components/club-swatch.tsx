import { readableTextOn } from "@/lib/color";
import { hasGuernsey } from "@/lib/guernsey";
import type { Team } from "@/lib/teams";

const SMALL = "h-5 w-9 text-xs";
const SMALL_TAG = "bg-[length:11px_100%] pl-[11px]";
const LARGE = "h-7 w-12 text-base";
const LARGE_TAG = "bg-[length:15px_100%] pl-[15px]";
// Written out in full: Tailwind only finds whole class names.
const PHONE = "h-5 w-9 text-xs sm:h-7 sm:w-12 sm:text-base";
const PHONE_TAG = "bg-[length:11px_100%] pl-[11px] sm:bg-[length:15px_100%] sm:pl-[15px]";

/**
 * A club's chip: its guernsey tag (lib/guernsey.ts), then its code on the club colour. 48x28px (the ladder's club
 * column, a round's byes); `compactOnPhone` drops it to 36x20px below 640px and `small` uses that size at every width.
 * It never wears the clash colour. Decorative: whoever uses it names the club in text too.
 */
export function ClubSwatch({ club, compactOnPhone = false, small = false, dim = false, title }: {
  club: Team; compactOnPhone?: boolean; small?: boolean; dim?: boolean; title?: string;
}) {
  const [size, tag] = small ? [SMALL, SMALL_TAG] : compactOnPhone ? [PHONE, PHONE_TAG] : [LARGE, LARGE_TAG];
  const tagged = hasGuernsey(club);
  return (
    <span
      aria-hidden="true"
      title={title}
      data-guernsey={tagged ? club.code : undefined}
      className={`cond inline-flex ${size} ${tagged ? tag : ""} shrink-0 items-center justify-center bg-no-repeat leading-none shadow-[inset_0_0_0_1px_var(--chip-edge)] ${dim ? "opacity-60" : ""}`}
      style={{ backgroundColor: club.colour, color: readableTextOn(club.colour) }}
    >
      {club.code}
    </span>
  );
}

/** The 36x20px chip that leads a player's row. */
export function ClubChip({ club, dim, title }: { club: Team; dim?: boolean; title?: string }) {
  return <ClubSwatch club={club} small dim={dim} title={title} />;
}
