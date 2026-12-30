import { render } from "@testing-library/react";
import { expect, test } from "vitest";

import { TeamFields } from "@/components/team-fields";
import { team } from "@/lib/teams";

test("each club's guernsey caps its own field, the clash colour included, and stays out of a sliver of a field", () => {
  const { container } = render(<TeamFields home={team("Sydney")} away={team("St Kilda")} homeWinProb={0.6} />);
  const caps = [...container.querySelectorAll<HTMLElement>("[data-guernsey]")];
  expect(caps.map((c) => c.dataset.guernsey)).toEqual(["SYD", "STK"]);
  expect(caps[1].closest(".\\@container")).toHaveStyle({ backgroundColor: team("St Kilda").clash });
  // Hidden until the field is 38px wide.
  for (const cap of caps) expect(cap).toHaveClass("hidden", "@[2.375rem]:block");
});

test("a club without a drawing has no cap, and is still named", () => {
  const { container } = render(<TeamFields home={team("Tasmania")} away={team("Geelong")} homeWinProb={0.4} />);
  expect(container.querySelectorAll("[data-guernsey]")).toHaveLength(1);
  expect(container).toHaveTextContent("TAS");
});
