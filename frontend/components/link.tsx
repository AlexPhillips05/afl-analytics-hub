import NextLink from "next/link";
import type { ComponentProps } from "react";

/**
 * The site's link: next/link without prefetching. next/link loads every link that scrolls into view ahead of time, and
 * each of those runs a function on Vercel (sort heads, filters and rows made 20 to 50 per page, against the free
 * plan's limits). The main menu and the section tabs (site-header, sub-nav) use next/link itself, so moving between
 * pages stays instant.
 */
export default function Link(props: ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={false} {...props} />;
}
