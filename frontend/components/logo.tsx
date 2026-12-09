import type { SVGProps } from "react";

import { SITE_NAME } from "@/lib/site";

/**
 * The mark: the four posts at one end of a footy ground, goal posts tall and behind posts short, evenly spaced. It
 * reads as a bar chart too, which suits an analytics site. Square-cut and flat like the rest of the system; ink or
 * chalk via currentColor. (app/icon.svg is the same drawing on an ink tile for the browser tab.)
 */
export function PostsMark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false" {...props}>
      <rect x="1.5" y="9" width="3" height="13" />
      <rect x="7.5" y="2" width="3" height="20" />
      <rect x="13.5" y="2" width="3" height="20" />
      <rect x="19.5" y="9" width="3" height="13" />
    </svg>
  );
}

/** Mark plus wordmark in the condensed jumper type. Two lines on phones, one from sm. */
export function Logo() {
  return (
    <span className="flex items-center gap-2 sm:gap-2.5">
      <PostsMark className="size-6 shrink-0 sm:size-7" />
      <span className="cond text-[1.0625rem] leading-[0.9] tracking-wide sm:text-[1.375rem] sm:leading-none sm:whitespace-nowrap">
        <span className="sr-only">{SITE_NAME}</span>
        <span aria-hidden="true">
          Behind the <br className="sm:hidden" />
          Posts
        </span>
      </span>
    </span>
  );
}
