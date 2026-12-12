"use client";

import { useRatingScale } from "@/components/scale-switch";
import { formatRating } from "@/lib/ratings";

/**
 * A club's rating on the ladder, in the units chosen with the Points | Elo switch (shared with the Ratings page).
 * The other unit is the tooltip and screen-reader text; before the season it adds "carried into {season}". With no
 * points scale stored the rating is Elo and has no other unit. A client component so the ladder table can stay on
 * the server: the server renders points, a saved Elo choice catches up on hydration.
 */
export function LadderRating({ rating, pointsPerElo, carriedInto, className }: {
  rating: number | null;
  pointsPerElo: number | null;
  carriedInto: number | null;
  className: string;
}) {
  const scale = useRatingScale(pointsPerElo !== null);
  if (rating === null) return <td className={className}>–</td>;

  const other = pointsPerElo === null
    ? null
    : scale === "points"
      ? `${Math.round(rating)} Elo`
      : `${formatRating(rating, "points", pointsPerElo)} points vs average`;
  const note = [other, carriedInto === null ? null : `carried into ${carriedInto}`].filter(Boolean).join(", ");
  return (
    <td className={className} title={note || undefined}>
      {formatRating(rating, scale, pointsPerElo)}
      {note ? <span className="sr-only">, {note}</span> : null}
    </td>
  );
}
