import type { SVGProps } from "react";

/** Six dots: the drag handle. */
export const GripIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" {...p}>
    <circle cx="6" cy="4" r="1.2" /><circle cx="10" cy="4" r="1.2" />
    <circle cx="6" cy="8" r="1.2" /><circle cx="10" cy="8" r="1.2" />
    <circle cx="6" cy="12" r="1.2" /><circle cx="10" cy="12" r="1.2" />
  </svg>
);
