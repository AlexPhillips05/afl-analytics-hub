"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";

import { ABOUT_PAGES } from "@/components/about-nav";
import { FANTASY_PAGES } from "@/components/fantasy-nav";
import { ChevronIcon, CrossIcon, MenuIcon } from "@/components/icons";
import { Logo } from "@/components/logo";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { CONTACT_EMAIL } from "@/lib/site";

type Page = { href: string; label: string };

const NAV: (Page & { pages?: Page[] })[] = [
  { href: "/", label: "Tips" },
  { href: "/ladder", label: "Ladder" },
  { href: "/ratings", label: "Ratings" },
  { href: "/brownlow", label: "Brownlow" },
  { href: "/fantasy", label: "Fantasy", pages: FANTASY_PAGES },
  { href: "/about", label: "About", pages: ABOUT_PAGES },
];

const inSection = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));
const MENU_ID = "site-menu";

/**
 * The ink band: logo, navigation and colour mode. From lg it is one 56px row with the sections inline. Narrower, the
 * row holds only the logo and a Menu button; the menu opens in the band below it (in the page, not over it) and lists
 * every section with its sub-pages, then colour mode and Contact. It closes on Escape, on Close, and when a page is chosen.
 * On the home page the season record continues the band below it.
 */
export function SiteHeader() {
  const pathname = usePathname();
  // Open for the page it was opened on: navigating anywhere closes it, with no effect needed.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const button = useRef<HTMLButtonElement>(null);
  const close = (refocus: boolean) => {
    setOpenOn(null);
    if (refocus) button.current?.focus();
  };

  return (
    <header className="on-band bg-band text-band-ink"
            onKeyDown={(e) => { if (open && e.key === "Escape") close(true); }}>
      <div className="mx-auto flex h-14 w-full max-w-[90rem] items-center gap-x-3 px-4 sm:px-8 lg:gap-x-8 lg:px-12">
        <Link href="/" className="flex h-14 shrink-0 items-center">
          <Logo />
        </Link>
        <nav aria-label="Main" className="hidden lg:block">
          <ul className="flex gap-6 text-sm font-semibold whitespace-nowrap">
            {NAV.map(({ href, label }) => {
              const active = inSection(pathname, href);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={`inline-block border-b-[3px] pt-[1.125rem] pb-[0.9375rem] transition-colors duration-150
                      focus-visible:-outline-offset-2 ${
                      active ? "border-band-ink text-band-ink" : "border-transparent text-band-muted hover:text-band-ink"
                    }`}
                  >
                    {label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="ml-auto flex items-center">
          <div className="hidden lg:block"><ThemeSwitcher /></div>
          <button
            ref={button}
            type="button"
            aria-expanded={open}
            aria-controls={MENU_ID}
            onClick={() => setOpenOn(open ? null : pathname)}
            className={`flex h-8 items-center gap-2 px-2.5 text-sm font-semibold text-band-ink ring-[1.5px] ring-inset
              transition-colors duration-150 hover:ring-band-ink focus-visible:outline-2 focus-visible:outline-offset-2
              focus-visible:outline-band-ink sm:h-9 lg:hidden ${open ? "ring-band-ink" : "ring-band-rule"}`}
          >
            {open ? <CrossIcon className="size-3.5" /> : <MenuIcon className="size-3.5" />}
            {open ? "Close" : "Menu"}
          </button>
        </div>
      </div>
      {/* The key starts each opening afresh: only the current section unfolded. */}
      <SiteMenu key={String(open)} open={open} pathname={pathname} onChoose={() => close(false)} />
    </header>
  );
}

/**
 * The narrow-screen menu: sections as 48px ruled rows. A section with sub-pages is a button that unfolds them, indented
 * beneath it (its own first page is among them); the section the reader is in starts unfolded.
 */
function SiteMenu({ open, pathname, onChoose }: { open: boolean; pathname: string; onChoose: () => void }) {
  // Sections the reader has folded or unfolded; the rest follow the default.
  const [chosen, setChosen] = useState<Record<string, boolean>>({});
  const mark = (active: boolean) => (active
    ? "border-band-ink text-band-ink"
    : "border-transparent text-band-muted hover:text-band-ink");
  return (
    <div id={MENU_ID} hidden={!open} className="border-t border-band-rule lg:hidden">
      <nav aria-label="Main" className="mx-auto w-full max-w-[90rem] px-4 pb-5 sm:px-8">
        <ul>
          {NAV.map(({ href, label, pages }) => {
            const section = inSection(pathname, href);
            const unfolded = chosen[href] ?? section;
            const listId = `${MENU_ID}-${label.toLowerCase()}`;
            const name = (
              <span className={`border-b-[3px] pt-[3px] transition-colors duration-150 ${mark(section)}`}>{label}</span>
            );
            return (
              <li key={href} className="border-b border-band-rule">
                {pages ? (
                  <button type="button" aria-expanded={unfolded} aria-controls={unfolded ? listId : undefined}
                          aria-current={section ? "true" : undefined}
                          onClick={() => setChosen((c) => ({ ...c, [href]: !unfolded }))}
                          className="flex h-12 w-full items-center justify-between text-base font-semibold focus-visible:-outline-offset-2">
                    {name}
                    <ChevronIcon className={`mr-1 size-3.5 text-band-muted transition-transform duration-150 ${
                      unfolded ? "rotate-180" : ""}`} />
                  </button>
                ) : (
                  <Link href={href} onClick={onChoose} aria-current={section ? "page" : undefined}
                        className="flex h-12 items-center text-base font-semibold focus-visible:-outline-offset-2">
                    {name}
                  </Link>
                )}
                {pages && unfolded ? (
                  <ul id={listId} className="-mt-1 grid pb-3 pl-4 sm:flex sm:flex-wrap sm:gap-x-8">
                    {pages.map((page) => {
                      const active = pathname === page.href;
                      return (
                        <li key={page.href}>
                          <Link href={page.href} onClick={onChoose} aria-current={active ? "page" : undefined}
                                className="flex h-10 items-center text-sm font-semibold focus-visible:-outline-offset-2">
                            <span className={`border-b-[3px] pt-[3px] transition-colors duration-150 ${mark(active)}`}>
                              {page.label}
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>
        <div className="flex items-center gap-3 border-b border-band-rule py-3">
          <span aria-hidden="true" className="text-sm font-semibold text-band-muted">Colour mode</span>
          <ThemeSwitcher />
        </div>
        <p className="flex flex-wrap items-baseline gap-x-2 pt-4 text-sm">
          <span className="font-semibold text-band-muted">Contact</span>
          <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-band-ink underline underline-offset-2">
            {CONTACT_EMAIL}
          </a>
        </p>
      </nav>
    </div>
  );
}
