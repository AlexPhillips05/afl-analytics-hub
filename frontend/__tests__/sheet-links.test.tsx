import { createEvent, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";

import { SheetLinks } from "@/components/sheet-links";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

beforeEach(() => push.mockClear());

function setup() {
  render(
    <SheetLinks>
      <a href="/brownlow?games=3#game-1" data-sheet-link=""><span>2.9</span></a>
      <a href="/other">Other</a>
    </SheetLinks>,
  );
}

test("a tap anywhere in a cell's link navigates in the page", () => {
  setup();
  const cell = screen.getByText("2.9");
  const click = createEvent.click(cell);
  fireEvent(cell, click);
  expect(push).toHaveBeenCalledExactlyOnceWith("/brownlow?games=3#game-1");
  expect(click.defaultPrevented).toBe(true);
});

test("new-tab clicks and other links are left to the browser", () => {
  setup();
  fireEvent.click(screen.getByText("2.9"), { ctrlKey: true });
  fireEvent.click(screen.getByText("2.9"), { metaKey: true });
  fireEvent.click(screen.getByText("Other"));
  expect(push).not.toHaveBeenCalled();
});
