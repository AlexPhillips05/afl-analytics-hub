import type { Metadata } from "next";

import { ComingSoon } from "@/components/coming-soon";

export const metadata: Metadata = {
  title: "About the Brownlow predictor",
  description: "How the Brownlow predictor will project votes. Coming soon.",
};

export default function AboutBrownlowPage() {
  return (
    <ComingSoon title="About the Brownlow predictor">
      How votes will be projected for every player in every game, and how those projections are checked against past
      counts.
    </ComingSoon>
  );
}
