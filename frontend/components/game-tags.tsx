import Link from "@/components/link";

import { BoltIcon, StarIcon } from "@/components/icons";
import type { Game, Highlight } from "@/lib/api";

const TAGS: Record<Highlight, { label: string; meaning: string; icon: React.ReactNode }> = {
  game_of_round: {
    label: "Game of the round",
    meaning: "the closest game between strong clubs",
    icon: <StarIcon filled className="size-3 shrink-0" />,
  },
  upset_watch: {
    label: "Upset watch",
    meaning: "a club at least 5 ladder places lower has a 40% chance or better",
    icon: <BoltIcon className="size-3 shrink-0" />,
  },
};

/** A game's marks under its ground: an icon and a label in an ink outline, as the wet tag (never fluoro: they pick out
 *  games, they aren't the model's tip). */
export function GameTags({ highlights = [] }: { highlights?: Highlight[] }) {
  if (!highlights.length) return null;
  return (
    <span className="flex flex-wrap gap-1 lg:pt-1">
      {highlights.map((h) => (
        <span key={h} data-tag={h} title={`${TAGS[h].label}: ${TAGS[h].meaning}`}
              className="inline-flex items-center gap-1 px-1 text-xs leading-[1.125rem] font-semibold whitespace-nowrap text-ink ring-1 ring-ink ring-inset">
          {TAGS[h].icon}
          {TAGS[h].label}
        </span>
      ))}
    </span>
  );
}

/** What the round's marks mean, under its games; nothing when no game has one. */
export function GameTagsKey({ games }: { games: Pick<Game, "highlights">[] }) {
  const shown = (Object.keys(TAGS) as Highlight[]).filter((h) => games.some((g) => g.highlights?.includes(h)));
  if (!shown.length) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-4 text-xs leading-5 text-muted">
      {shown.map((h) => (
        <span key={h}>
          <span className="inline-flex translate-y-[2px] text-ink">{TAGS[h].icon}</span>{" "}
          <span className="font-semibold text-ink">{TAGS[h].label}:</span>{" "}{TAGS[h].meaning}
        </span>
      ))}
      <Link href="/about#game-marks" className="font-semibold text-ink underline">How they&apos;re picked</Link>
    </p>
  );
}
