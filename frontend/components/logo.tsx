import type { SVGProps } from "react";

import { SITE_NAME } from "@/lib/site";

// The ball: a footy tilted 12 degrees, pointed at the left, its right tip just softened. Centred at (0, 0).
const BALL = "M-10.5 0C-5.775-6.75 5.775-6.588 10.133-.702Q10.553 0 10.133.702C5.775 6.588-5.775 6.75-10.5 0Z";
const POSTS = [
  { x: 1.5, y: 9, height: 13 },
  { x: 7.5, y: 2, height: 20 },
  { x: 13.5, y: 2, height: 20 },
  { x: 19.5, y: 9, height: 13 },
];

/**
 * The mark: a fluoro footy (the model's colour) behind the four posts at one end of a ground, goal posts tall and behind posts short. The
 * posts also read as a bar chart, which suits an analytics site. Each post has a thin band-coloured outline drawn
 * under its fill, so where it crosses the ball a small gap lifts the ball off the posts. Posts are chalk or ink via
 * currentColor; the mark sits on the ink band, whose colour the outline matches. (app/icon.svg is the same drawing
 * on an ink tile for the browser tab.)
 */
export function PostsMark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false" {...props}>
      <path d={BALL} transform="translate(12 9.5) rotate(-12)" className="fill-ball" />
      {POSTS.map(({ x, y, height }) => (
        <rect key={x} x={x} y={y} width="3" height={height} strokeWidth="1" paintOrder="stroke" className="stroke-band" />
      ))}
    </svg>
  );
}

/** Mark plus wordmark in the condensed jumper type. One line: on phones it grows with the screen to fill the
 * room beside the Menu button, reaching full size (32px) at about 400px. */
export function Logo() {
  return (
    <span className="flex items-center gap-2 sm:gap-2.5">
      <PostsMark className="size-[2.125rem] shrink-0 sm:size-10" />
      <span className="cond text-[clamp(1rem,calc(13.6vw-1.4rem),2rem)] leading-none tracking-wide whitespace-nowrap">
        <span className="sr-only">{SITE_NAME}</span>
        <span aria-hidden="true">
          Behind the Posts
        </span>
      </span>
    </span>
  );
}
