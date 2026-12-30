import { fireEvent, render } from "@testing-library/react";
import { expect, test } from "vitest";

import { TopScrollbar } from "@/components/top-scrollbar";

test("the top bar mirrors the box's sideways scroll, and is hidden while the box fits", () => {
  const { container } = render(
    <TopScrollbar className="box"><table><tbody><tr><td>wide</td></tr></tbody></table></TopScrollbar>,
  );
  const bar = container.querySelector<HTMLElement>("[data-top-scrollbar]")!;
  const box = container.querySelector<HTMLElement>(".box")!;
  expect(bar).toHaveAttribute("aria-hidden", "true");
  expect(bar).toHaveClass("hidden");                    // jsdom lays nothing out: the box fits
  box.scrollLeft = 120;
  fireEvent.scroll(box);
  expect(bar.scrollLeft).toBe(120);
  bar.scrollLeft = 40;
  fireEvent.scroll(bar);
  // The box's echo of its own scroll is ignored once; a later scroll from the bar is followed.
  fireEvent.scroll(bar);
  expect(box.scrollLeft).toBe(40);
});

test("the bar's late echo never writes an old position back into the box (it stopped a swipe on phones)", async () => {
  const { container } = render(
    <TopScrollbar className="box"><table><tbody><tr><td>wide</td></tr></tbody></table></TopScrollbar>,
  );
  const bar = container.querySelector<HTMLElement>("[data-top-scrollbar]")!;
  const box = container.querySelector<HTMLElement>(".box")!;
  box.scrollLeft = 120;
  fireEvent.scroll(box);
  // The browser reports the bar's own scroll a frame later, when the swipe has already moved the box on.
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  box.scrollLeft = 160;
  fireEvent.scroll(bar);
  expect(box.scrollLeft).toBe(160);
  fireEvent.scroll(box);
  expect(bar.scrollLeft).toBe(160);
});

test("the bar's strip is there while the bar is hidden, so showing it moves nothing", () => {
  const { container } = render(<TopScrollbar className="box"><p>fits</p></TopScrollbar>);
  const strip = container.querySelector<HTMLElement>("[data-top-scrollbar-strip]")!;
  expect(strip.querySelector("[data-top-scrollbar]")).toHaveClass("hidden");
  expect(strip).toHaveClass("h-[18px]");
  expect(strip).not.toHaveClass("hidden");
});
