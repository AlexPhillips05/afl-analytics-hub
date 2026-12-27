import Link from "@/components/link";

import { ArrowIcon } from "@/components/icons";

/**
 * Placeholder for a page that is planned but not built yet: the page title in the condensed voice, a "Coming soon"
 * status chip and one plain sentence on what the page will show. No fluoro: nothing here comes from the model yet.
 */
export function ComingSoon({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-[90rem] flex-col gap-8 px-4 pt-8 pb-16 sm:px-8 sm:pt-12 lg:px-12">
      <header className="flex max-w-[68ch] flex-col gap-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h1 className="cond text-[2.75rem] leading-[0.95] sm:text-[3.5rem]">{title}</h1>
          <span className="cond px-1.5 py-0.5 text-xs tracking-wider ring-[1.5px] ring-ink ring-inset">Coming soon</span>
        </div>
        <p className="text-lg leading-8 text-muted">{children}</p>
      </header>
      <p className="max-w-2xl border-t-[3px] border-rule-strong pt-4 text-sm leading-6 text-muted">
        This page is still being built. In the meantime,{" "}
        <Link href="/" className="inline-flex items-center gap-1 font-semibold text-ink underline">
          see this round&apos;s tips
          <ArrowIcon className="size-3.5" />
        </Link>
      </p>
    </main>
  );
}
