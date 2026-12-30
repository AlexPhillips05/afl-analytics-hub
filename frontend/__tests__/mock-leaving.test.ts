import { expect, test } from "vitest";

import { withLeaving } from "@/components/mock/use-leaving";

test("rows on their way out keep their places, however many picks they left over", () => {
  // a b c d e: b and d went in one pick, then a (first of what was left) in the next.
  const left = (row: string, at: number, batch: number) => ({ row, id: row, team: 0, at, batch });
  expect(withLeaving(["c", "e"], [left("b", 1, 1), left("d", 3, 1), left("a", 0, 2)])).toEqual(["a", "b", "c", "d", "e"]);
  expect(withLeaving(["c"], [])).toEqual(["c"]);
});
