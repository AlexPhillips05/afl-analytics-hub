import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";

import { FINAL, LadderRoundPicker } from "@/components/ladder-round-picker";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const options = () => screen.getAllByRole("option").map((o) => o.textContent);

test("a select of the stored rounds, the chosen one selected; choosing keeps the sort", () => {
  render(<LadderRoundPicker season={2024} round={8} rounds={[-1, 0, 1, 8]}
                            sort={{ key: "finals", dir: "desc", isDefault: false }} defaultKey="pts" />);
  expect(screen.queryByRole("navigation")).toBeNull();
  const select = screen.getByRole("combobox", { name: "After round" });
  expect(select).toHaveValue("8");
  expect(options()).toEqual(["Pre-season", "Opening Round", "Round 1", "Round 8"]);
  fireEvent.change(select, { target: { value: "-1" } });
  expect(push).toHaveBeenCalledWith("/ladder?season=2024&round=-1&sort=finals&dir=desc", { scroll: false });
});

test("a round not in the list shows a disabled prompt", () => {
  render(<LadderRoundPicker season={2024} round={FINAL} rounds={[-1, 0, 1]}
                            sort={{ key: "pts", dir: "desc", isDefault: true }} defaultKey="pts" />);
  expect(screen.getByRole("combobox")).toHaveValue(String(FINAL));
  expect(screen.getByRole("option", { name: "Choose a round" })).toBeDisabled();
});

test("a complete season ends with its final round, which opens the final ladder", () => {
  render(<LadderRoundPicker season={2026} round={FINAL} rounds={[-1, 23]} finalRound={24}
                            sort={{ key: "finals", dir: "desc", isDefault: false }} defaultKey="pts" />);
  const select = screen.getByRole("combobox");
  expect(options()).toEqual(["Pre-season", "Round 23", "Round 24 (final ladder)"]);
  expect(select).toHaveValue(String(FINAL));
  fireEvent.change(select, { target: { value: "23" } });
  expect(push).toHaveBeenCalledWith("/ladder?season=2026&round=23&sort=finals&dir=desc", { scroll: false });
  fireEvent.change(select, { target: { value: String(FINAL) } });
  expect(push).toHaveBeenCalledWith("/ladder?season=2026&sort=finals&dir=desc", { scroll: false });
});

test("no second entry when the final round already has a stored projection", () => {
  render(<LadderRoundPicker season={2027} round={24} rounds={[-1, 23, 24]} finalRound={24}
                            sort={{ key: "pts", dir: "desc", isDefault: true }} defaultKey="pts" />);
  expect(options()).toEqual(["Pre-season", "Round 23", "Round 24"]);
});
