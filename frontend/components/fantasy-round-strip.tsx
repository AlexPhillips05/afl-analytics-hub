import { chanceStep, type StripCell, stripCellText } from "@/lib/fantasy";
import { team as clubFor } from "@/lib/teams";

// The Brownlow vote cells' fluoro steps, here by chance of playing: solid with the ink edge at 90%+, then lighter
// washes, each with the light-mode ink hairline so a faint wash still reads as a box.
const EDGE_LIGHT = "shadow-[inset_0_0_0_1px_var(--marker-edge-bar)]";
const FILL: Record<0 | 1 | 2 | 3 | 4, string> = {
  4: "marker-edge bg-marker text-marker-ink",
  3: `${EDGE_LIGHT} bg-marker/65 text-marker-ink`,
  2: `${EDGE_LIGHT} bg-marker/35 text-ink`,
  1: `${EDGE_LIGHT} bg-marker/15 text-ink`,
  0: "shadow-[inset_0_0_0_1px_var(--rule)] text-muted",
};

const CELL = "flex h-16 flex-col items-center justify-between py-2 leading-none tabular-nums";

function Cell({ cell }: { cell: StripCell }) {
  const code = cell.opponent ? clubFor(cell.opponent).code : null;
  const label = stripCellText(cell, (t) => clubFor(t).name);
  const roundMark = <span className="text-xs text-muted">{cell.round === 0 ? "OR" : `R${cell.round}`}</span>;
  if (cell.kind === "bye") {
    return (
      <span role="img" aria-label={label} className={`${CELL} shadow-[inset_0_0_0_1px_var(--rule)]`}>
        {roundMark}
        <span className="cond text-base text-muted">B</span>
      </span>
    );
  }
  if (cell.kind === "injured") {
    return (
      <span role="img" aria-label={label} className={`${CELL} ring-[1.5px] ring-ink ring-inset`}>
        {roundMark}
        <span className="cond text-xs">{code}</span>
        <span className="text-xs font-semibold">Inj</span>
      </span>
    );
  }
  if (cell.kind === "played" || cell.kind === "none") {
    // What happened (backtest seasons): his score in ink, never fluoro.
    return (
      <span role="img" aria-label={label} className={`${CELL} shadow-[inset_0_0_0_1px_var(--rule)]`}>
        {roundMark}
        <span className="cond text-xs">{code ?? ""}</span>
        <span className="cond text-base">{cell.score ?? "—"}</span>
      </span>
    );
  }
  const step = chanceStep(cell.chance);
  return (
    <span role="img" aria-label={label} data-step={step} className={`${CELL} ${FILL[step]}`}>
      <span className={`text-xs ${step >= 3 ? "" : "text-muted"}`}>{cell.round === 0 ? "OR" : `R${cell.round}`}</span>
      <span className="cond text-xs">{code}</span>
      <span className="cond text-base">{cell.expected === null ? "—" : Math.round(cell.expected)}</span>
    </span>
  );
}

/**
 * The rest of the season, a cell per round: the opponent's code and his expected score if he plays, washed in fluoro
 * by his chance of playing (four steps, as the Brownlow vote cells); a bye a graphite "B", an injured next game an
 * outlined "Inj". Backtest seasons show what happened instead: his score in each round, in ink.
 */
export function FantasyRoundStrip({ cells, backtest }: { cells: StripCell[]; backtest: boolean }) {
  if (cells.length === 0) {
    return <p className="text-sm leading-6 text-muted">No rounds left this season.</p>;
  }
  return (
    <div className="flex flex-col gap-2">
      <ol aria-label={backtest ? "Rest of the season as it happened" : "Rest of the season by round"}
          className="grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-1">
        {cells.map((c) => <li key={c.round}><Cell cell={c} /></li>)}
      </ol>
      <p className="text-xs leading-4 text-muted">
        {backtest
          ? "His score in each round after this point; a dash where he had no game."
          : "Expected score if he plays; the fluoro deepens with his chance of playing (solid at 90%+)."}
      </p>
    </div>
  );
}
