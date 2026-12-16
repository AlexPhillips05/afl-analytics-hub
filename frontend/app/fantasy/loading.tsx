export default function Loading() {
  return (
    <main
      aria-busy="true"
      aria-label="Loading the fantasy projections"
      className="mx-auto flex w-full max-w-[90rem] flex-col gap-6 px-4 pt-7 pb-16 sm:px-8 sm:pt-9 lg:px-12"
    >
      <div className="flex flex-col gap-3">
        <div className="breathe h-8 w-56 bg-rule" />
        <div className="breathe h-4 w-full max-w-[32rem] bg-rule" />
      </div>
      <div className="breathe h-16 border-y border-rule" />
      <div className="overflow-hidden">
        <div className="h-11 border-b border-rule" />
        {Array.from({ length: 14 }, (_, i) => (
          <div
            key={i}
            className="breathe flex h-[34px] items-center gap-2 border-b border-rule"
            style={{ animationDelay: `${i * 60}ms` }}
          >
            <div className="h-3.5 w-7 bg-rule" />
            <div className="h-5 w-9 bg-rule" />
            <div className="h-4 w-40 bg-rule" />
            <div className="ml-auto h-4 w-12 shrink-0 bg-rule" />
            <div className="h-2.5 w-28 shrink-0 bg-rule/60 lg:w-64" />
            <div className="hidden h-4 w-[24rem] shrink-0 bg-rule/60 sm:block" />
          </div>
        ))}
      </div>
    </main>
  );
}
