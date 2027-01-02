import { render, screen, within } from "@testing-library/react";
import { expect, test } from "vitest";

import { ClassicSwitch } from "@/components/classic/classic-switch";

const links = () => within(screen.getByRole("navigation", { name: "Classic views" })).getAllByRole("link");

test.each([
  ["squad", "Squad"],
  ["prices", "Prices"],
] as const)("on %s: both views are linked and %s is current", (on, current) => {
  render(<ClassicSwitch on={on} />);
  expect(links().map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
    ["Squad", "/fantasy/classic"],
    ["Prices", "/fantasy/classic/prices"],
  ]);
  expect(links().filter((a) => a.getAttribute("aria-current") === "page").map((a) => a.textContent)).toEqual([current]);
});
