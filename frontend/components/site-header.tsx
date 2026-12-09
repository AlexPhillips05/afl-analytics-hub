"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { SITE_NAME } from "@/lib/site";

const NAV = [
  { href: "/", label: "Tips" },
  { href: "/about", label: "About" },
];

/** The ink band: wordmark and navigation. On the home page the season record continues the band below it. */
export function SiteHeader() {
  const pathname = usePathname();
  return (
    <header className="on-band bg-band text-band-ink">
      <div className="mx-auto flex h-14 w-full max-w-[90rem] items-center gap-8 px-4 sm:px-8 lg:px-12">
        <Link href="/" className="cond text-[1.375rem] leading-none tracking-wide">
          {SITE_NAME}
        </Link>
        <nav aria-label="Main" className="ml-auto sm:ml-0">
          <ul className="flex gap-6 text-sm font-semibold">
            {NAV.map(({ href, label }) => {
              const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={`inline-block border-b-[3px] pt-[1.125rem] pb-[0.9375rem] transition-colors duration-150 ${
                      active
                        ? "border-band-ink text-band-ink"
                        : "border-transparent text-band-muted hover:text-band-ink"
                    }`}
                  >
                    {label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </header>
  );
}
