import type { Metadata } from "next";

import { ComingSoon } from "@/components/coming-soon";

export const metadata: Metadata = {
  title: "Fantasy scores",
  description: "AFL Fantasy and SuperCoach scores and projections. Coming soon.",
};

export default function FantasyPage() {
  return (
    <ComingSoon title="Fantasy scores">
      AFL Fantasy and SuperCoach scores for every player, with projections for the rounds ahead.
    </ComingSoon>
  );
}
