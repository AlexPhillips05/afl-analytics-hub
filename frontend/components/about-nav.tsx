import { SubNav } from "@/components/sub-nav";

export const ABOUT_PAGES = [
  { href: "/about", label: "Tip model" },
  { href: "/about/ladder", label: "Ladder" },
  { href: "/about/brownlow", label: "Brownlow" },
  { href: "/about/fantasy", label: "Fantasy" },
  { href: "/about/glossary", label: "Glossary" },
  { href: "/about/changelog", label: "Changelog" },
  { href: "/about/support", label: "Support" },
];

export function AboutNav() {
  return <SubNav label="About" pages={ABOUT_PAGES} root="/about" />;
}
