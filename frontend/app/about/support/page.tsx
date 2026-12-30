import type { Metadata } from "next";

import { AboutHeader } from "@/components/about-section";
import { CONTACT_EMAIL, KOFI_URL, SITE_NAME } from "@/lib/site";

export const metadata: Metadata = {
  title: "Support the site",
  description: "Behind the Posts is a free hobby project. If you enjoy it, you can help cover what it costs to run.",
};

export default function SupportPage() {
  return (
    <main className="mx-auto flex w-full max-w-[90rem] flex-col gap-8 px-4 pt-8 pb-16 sm:px-8 sm:pt-12 lg:px-12">
      <AboutHeader title="Support the site">
        {SITE_NAME} is a free hobby project, made for people who love their footy.
      </AboutHeader>

      <div className="flex max-w-[68ch] flex-col gap-3 text-base leading-7">
        <p>
          Everything here is free to use. If you like what we&apos;re doing, a small contribution is really appreciated:
          it goes towards the servers that update the tips and projections, and the hosting that keeps the site online.
        </p>
        <p>There&apos;s no pressure, and nothing is held back if you don&apos;t.</p>
      </div>

      <p>
        <a href={KOFI_URL} target="_blank" rel="noopener noreferrer"
           aria-label="Support us on Ko-fi (opens in a new tab)"
           className="inline-flex h-11 items-center bg-ink px-5 text-base font-semibold text-ground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
          Support us on Ko-fi
        </a>
      </p>

      <p className="max-w-[68ch] text-base leading-7">
        Telling a mate about the site helps too, as does sending ideas or mistakes you spot to{" "}
        <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold underline">{CONTACT_EMAIL}</a>.
      </p>
    </main>
  );
}
