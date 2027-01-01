import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";

import { GameTags, GameTagsKey } from "@/components/game-tags";

test("a game shows its marks, and nothing without any", () => {
  const { rerender, container } = render(<GameTags highlights={["game_of_round", "upset_watch"]} />);
  expect(screen.getByText("Game of the round")).toBeInTheDocument();
  expect(screen.getByText("Upset watch")).toBeInTheDocument();
  rerender(<GameTags />);
  expect(container).toBeEmptyDOMElement();
});

test("the key explains only the marks in the round", () => {
  const { rerender, container } = render(<GameTagsKey games={[{ highlights: ["upset_watch"] }, {}]} />);
  expect(screen.getByText("Upset watch:")).toBeInTheDocument();
  expect(screen.queryByText("Game of the round:")).toBeNull();
  rerender(<GameTagsKey games={[{ highlights: [] }]} />);
  expect(container).toBeEmptyDOMElement();
});
