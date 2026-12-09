import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t">
      <div className="mx-auto flex w-full max-w-[90rem] flex-col gap-1 px-4 py-6 text-xs leading-5 text-muted sm:flex-row sm:justify-between sm:px-8 lg:px-12">
        <p>
          Tips from an Elo rating model, for fun and analysis, not betting advice.{" "}
          <Link href="/about" className="font-semibold text-ink underline">
            How it works
          </Link>
        </p>
        <p>Results from AFL Tables; fixture from the AFL, both via the fitzRoy R package.</p>
      </div>
    </footer>
  );
}
