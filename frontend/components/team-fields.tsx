import type { CSSProperties } from "react";

import { readableTextOn } from "@/lib/color";
import { percent } from "@/lib/format";
import type { Team } from "@/lib/teams";

function Side({ team, share, align }: { team: Team; share: number; align: "start" | "end" }) {
  // Names show wherever the field is wide enough (container query on the field), codes down to about 11%.
  const roomForCode = share >= 0.11;
  return (
    <span
      className={`flex h-full min-w-0 items-center gap-2 overflow-hidden px-2.5 sm:px-3.5 ${
        align === "end" ? "flex-row-reverse" : ""
      }`}
    >
      {roomForCode ? <span className="cond shrink-0 text-[1.625rem] leading-none">{team.code}</span> : null}
      <span className="hidden truncate text-sm font-semibold @[8.5rem]:inline">{team.short}</span>
    </span>
  );
}

/**
 * The signature: home club colour from the left, away from the right, meeting at the win-probability seam. Every
 * row's 50% point sits on one shared dashed axis, so a round's confidence reads as a single shape. `row` staggers
 * the seam's arrival.
 */
export function TeamFields({
  home,
  away,
  homeWinProb,
  row = 0,
}: {
  home: Team;
  away: Team;
  homeWinProb: number;
  row?: number;
}) {
  const p = Math.min(Math.max(homeWinProb, 0), 1);
  return (
    <div
      role="img"
      aria-label={`${home.name} ${percent(p)}, ${away.name} ${percent(1 - p)}`}
      className="relative flex h-12 w-full md:h-11"
    >
      <span
        className="seam-field @container relative z-[1] flex h-full shadow-[inset_0_0_0_1px_var(--field-edge)]"
        style={{ width: `${p * 100}%`, background: home.colour, color: readableTextOn(home.colour), "--row": row } as CSSProperties}
      >
        <Side team={home} share={p} align="start" />
        <span
          aria-hidden="true"
          className="absolute -top-1 -right-[3px] -bottom-1 z-[2] w-[6px] bg-marker ring-[1.5px] ring-ink"
        />
      </span>
      <span
        className="@container flex h-full min-w-0 flex-1 justify-end shadow-[inset_0_0_0_1px_var(--field-edge)]"
        style={{ background: away.colour, color: readableTextOn(away.colour) }}
      >
        <Side team={away} share={1 - p} align="end" />
      </span>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-1/2 z-[1] border-l-2 border-dashed border-white/70 mix-blend-difference"
      />
    </div>
  );
}
