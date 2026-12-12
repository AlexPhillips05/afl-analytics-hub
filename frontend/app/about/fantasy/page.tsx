import type { Metadata } from "next";

import { ComingSoon } from "@/components/coming-soon";

export const metadata: Metadata = {
  title: "About the fantasy projections",
  description: "How AFL Fantasy and SuperCoach scores will be projected. Coming soon.",
};

export default function AboutFantasyPage() {
  return (
    <ComingSoon title="About the fantasy projections">
      How each player&apos;s AFL Fantasy and SuperCoach scores will be projected, and how those projections are
      checked against real scores.
    </ComingSoon>
  );
}
