import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test } from "vitest";

import { LadderRating } from "@/components/ladder-rating";
import { ScaleSwitch } from "@/components/scale-switch";

beforeEach(() => localStorage.clear());

type Props = Partial<React.ComponentProps<typeof LadderRating>>;

function cell(props: Props = {}) {
  render(
    <table>
      <tbody>
        <tr>
          <LadderRating className="" rating={1617.3} pointsPerElo={0.128} carriedInto={null} {...props} />
        </tr>
      </tbody>
    </table>,
  );
  return screen.getByRole("cell");
}

test("points by default, with the Elo as the alternate text", () => {
  const td = cell();
  expect(td).toHaveTextContent("+15.0, 1617 Elo");
  expect(td).toHaveAttribute("title", "1617 Elo");
});

test("a saved Elo choice shows Elo, with points as the alternate text", () => {
  localStorage.setItem("rating-scale", "elo");
  const td = cell();
  expect(td).toHaveTextContent("1617, +15.0 points vs average");
  expect(td).toHaveAttribute("title", "+15.0 points vs average");
});

test("no points scale: Elo with no alternate text, whatever is saved", () => {
  localStorage.setItem("rating-scale", "points");
  const td = cell({ pointsPerElo: null });
  expect(td).toHaveTextContent(/^1617$/);
  expect(td).not.toHaveAttribute("title");
});

test("before the season, the rating is described as carried into it", () => {
  const td = cell({ carriedInto: 2027 });
  expect(td).toHaveTextContent("+15.0, 1617 Elo, carried into 2027");
  expect(td).toHaveAttribute("title", "1617 Elo, carried into 2027");
});

test("no rating shows a dash", () => {
  const td = cell({ rating: null });
  expect(td).toHaveTextContent(/^–$/);
  expect(td).not.toHaveAttribute("title");
});

test("the switch changes the cell", async () => {
  const user = userEvent.setup();
  render(
    <>
      <ScaleSwitch pointsAvailable />
      <table>
        <tbody>
          <tr>
            <LadderRating className="" rating={1617.3} pointsPerElo={0.128} carriedInto={null} />
          </tr>
        </tbody>
      </table>
    </>,
  );

  await user.click(screen.getByRole("radio", { name: "Elo" }));
  expect(screen.getByRole("cell")).toHaveTextContent(/^1617,/);
});
