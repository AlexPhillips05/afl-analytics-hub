import type { Metadata } from "next";

import { ComingSoon } from "@/components/coming-soon";

export const metadata: Metadata = {
  title: "Brownlow predictor",
  description: "Projected Brownlow Medal votes, game by game. Coming soon.",
};

export default function BrownlowPage() {
  return (
    <ComingSoon title="Brownlow predictor">
      Projected Brownlow Medal votes for every game, added up into a running leaderboard for the count.
    </ComingSoon>
  );
}
