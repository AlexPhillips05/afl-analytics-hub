import type { Metadata } from "next";

import { ComingSoon } from "@/components/coming-soon";

export const metadata: Metadata = {
  title: "Mock draft",
  description: "Practise an AFL Fantasy draft against computer picks. Coming soon.",
};

export default function MockDraftPage() {
  return (
    <ComingSoon title="Mock draft">
      A full practice draft: set your league size and draft position, then pick against computer teams that draft by
      the rankings, with your team and the best available player at each position shown as you go.
    </ComingSoon>
  );
}
