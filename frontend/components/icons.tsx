// Drawn icons: one 16px grid, 2px square-capped strokes, currentColor. Decorative unless given a label.
import type { SVGProps } from "react";

function Icon({ children, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  );
}

export const TickIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}>
    <path d="M3 8.5 6.5 12 13 4.5" />
  </Icon>
);

export const CrossIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}>
    <path d="M4 4l8 8M12 4l-8 8" />
  </Icon>
);

export const EqualsIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}>
    <path d="M3.5 6h9M3.5 10.5h9" />
  </Icon>
);

export const LockIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}>
    <path d="M3.5 7.5h9v6.5h-9z" />
    <path d="M5.5 7.5V5a2.5 2.5 0 0 1 5 0v2.5" />
  </Icon>
);

export const ChevronIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}>
    <path d="M4 6l4 4 4-4" />
  </Icon>
);

/** Two panels beside each other, and one above the other: the draft room's layouts. */
export const SideBySideIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}>
    <path d="M2 3h4v10H2zM10 3h4v10h-4z" />
  </Icon>
);

export const StackedIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}>
    <path d="M2 2h12v4H2zM2 10h12v4H2z" />
  </Icon>
);

/** The mock draft's controls: solid, as on a player. */
export const PauseIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}>
    <path d="M3 2h3.5v12H3zM9.5 2H13v12H9.5z" fill="currentColor" stroke="none" />
  </Icon>
);

export const PlayIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}>
    <path d="M3.5 1.5 14 8 3.5 14.5z" fill="currentColor" stroke="none" />
  </Icon>
);

export const FastForwardIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}>
    <path d="M1 2.5 8 8l-7 5.5zM8 2.5 15 8l-7 5.5z" fill="currentColor" stroke="none" />
  </Icon>
);

export const UndoIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}>
    <path d="M5.5 2.5 2.5 5.5l3 3M3 5.5h6.5a4 4 0 0 1 0 8H5" />
  </Icon>
);

/** A loudspeaker, with sound coming out of it or crossed off. */
export const SoundIcon = ({ on, ...p }: SVGProps<SVGSVGElement> & { on: boolean }) => (
  <Icon {...p}>
    <path d="M1 5.5h3L8 2v12l-4-3.5H1z" fill="currentColor" stroke="none" />
    <path d={on ? "M10.5 6v4M13.5 4v8" : "M11 6l3.5 4M14.5 6 11 10"} strokeWidth="1.75" />
  </Icon>
);

/** A doorway and an arrow out of it. */
export const LeaveIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}>
    <path d="M6.5 2H2v12h4.5M6.5 8h7M11 5l3 3-3 3" />
  </Icon>
);

export const ArrowIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}>
    <path d="M2.5 8h10M9 4.5 12.5 8 9 11.5" />
  </Icon>
);

export const PlusIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}>
    <path d="M8 3v10M3 8h10" />
  </Icon>
);

export const MinusIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}>
    <path d="M3 8h10" />
  </Icon>
);

export const SunIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}>
    <path d="M5.5 5.5h5v5h-5z" />
    <path d="M8 1v2M8 13v2M1 8h2M13 8h2M3 3l1.2 1.2M11.8 11.8 13 13M13 3l-1.2 1.2M4.2 11.8 3 13" />
  </Icon>
);

export const MoonIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}>
    <path d="M13.5 9.5A6 6 0 0 1 6.5 2.5a6 6 0 1 0 7 7z" />
  </Icon>
);

/** A medal: two angled ribbon straps over a round medal. */
export const MedalIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}>
    {/* Two ribbon straps and a solid disc with an inner ring, so it reads as a medal at 16px, not a glyph. */}
    <path d="M3.5 0.5h3l2 5.5h-3zM12.5 0.5h-3l-2 5.5h3z" fill="currentColor" stroke="none" />
    <circle cx="8" cy="10.5" r="5" fill="currentColor" stroke="none" />
    <circle cx="8" cy="10.5" r="2.75" fill="none" stroke="var(--ground)" strokeWidth="1.25" />
  </Icon>
);

