import Link from "@/components/link";

import { CONTACT_EMAIL } from "@/lib/site";

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t">
      <div className="mx-auto flex w-full max-w-[90rem] flex-col gap-1 px-4 py-6 text-xs leading-5 text-muted sm:flex-row sm:justify-between sm:px-8 lg:px-12">
        <div className="flex max-w-[60ch] flex-col gap-1">
          <p>
            Tips, ladder, team ratings, Brownlow and AFL Fantasy projections from our own models, for fun and analysis,
            not betting advice.{" "}
            <Link href="/about" className="font-semibold text-ink underline">
              How it works
            </Link>
          </p>
          <p>
            Contact:{" "}
            <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-ink underline">{CONTACT_EMAIL}</a>
          </p>
          <p>
            A free hobby project.{" "}
            <Link href="/about/support" className="font-semibold text-ink underline">Support the site</Link>
          </p>
        </div>
        <p className="max-w-[60ch] sm:text-right">
          Results, player stats and Brownlow votes from AFL Tables; fixture, player stats and team sheets from the AFL;
          coaches votes from the AFLCA, mostly via the fitzRoy R package. Fantasy positions and
          prices as AFL Fantasy publishes them.
          Bookmakers&apos; tips from Squiggle.
        </p>
      </div>
    </footer>
  );
}
