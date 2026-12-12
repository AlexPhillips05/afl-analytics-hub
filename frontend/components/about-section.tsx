/** An About page's title and lead paragraph. */
export function AboutHeader({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <header className="flex max-w-[68ch] flex-col gap-4">
      <h1 className="cond text-[2.75rem] leading-[0.95] sm:text-[3.5rem]">{title}</h1>
      <p className="text-lg leading-8 text-muted">{children}</p>
    </header>
  );
}

/** A titled section of an About page, linkable by `id`. */
export function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="flex scroll-mt-8 flex-col gap-3 border-t pt-6">
      <h2 id={`${id}-heading`} className="cond text-[1.625rem] leading-tight">
        {title}
      </h2>
      <div className="flex max-w-[68ch] flex-col gap-3 text-base leading-7">{children}</div>
    </section>
  );
}

/** One term and its meaning, inside a `<dl>`. */
export function Term({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 border-t border-dashed py-3 sm:grid-cols-[11rem_1fr] sm:gap-6">
      <dt className="font-semibold">{term}</dt>
      <dd>{children}</dd>
    </div>
  );
}
