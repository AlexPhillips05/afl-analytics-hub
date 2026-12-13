import type { CSSProperties } from "react";

import { isPale, readableTextOn } from "@/lib/color";
import { percent } from "@/lib/format";
import { fieldColours, type Team } from "@/lib/teams";

function fieldStyle(colour: string, extra?: CSSProperties): CSSProperties {
  // A pale field (a white clash colour) gets an ink edge in light mode so it holds against chalk.
  const edge = isPale(colour) ? "var(--field-edge-pale)" : "var(--field-edge)";
  return { background: colour, color: readableTextOn(colour), boxShadow: `inset 0 0 0 1px ${edge}`, ...extra };
}

/**
 * One club's field contents. Each field is a size container: the code shows inside from 4rem wide, the name from
 * 8.5rem (`wideNames`: 11.5rem, room for the longest short name, for narrower layouts such as the Brownlow games), and a
 * name is dropped rather than truncated. Narrower than 4rem, the code steps out of the field into the lane beside the
 * bar, in ink, so every club is always named, never identified by colour alone.
 */
function Side({ team, align, wideNames }: { team: Team; align: "start" | "end"; wideNames: boolean }) {
  const end = align === "end";
  return (
    <>
      <span className={`flex h-full min-w-0 items-center gap-2 overflow-hidden px-2.5 sm:px-3.5 ${end ? "flex-row-reverse" : ""}`}>
        <span className="cond hidden shrink-0 text-[1.625rem] leading-none @[4rem]:inline">{team.code}</span>
        {/* A short name that is just the code again ("GWS") isn't repeated. */}
        {team.short === team.code ? null : (
          <span
            className={`hidden whitespace-nowrap text-sm font-semibold ${
              wideNames ? "@[11.5rem]:inline" : "@[8.5rem]:inline"
            }`}
          >
            {team.short}
          </span>
        )}
      </span>
      <span
        aria-hidden="true"
        className={`cond absolute top-1/2 -translate-y-1/2 text-xl leading-none text-ink @[4rem]:hidden ${
          end ? "left-full pl-1.5" : "right-full pr-1.5"
        }`}
      >
        {team.code}
      </span>
    </>
  );
}

/**
 * The signature: home club colour from the left, away from the right, meeting at the win-probability seam. Every
 * row's 50% point sits on one shared dashed axis, so a round's confidence reads as a single shape. A lane either
 * side of the bar (always reserved, so the axis stays centred) takes a code that no longer fits its field. When the
 * two primaries clash, the away club wears its clash colour (lib/teams.ts fieldColours). `row` staggers the seam.
 */
export function TeamFields({
  home,
  away,
  homeWinProb,
  row = 0,
  wideNames = false,
}: {
  home: Team;
  away: Team;
  homeWinProb: number;
  row?: number;
  wideNames?: boolean; // show a club's name only from 11.5rem (fields in narrow columns)
}) {
  const p = Math.min(Math.max(homeWinProb, 0), 1);
  const colours = fieldColours(home, away);
  return (
    <div
      role="img"
      aria-label={`${home.name} ${percent(p)}, ${away.name} ${percent(1 - p)}`}
      className="flex h-12 w-full px-10 md:h-11"
    >
      <div className="relative flex h-full flex-1">
        <span
          className="seam-field @container relative z-[1] flex h-full"
          style={fieldStyle(colours.home, { width: `${p * 100}%`, "--row": row } as CSSProperties)}
        >
          <Side team={home} align="start" wideNames={wideNames} />
          <span
            aria-hidden="true"
            className="absolute -top-1 -right-[3px] -bottom-1 z-[2] w-[6px] bg-marker ring-[1.5px] ring-marker-ink"
          />
        </span>
        <span className="@container relative flex h-full min-w-0 flex-1 justify-end" style={fieldStyle(colours.away)}>
          <Side team={away} align="end" wideNames={wideNames} />
        </span>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-1/2 z-[1] border-l-2 border-dashed border-white/70 mix-blend-difference"
        />
      </div>
    </div>
  );
}
