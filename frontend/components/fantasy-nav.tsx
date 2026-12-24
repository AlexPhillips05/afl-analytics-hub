import { SubNav } from "@/components/sub-nav";

export const FANTASY_PAGES = [
  { href: "/fantasy", label: "Rankings" },
  { href: "/fantasy/list", label: "Pre-draft list" },
  { href: "/fantasy/trends", label: "Player trends" },
];

export function FantasyNav() {
  return <SubNav label="Fantasy" pages={FANTASY_PAGES} root="/fantasy" />;
}
