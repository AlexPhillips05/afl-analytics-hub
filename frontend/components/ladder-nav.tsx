import { SubNav } from "@/components/sub-nav";

export const LADDER_PAGES = [
  { href: "/ladder", label: "Ladder" },
  { href: "/ladder/chances", label: "Season chances" },
];

export function LadderNav() {
  return <SubNav label="Ladder" pages={LADDER_PAGES} root="/ladder" />;
}
