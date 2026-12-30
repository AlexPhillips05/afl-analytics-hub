import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";

import SupportPage from "@/app/about/support/page";
import { SiteFooter } from "@/components/site-footer";
import { KOFI_URL } from "@/lib/site";

test("the support page links to Ko-fi in a new tab", () => {
  render(<SupportPage />);
  const link = screen.getByRole("link", { name: "Support us on Ko-fi (opens in a new tab)" });
  expect(link).toHaveAttribute("href", KOFI_URL);
  expect(link).toHaveAttribute("rel", "noopener noreferrer");
});

test("the footer links to the support page", () => {
  render(<SiteFooter />);
  expect(screen.getByRole("link", { name: "Support the site" })).toHaveAttribute("href", "/about/support");
});