/** A star: a player queued in the mock draft; filled when he is. */
export const StarIcon = ({ filled, ...p }: SVGProps<SVGSVGElement> & { filled: boolean }) => (
  <Icon {...p}>
    <path d="M8 1.8 9.9 5.9 14.4 6.4 11 9.4 12 13.8 8 11.5 4 13.8 5 9.4 1.6 6.4 6.1 5.9Z" strokeWidth="1.5"
          fill={filled ? "currentColor" : "none"} />
  </Icon>
);

/** A magnifier: a lens and a square-capped handle (search fields). */
export const SearchIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}>
    <circle cx="6.75" cy="6.75" r="4.25" />
    <path d="M10 10l3.5 3.5" />
  </Icon>
);

/** Three bars, as the goal and behind posts laid flat: opens the site menu on narrow screens. */
export const MenuIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}>
    <path d="M2 3.5h12M2 8h12M2 12.5h12" />
  </Icon>
);

/**
 * A rain cloud: the wet-weather tag. The cloud on the grid's upper two thirds, three slanted strokes of rain below with
 * round caps (the one exception to the square caps, so the rain reads as falling drops; developer's call 2026-12-25).
 */
export const RainCloudIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}>
    <path d="M4.5 9.5h7.25a2.75 2.75 0 0 0 0-5.5h-.4A3.75 3.75 0 0 0 4.2 5.1 2.25 2.25 0 0 0 4.5 9.5Z" />
    <path d="M4.9 12.3 4.1 14.2M8.4 12.3 7.6 14.2M11.9 12.3 11.1 14.2" strokeLinecap="round" />
  </Icon>
);

/** Import and export a file: an arrow down into a tray, and up out of it. */
export const ImportIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}>
    <path d="M8 1.5v7.5M5 6.5l3 3 3-3M2 10.5V14h12v-3.5" />
  </Icon>
);

export const ExportIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}>
    <path d="M8 10V2M5 4.5l3-3 3 3M2 10.5V14h12v-3.5" />
  </Icon>
);

/** Hot: a solid flame with an open heart. */
export const FlameIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}>
    <path fill="currentColor" stroke="none" fillRule="evenodd"
          d="M8.6 0.6C9 3.4 13.2 5.4 13.2 9.9C13.2 13.2 11 15.4 8 15.4C5 15.4 2.8 13.2 2.8 10.2C2.8 8 4 6.6 4.8 5.2C5.2 6.2 5.7 6.9 6.5 7.4C6.6 4.9 7 2.6 8.6 0.6ZM8.1 9C7.4 10.3 6.2 10.9 6.2 12.2C6.2 13.3 7 14 8 14C9 14 9.8 13.3 9.8 12.2C9.8 10.9 8.8 10.2 8.1 9Z" />
  </Icon>
);

/** Cold: a six-armed snowflake. */
export const SnowflakeIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon strokeWidth="1.5" {...p}>
    <path d="M8 1.5V14.5M2.4 4.75 13.6 11.25M13.6 4.75 2.4 11.25M6.2 2.6 8 4.3 9.8 2.6M6.2 13.4 8 11.7 9.8 13.4M2.3 7.1 4.7 6.1 4.4 3.6M13.7 8.9 11.3 9.9 11.6 12.4M13.7 7.1 11.3 6.1 11.6 3.6M2.3 8.9 4.7 9.9 4.4 12.4" />
  </Icon>
);

/** Upset watch: a lightning bolt. */
export const BoltIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}>
    <path d="M9.5 0.5 2.5 9h4.25L5.5 15.5 13.5 6.5H8.75z" fill="currentColor" stroke="none" />
  </Icon>
);

/** Two arrows passing: a toss-up, somebody else would do nearly as well. */
export const TossUpIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon strokeWidth="2" {...p}>
    <path d="M2 5.25H13.5M10.5 2.25 13.5 5.25 10.5 8.25M14 10.75H2.5M5.5 7.75 2.5 10.75 5.5 13.75" />
  </Icon>
);

/** A pencil: a player whose numbers the visitor changed. */
export const PencilIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}>
    <path d="M2.5 13.5V10.5L10.5 2.5L13.5 5.5L5.5 13.5Z" />
  </Icon>
);
