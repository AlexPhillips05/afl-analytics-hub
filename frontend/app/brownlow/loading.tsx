export default function Loading() {
  return (
    <main
      aria-busy="true"
      aria-label="Loading the Brownlow count"
      className="mx-auto flex w-full max-w-[90rem] flex-col gap-6 px-4 pt-7 pb-16 sm:px-8 sm:pt-9 lg:px-12"
    >
      <div className="flex flex-col gap-3">
        <div className="breathe h-8 w-60 bg-rule" />
        <div className="breathe h-4 w-full max-w-[36rem] bg-rule" />
      </div>
      <div className="overflow-hidden">
        <div className="flex h-14 items-end gap-px border-b pb-2 pl-[13.5rem]">
          {Array.from({ length: 25 }, (_, i) => (
            <div key={i} className="breathe h-6 w-[25px] shrink-0 bg-rule" />
          ))}
        </div>
        {Array.from({ length: 12 }, (_, i) => (
          <div
            key={i}
            className="breathe flex h-11 items-center gap-2 border-b"
            style={{ animationDelay: `${i * 40}ms` }}
          >
            <div className="h-3.5 w-5 bg-rule" />
            <div className="size-3.5 bg-rule" />
            <div className="h-4 w-36 bg-rule" />
            <div className="ml-6 h-6 w-[40rem] shrink-0 bg-rule/60" />
          </div>
        ))}
      </div>
    </main>
  );
}
