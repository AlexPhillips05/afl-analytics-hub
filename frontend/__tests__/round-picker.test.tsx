import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { beforeEach, expect, test, vi } from "vitest";

import { RoundPicker, Select } from "@/components/round-picker";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

beforeEach(() => push.mockClear());

function renderPicker() {
  render(
    <RoundPicker
      seasons={[
        { season: 2027, sources: ["live"] },
        { season: 2026, sources: ["backtest"] },
      ]}
      rounds={[
        { round_number: 1, round_name: "Round 1" },
        { round_number: 2, round_name: "Round 2" },
      ]}
      season={2027}
      round={1}
    />,
  );
}

test("shows the current season and round, and labels backtest seasons", () => {
  renderPicker();

  expect(screen.getByRole("combobox", { name: "Season" })).toHaveValue("2027");
  expect(screen.getByRole("combobox", { name: "Round" })).toHaveValue("1");
  expect(screen.getByRole("option", { name: "2026 (backtest)" })).toBeInTheDocument();
});

test("choosing a season or round updates the URL", async () => {
  const user = userEvent.setup();
  renderPicker();

  await user.selectOptions(screen.getByRole("combobox", { name: "Season" }), "2026");
  expect(push).toHaveBeenLastCalledWith("/?season=2026");

  await user.selectOptions(screen.getByRole("combobox", { name: "Round" }), "2");
  expect(push).toHaveBeenLastCalledWith("/?season=2027&round=2");
});

test("a choice made before the page's code runs is acted on once it does", () => {
  const onChange = vi.fn();
  const select = (
    <Select label="Round" value={1} onChange={onChange}>
      <option value={1}>Round 1</option>
      <option value={2}>Round 2</option>
    </Select>
  );
  const container = document.body.appendChild(document.createElement("div"));
  container.innerHTML = renderToString(select);
  container.querySelector("select")!.value = "2";
  render(select, { container, hydrate: true });

  expect(onChange).toHaveBeenCalledExactlyOnceWith("2");
});

test("nothing is chosen on its own when the page starts up", () => {
  renderPicker();
  expect(push).not.toHaveBeenCalled();
});
