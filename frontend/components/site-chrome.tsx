"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** Pages that fill their tab: no site header or footer. */
const BARE = ["/draft-room"];

/** The site's header and footer around a page, left off the pages in BARE. */
export function SiteChrome({ header, footer, children }: { header: ReactNode; footer: ReactNode; children: ReactNode }) {
  const bare = BARE.includes(usePathname());
  return <>{bare ? null : header}{children}{bare ? null : footer}</>;
}
