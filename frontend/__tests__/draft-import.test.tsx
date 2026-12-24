import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";

import { DraftImport } from "@/components/draft/draft-import";
import { DraftSourceChooser } from "@/components/draft/draft-source-chooser";

const players = [
  { player_id: "p1", name: "Nicholas Martin", team: "Essendon" },
  { player_id: "p2", name: "Max King", team: "St Kilda" },
  { player_id: "p3", name: "Max King", team: "Sydney" },
  { player_id: "p4", name: "Callum Mills", team: "Sydney" },
];
const file = (text: string) => new File([text], "mine.csv", { type: "text/csv" });

test("import: summary, resolve the rows that need a look, then use them", async () => {
  const user = userEvent.setup();
  const onDone = vi.fn();
  render(<DraftImport players={players} remainingRounds={24} onDone={onDone} onCancel={vi.fn()} />);
  await user.upload(screen.getByLabelText("Rankings file (CSV)"), file("player,avg\nCallum Mills,95\nMax King,80\nNic Martin,99\nX,abc"));
  expect(await screen.findByText("1 matched · 2 need a look · 1 skipped")).toBeInTheDocument();
  await user.selectOptions(screen.getByRole("combobox", { name: "Row 3: Max King" }), "p3");
  // Row 4's suggestion is preselected.
  expect(screen.getByRole("combobox", { name: "Row 4: Nic Martin" })).toHaveValue("p1");
  await user.click(screen.getByRole("button", { name: "Use these rankings" }));
  expect(onDone.mock.calls[0][0].rows).toEqual({ p4: { avg: 95 }, p3: { avg: 80 }, p1: { avg: 99 } });
});

test("import: a file error is shown and nothing is used", async () => {
  const user = userEvent.setup();
  render(<DraftImport players={players} remainingRounds={24} onDone={vi.fn()} onCancel={vi.fn()} />);
  await user.upload(screen.getByLabelText("Rankings file (CSV)"), file("player,score\nA,1"));
  expect(await screen.findByRole("alert")).toHaveTextContent("needs an avg");
  expect(screen.queryByRole("button", { name: "Use these rankings" })).toBeNull();
});

test("chooser: model, saved rankings or import", async () => {
  const user = userEvent.setup();
  const onModel = vi.fn(), onSaved = vi.fn(), onImport = vi.fn(), onList = vi.fn();
  render(<DraftSourceChooser hasSaved savedName="mine.csv" hasList listUrl="/fantasy/list" onList={onList} onModel={onModel} onSaved={onSaved}
                             onImport={onImport} />);
  await user.click(screen.getByRole("button", { name: "Model rankings" }));
  await user.click(screen.getByRole("button", { name: "Imported CSV (mine.csv)" }));
  await user.click(screen.getByRole("button", { name: "My list" }));
  await user.click(screen.getByRole("button", { name: "Import a CSV" }));
  expect([onModel, onSaved, onImport, onList].map((f) => f.mock.calls.length)).toEqual([1, 1, 1, 1]);
});

test("chooser: without a list, a link to make one", () => {
  render(<DraftSourceChooser hasSaved={false} hasList={false} listUrl="/fantasy/list?season=2027&def=3" onList={vi.fn()} onModel={vi.fn()} onSaved={vi.fn()}
                             onImport={vi.fn()} />);
  expect(screen.queryByRole("button", { name: "My list" })).toBeNull();
  expect(screen.getByRole("link", { name: "Make a pre-draft list" })).toHaveAttribute("href", "/fantasy/list?season=2027&def=3");
});
