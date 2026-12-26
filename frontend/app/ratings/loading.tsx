export default function Loading() {
  return (
    <main
      aria-busy="true"
      aria-label="Loading the ratings"
      className="mx-auto flex w-full max-w-[90rem] flex-col gap-6 px-4 pt-7 pb-16 sm:px-8 sm:pt-9 lg:px-12"
    >
      <div className="breathe h-8 w-56 bg-rule" />
      <div className="grid gap-8 xl:grid-cols-[minmax(0,1.8fr)_minmax(26rem,1fr)]">
        <div className="breathe -mx-4 h-[380px] bg-rule sm:mx-0 sm:h-[420px]" />
        <div className="border-b">
          {Array.from({ length: 18 }, (_, i) => (
            <div key={i} className="breathe flex items-center gap-3 border-t py-2" style={{ animationDelay: `${i * 40}ms` }}>
              <div className="h-7 w-12 bg-rule" />
              <div className="h-4 w-40 bg-rule" />
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
