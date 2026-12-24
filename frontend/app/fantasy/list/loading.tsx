export default function Loading() {
  return (
    <main
      aria-busy="true"
      aria-label="Loading your list…"
      className="mx-auto flex w-full max-w-[90rem] flex-col gap-4 px-4 pt-6 pb-16 sm:px-8 sm:pt-7 lg:px-12"
    >
      <div className="flex flex-col gap-3">
        <div className="breathe h-8 w-64 bg-rule" />
        <div className="breathe h-4 w-full max-w-[34rem] bg-rule" />
      </div>
      {/* The toolbar strip (measured): phones fold the ADP toggle, Start from and the league settings into List
          settings; from 1024px the league settings take their own line (two lines of controls above them until ~1100px). */}
      <div className="breathe h-[12.875rem] border-y border-rule sm:h-[8.375rem] lg:h-[12.875rem] min-[1100px]:h-[9.625rem]" />
      <div className="overflow-hidden">
        <div className="h-8 border-b border-rule" />
        {Array.from({ length: 14 }, (_, i) => (
          <div
            key={i}
            className="breathe flex h-[37px] items-center gap-2 border-b border-rule"
            style={{ animationDelay: `${i * 60}ms` }}
          >
            <div className="h-7 w-12 shrink-0 bg-rule" />
            <div className="h-4 w-4 shrink-0 bg-rule/60" />
            <div className="h-5 w-9 shrink-0 bg-rule" />
            <div className="h-4 w-40 shrink-0 bg-rule" />
            <div className="h-4 w-10 shrink-0 bg-rule/60" />
            <div className="ml-auto hidden h-4 w-[36rem] shrink-0 bg-rule/60 sm:block" />
          </div>
        ))}
      </div>
    </main>
  );
}
