export default function Loading() {
  return (
    <main
      aria-busy="true"
      aria-label="Loading tips"
      className="mx-auto flex w-full max-w-[90rem] flex-col px-4 pt-7 pb-16 sm:px-8 sm:pt-9 lg:px-12"
    >
      <div className="breathe flex items-end gap-6 pb-6">
        <div className="h-[4.5rem] w-24 bg-rule sm:h-24 sm:w-32" />
        <div className="h-8 w-56 bg-rule" />
      </div>
      <div className="border-b">
        {Array.from({ length: 9 }, (_, i) => (
          <div
            key={i}
            className="breathe grid grid-cols-1 gap-2.5 border-t py-3 md:grid-cols-[11.5rem_minmax(0,1fr)_22rem] md:gap-x-4 md:py-2.5"
            style={{ animationDelay: `${i * 60}ms` }}
          >
            <div className="h-5 w-32 bg-rule md:self-center" />
            <div className="h-12 bg-rule md:h-11" />
            <div className="h-9 w-28 bg-rule md:ml-2 md:self-center" />
          </div>
        ))}
      </div>
    </main>
  );
}
