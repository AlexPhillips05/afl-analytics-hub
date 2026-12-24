import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";

import { DraftBar } from "@/components/draft/draft-bar";
import { emptyDraft } from "@/lib/draft/types";

const setup = (over = {}) => {
  const dispatch = vi.fn();
  const onExport = vi.fn();
  const state = { ...emptyDraft(), chosen: true, picks: [{ player_id: "a", kind: "taken" as const }], ...over };
  render(<DraftBar state={state} dispatch={dispatch} notice="none" takenCount={1} onExport={onExport} hasList={false} />);
  return { dispatch, onExport, user: userEvent.setup() };
};

test("show taken, undo and export (the VORP basis is a page setting, not on the bar)", async () => {
  const { dispatch, onExport, user } = setup();
  expect(screen.queryByRole("button", { name: "Per game" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Show taken (1)" }));
  expect(dispatch).toHaveBeenCalledWith({ type: "settings", settings: { showTaken: true } });
  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect(dispatch).toHaveBeenCalledWith({ type: "undo" });
  await user.click(screen.getByRole("button", { name: "Export CSV" }));
  expect(onExport).toHaveBeenCalled();
});

test("Clear draft asks first", async () => {
  const { dispatch, user } = setup();
  await user.click(screen.getByRole("button", { name: "Clear draft" }));
  expect(dispatch).not.toHaveBeenCalledWith({ type: "clear" });
  await user.click(screen.getByRole("button", { name: "Clear 1 pick" }));
  expect(dispatch).toHaveBeenCalledWith({ type: "clear" });
});

test("Imported is offered only with saved rankings; Missing players only under Yours", async () => {
  setup();
  expect(screen.getByRole("button", { name: "Imported" })).toBeDisabled();
  expect(screen.queryByText("Missing players")).toBeNull();
});

test("Undo and Clear are disabled with no picks; the unavailable notice shows", () => {
  const dispatch = vi.fn();
  render(
    <DraftBar state={{ ...emptyDraft(), chosen: true }} dispatch={dispatch} notice="unavailable" takenCount={0}
              onExport={vi.fn()} hasList={false} />,
  );
  expect(screen.getByRole("button", { name: "Undo" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Clear draft" })).toBeDisabled();
  expect(screen.getByText(/won.t be saved/)).toBeInTheDocument();
});

test("Rankings choice: Model · My list · Imported; My list needs a saved list", () => {
  const dispatch = vi.fn();
  const state = { ...emptyDraft(), chosen: true };
  const { rerender } = render(<DraftBar state={state} dispatch={dispatch} notice="none" takenCount={0} onExport={vi.fn()} hasList={false} />);
  expect(screen.getByRole("button", { name: "Model" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "My list" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Imported" })).toBeDisabled();
  rerender(<DraftBar state={state} dispatch={dispatch} notice="none" takenCount={0} onExport={vi.fn()} hasList />);
  expect(screen.getByRole("button", { name: "My list" })).toBeEnabled();
});
