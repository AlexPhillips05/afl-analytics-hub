import type { Metadata } from "next";

import { AboutHeader, Section } from "@/components/about-section";
import Link from "@/components/link";
import { GLOSSARY } from "@/lib/glossary";

export const metadata: Metadata = {
  title: "Glossary",
  description: "Every term on Behind the Posts in plain English: bits, MAE, Elo, VAI, VORP, CBA share, DvP and more.",
};

/** "CBA share" -> "cba-share": each term can be linked to. */
const slug = (term: string) => term.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export default function GlossaryPage() {
  return (
    <main className="mx-auto flex w-full max-w-[90rem] flex-col gap-10 px-4 pt-8 pb-16 sm:px-8 sm:pt-12 lg:px-12">
      <AboutHeader title="Glossary">
        What the terms on this site mean. Each one links to the full explanation where there is one.
      </AboutHeader>
      {GLOSSARY.map((group) => (
        <Section key={group.id} id={group.id} title={group.title}>
          <dl className="flex flex-col">
            {group.terms.map(({ term, text, link }) => (
              <div key={term} id={slug(term)} className="scroll-mt-8 border-t py-3 first:border-t-0 first:pt-0 sm:grid sm:grid-cols-[11rem_1fr] sm:gap-x-6">
                <dt className="font-semibold">{term}</dt>
                <dd>
                  {text}
                  {link ? (
                    <>
                      {" "}
                      <Link href={link.href} className="text-sm font-semibold whitespace-nowrap underline">{link.label}</Link>
                    </>
                  ) : null}
                </dd>
              </div>
            ))}
          </dl>
        </Section>
      ))}
    </main>
  );
}
