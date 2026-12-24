import { SubNav } from "@/components/sub-nav";

// `short`: the phone labels (all five fit 361px on one line; the header menu uses `label`).
export const FANTASY_PAGES = [
  { href: "/fantasy", label: "Rankings" },
  { href: "/fantasy/trends", label: "Player trends", short: "Trends" },
  { href: "/fantasy/data", label: "Fantasy data", short: "Data" },
  { href: "/fantasy/list", label: "Pre-draft list", short: "List" },
  { href: "/fantasy/mock-draft", label: "Mock draft" },
];

export function FantasyNav() {
  return <SubNav label="Fantasy" pages={FANTASY_PAGES} root="/fantasy" />;
}
