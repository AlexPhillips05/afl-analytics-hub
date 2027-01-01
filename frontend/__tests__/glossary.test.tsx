import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";

import GlossaryPage from "@/app/about/glossary/page";
import { GLOSSARY } from "@/lib/glossary";

const terms = GLOSSARY.flatMap((g) => g.terms);

test("the page lists every term", () => {
  render(<GlossaryPage />);
  for (const { term } of terms) expect(screen.getByText(term, { selector: "dt" })).toBeInTheDocument();
});

test("no term is listed twice and each group is in order", () => {
  expect(new Set(terms.map((t) => t.term)).size).toBe(terms.length);
  for (const group of GLOSSARY) {
    const names = group.terms.map((t) => t.term);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" })));
  }
});

test("every link goes to a section that exists", () => {
  for (const { link } of terms) {
    if (!link) continue;
    const [page, id] = link.href.split("#");
    const file = path.join(process.cwd(), "app", page, "page.tsx");
    expect(existsSync(file), file).toBe(true);
    expect(readFileSync(file, "utf8"), link.href).toContain(`id="${id}"`);
  }
});
