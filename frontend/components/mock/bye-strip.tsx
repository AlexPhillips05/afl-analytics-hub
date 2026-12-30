import type { ByeLoad } from "@/lib/mock/byes";

/** One thin row over My team: each bye round and how many of the side are off, inked when it can't be covered. */
export function ByeStrip({ loads }: { loads: ByeLoad[] }) {
  if (loads.length === 0) return null;
  return (
    <div className="relative flex shrink-0 items-start gap-2 border-b border-rule py-1.5 text-xs leading-4">
      <p aria-hidden="true" className="shrink-0 py-0.5 text-muted"><span className="block font-semibold text-ink">Byes</span># Players off</p>
      <ul aria-label="Your byes" className="flex min-w-0 grow flex-wrap gap-px">
        {loads.map(({ round, off, short }) => (
          <li key={round} data-round={round} data-short={short > 0 ? "" : undefined}
              title={off.length === 0 ? `Nobody off in Round ${round}` : `Off in Round ${round}: ${off.map((p) => p.name).join(", ")}${
                short > 0 ? `. The rest leave ${short} starting ${short === 1 ? "spot" : "spots"} empty` : ""}`}
              className={`flex min-w-6 flex-auto flex-col items-center px-0.5 py-0.5 whitespace-nowrap tabular-nums ${
                short > 0 ? "bg-ink text-ground" : off.length > 0 ? "" : "text-muted"}`}>
            <span aria-hidden="true" className={short > 0 ? "" : "text-muted"}>R{round}</span>
            <span aria-hidden="true" className={off.length > 0 ? "font-semibold" : ""}>{off.length}</span>
            {short > 0 ? <span aria-hidden="true" className="font-semibold">{short} short</span> : null}
            <span className="sr-only">{`Round ${round}: ${off.length} off${short > 0 ? `, ${short} short` : ""}`}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
