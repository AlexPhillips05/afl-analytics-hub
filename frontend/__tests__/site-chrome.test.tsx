import { render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";

import { SiteChrome } from "@/components/site-chrome";

const path = vi.hoisted(() => ({ now: "/fantasy" }));
vi.mock("next/navigation", () => ({ usePathname: () => path.now }));
const page = () => render(<SiteChrome header={<header>Head</header>} footer={<footer>Foot</footer>}>Page</SiteChrome>);

test("every page has the header and footer except the draft room", () => {
  const first = page();
  expect(screen.getByText("Head")).toBeInTheDocument();
  expect(screen.getByText("Foot")).toBeInTheDocument();
  first.unmount();
  path.now = "/draft-room";
  page();
  expect(screen.getByText("Page")).toBeInTheDocument();
  expect(screen.queryByText("Head")).toBeNull();
  expect(screen.queryByText("Foot")).toBeNull();
});
