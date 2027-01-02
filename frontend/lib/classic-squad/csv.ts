// The squad shown, as a CSV. Pure.
import type { Box, SquadView } from "@/lib/classic-squad/view";
import { toCsv } from "@/lib/draft/csv";

/** `round`: the one on show, whose score, chance and captains these are. */
export function squadCsv({ lines, utility }: SquadView, round: number): string {
  const row = (box: Box | null, place: string): (string | number)[][] => (box ? [[
    box.name, box.team.name, box.positions.join("/"), place, box.price, box.avg === null ? "" : box.avg.toFixed(1),
    box.gain === null ? "" : Math.round(box.gain), box.mark ?? "",
    box.score === null ? "" : Math.round(box.score), box.chance === null ? "" : Math.round(box.chance * 100),
    box.owned ?? "",
  ]] : []);
  return toCsv([
    ["player", "team", "positions", "place", "price", "avg", "gain", `captain_r${round}`,
      `score_r${round}`, `chance_r${round}`, "owned"],
    ...lines.flatMap(({ line, field, bench }) => [
      ...field.flat().flatMap((b) => row(b, line)), ...bench.flatMap((b) => row(b, `${line} interchange`)),
    ]),
    ...row(utility, "Utility"),
  ]);
}
