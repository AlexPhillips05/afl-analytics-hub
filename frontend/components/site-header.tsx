"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { Logo } from "@/components/logo";
import { ThemeSwitcher } from "@/components/theme-switcher";

const NAV = [
  { href: "/", label: "Tips" },
  { href: "/about", label: "About" },
];

/** The ink band: wordmark, navigation and colour mode. On the home page the season record continues the band below it. */
export function SiteHeader() {
  const pathname = usePathname();
  return (
    <header className="on-band bg-band text-band-ink">
      <div className="mx-auto flex h-14 w-full max-w-[90rem] items-center gap-3 px-4 sm:gap-8 sm:px-8 lg:px-12">
        <Link href="/" className="shrink-0">
          <Logo />
        </Link>
        <nav aria-label="Main" className="ml-auto sm:ml-0">
          <ul className="flex gap-5 text-sm font-semibold sm:gap-6">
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
        <div className="sm:ml-auto">
          <ThemeSwitcher />
        </div>
      </div>
    </header>
  );
}
