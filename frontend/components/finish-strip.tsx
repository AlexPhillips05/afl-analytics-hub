import { chance, finishSummary, ordinal } from "@/lib/ladder";

/**
 * Where a club might finish: one cell per place, filled fluoro (the model's voice) to that place's share, scaled to
 * the club's most likely place so the shape reads at a glance. A gap marks the finals line.
 */
export function FinishStrip({ positions, finalsSpots }: { positions: number[]; finalsSpots: number }) {
  const peak = Math.max(...positions, 0.0001);
  return (
    <div role="img" aria-label={finishSummary(positions)} className="flex h-6 items-end gap-px">
      {positions.map((share, i) => (
        <span
          key={i}
          title={`${ordinal(i + 1)}: ${chance(share)}`}
          className={`flex h-full w-[7px] flex-col justify-end bg-rule ${i === finalsSpots ? "ml-1.5" : ""}`}
        >
          <span className="block bg-marker" style={{ height: `${(share / peak) * 100}%` }} />
        </span>
      ))}
    </div>
  );
}
