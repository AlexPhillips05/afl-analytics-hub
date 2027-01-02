import { SubNav } from "@/components/sub-nav";

export const FANTASY_PAGES = [
  { href: "/fantasy", label: "Rankings" },
  { href: "/fantasy/classic", label: "Classic" },
  { href: "/fantasy/data", label: "Fantasy data" },
  { href: "/fantasy/trends", label: "Player trends" },
  { href: "/fantasy/dpp-watch", label: "DPP watch" },
  { href: "/fantasy/with-without", label: "With / without" },
  { href: "/fantasy/list", label: "Pre-draft list" },
  { href: "/fantasy/mock-draft", label: "Mock draft" },
  { href: "/fantasy/byes", label: "Bye planner" },
];

export function FantasyNav() {
  return <SubNav label="Fantasy" pages={FANTASY_PAGES} root="/fantasy" />;
}
