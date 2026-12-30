import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";

import ChangelogPage from "@/app/about/changelog/page";
import { CHANGELOG, changelogDate, SITE_LIVE } from "@/lib/changelog";

test("days are real dates, newest first, each once", () => {
  const dates = CHANGELOG.map((d) => d.date);
  for (const date of dates) expect(new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10)).toBe(date);
  expect(dates).toEqual([...new Set(dates)].sort().reverse());
  expect(dates).toContain(SITE_LIVE);
});

test("every link goes to a page that exists, and to a section on it", () => {
  for (const { href } of CHANGELOG.flatMap((d) => d.changes).flatMap((c) => c.link ?? [])) {
    const url = new URL(href, "http://site");
    const file = join(process.cwd(), "app", url.pathname, "page.tsx");
    expect(existsSync(file), href).toBe(true);
    if (url.hash) expect(readFileSync(file, "utf8"), href).toContain(`id="${url.hash.slice(1)}"`);
  }
});

test("a date reads as that calendar day", () => {
  expect(changelogDate("2026-12-09")).toBe("9 December 2026");
});

test("the page lists every change under its day", () => {
  render(<ChangelogPage />);
  expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent))
    .toEqual(CHANGELOG.map((d) => changelogDate(d.date)));
  expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(CHANGELOG.flatMap((d) => d.changes).length);
});
