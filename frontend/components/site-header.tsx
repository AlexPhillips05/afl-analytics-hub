"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { Logo } from "@/components/logo";
import { ThemeSwitcher } from "@/components/theme-switcher";

const NAV = [
  { href: "/", label: "Tips" },
  { href: "/ladder", label: "Ladder" },
  { href: "/ratings", label: "Ratings" },
  { href: "/brownlow", label: "Brownlow" },
  { href: "/fantasy", label: "Fantasy" },
  { href: "/about", label: "About" },
];

/**
 * The ink band: logo, navigation and colour mode. From lg it is one 56px row; narrower, the logo and colour mode
 * share the top row and the navigation gets its own row beneath (scrolling sideways if it ever runs out of room).
 * On the home page the season record continues the band below it.
 */
export function SiteHeader() {
  const pathname = usePathname();
  return (
    <header className="on-band bg-band text-band-ink">
      <div className="mx-auto flex w-full max-w-[90rem] flex-wrap items-center gap-x-8 px-4 sm:px-8 lg:h-14 lg:flex-nowrap lg:px-12">
        <Link href="/" className="flex h-14 shrink-0 items-center">
          <Logo />
        </Link>
        <nav
          aria-label="Main"
          className="order-last -mx-4 w-[calc(100%+2rem)] overflow-x-auto border-t border-band-rule px-4 sm:-mx-8 sm:w-[calc(100%+4rem)] sm:px-8 lg:order-none lg:mx-0 lg:w-auto lg:border-t-0 lg:px-0"
        >
          <ul className="flex gap-6 text-sm font-semibold whitespace-nowrap">
            {NAV.map(({ href, label }) => {
              const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={`inline-block border-b-[3px] focus-visible:-outline-offset-2 pt-3 pb-[0.5625rem] transition-colors duration-150 lg:pt-[1.125rem] lg:pb-[0.9375rem] ${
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
        <div className="ml-auto">
          <ThemeSwitcher />
        </div>
      </div>
    </header>
  );
}
