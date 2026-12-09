import type { Metadata } from "next";

import { ComingSoon } from "@/components/coming-soon";

export const metadata: Metadata = {
  title: "Projected ladder",
  description: "The AFL ladder as it stands and as the model projects it to finish. Coming soon.",
};

export default function LadderPage() {
  return (
    <ComingSoon title="Projected ladder">
      The ladder as it stands, and where the model expects each club to finish once it has tipped every remaining
      game.
    </ComingSoon>
  );
}
