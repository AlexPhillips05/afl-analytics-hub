import { SubNav } from "@/components/sub-nav";

export const ABOUT_PAGES = [
  { href: "/about", label: "The model" },
  { href: "/about/ladder", label: "Ladder" },
  { href: "/about/brownlow", label: "Brownlow" },
  { href: "/about/fantasy", label: "Fantasy" },
];

export function AboutNav() {
  return <SubNav label="About" pages={ABOUT_PAGES} root="/about" />;
}
