import type { Metadata } from "next";

import { AboutHeader } from "@/components/about-section";
import Link from "@/components/link";
import { CHANGE_KINDS, CHANGELOG, changelogDate, SITE_LIVE, type ChangeKind } from "@/lib/changelog";

export const metadata: Metadata = {
  title: "Changelog",
  description: "When each feature was added to Behind the Posts, and when and how its models changed.",
};

// Model changes are the filled ones: they are what moves a number a reader may have seen before.
const KIND_STYLE: Record<ChangeKind, string> = {
  new: "shadow-[inset_0_0_0_1.5px_var(--ink)]",
  model: "bg-ink text-ground",
};

function KindTag({ kind }: { kind: ChangeKind }) {
  return (
    <span className={`inline-flex h-6 w-[5.75rem] shrink-0 items-center justify-center text-xs font-semibold ${KIND_STYLE[kind]}`}>
      {CHANGE_KINDS[kind].label}
    </span>
  );
}

export default function ChangelogPage() {
  return (
    <main className="mx-auto flex w-full max-w-[90rem] flex-col gap-10 px-4 pt-8 pb-16 sm:px-8 sm:pt-12 lg:px-12">
      <AboutHeader title="Changelog">
        When each feature was added, and when and how the models changed. The site opened on {changelogDate(SITE_LIVE)};
        earlier dates are from when it was being built.
      </AboutHeader>

      <ul aria-label="What the labels mean" className="flex max-w-[68ch] flex-col gap-2 text-sm">
        {(Object.keys(CHANGE_KINDS) as ChangeKind[]).map((kind) => (
          <li key={kind} className="flex items-center gap-3">
            <KindTag kind={kind} />
            <span className="text-muted">{CHANGE_KINDS[kind].meaning}</span>
          </li>
        ))}
      </ul>

      <div className="flex flex-col gap-10">
        {CHANGELOG.map(({ date, changes }) => (
          <section key={date} id={date} aria-labelledby={`${date}-heading`}
                   className="grid scroll-mt-8 gap-x-8 gap-y-5 border-t pt-6 lg:grid-cols-[14rem_1fr]">
            <h2 id={`${date}-heading`} className="cond text-[1.625rem] leading-tight">
              <time dateTime={date}>{changelogDate(date)}</time>
            </h2>
            <ul className="flex max-w-[calc(68ch+6.75rem)] flex-col gap-6">
              {changes.map(({ kind, title, text, link }) => (
                <li key={title} className="flex flex-col gap-2 sm:flex-row sm:gap-4">
                  <KindTag kind={kind} />
                  <div className="flex flex-col gap-1">
                    <h3 className="text-base leading-6 font-semibold">{title}</h3>
                    <p className="text-base leading-7">{text}</p>
                    {link ? (
                      <p className="text-sm">
                        <Link href={link.href} className="font-semibold underline">{link.label}</Link>
                      </p>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </main>
  );
}
