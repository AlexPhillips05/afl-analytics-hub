// Each AFL Fantasy position's chip fill (tokens in globals.css); full class names so Tailwind finds them.
const POSITION_FILL: Record<string, string> = {
  DEF: "bg-pos-def", MID: "bg-pos-mid", RUC: "bg-pos-ruc", FWD: "bg-pos-fwd", FLEX: "bg-pos-flex",
};

/** A player's AFL Fantasy positions as filled chips (DEF, MID, RUC, FWD; FLEX only as a slot chip), as on the Rankings board. */
export function FantasyPositionTags({ positions }: { positions: string[] }) {
  return (
    <span className="flex gap-1">
      {positions.map((p) => (
        <span
          key={p}
          // One width for every chip (wide enough for "FLEX"), so chips line up in columns.
          className={`cond inline-block w-[2.125rem] text-center text-xs leading-4 tracking-wide text-marker-ink ring-1
            ring-pos-edge ring-inset ${POSITION_FILL[p] ?? ""}`}
        >
          {p}
        </span>
      ))}
    </span>
  );
}
