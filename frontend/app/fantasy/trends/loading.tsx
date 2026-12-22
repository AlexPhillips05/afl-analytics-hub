// app/fantasy/trends/loading.tsx
export default function Loading() {
  return (
    <main className="mx-auto flex w-full max-w-[90rem] flex-col gap-4 px-4 pt-6 pb-16 sm:px-8 sm:pt-7 lg:px-12">
      <p className="text-sm text-muted" role="status">Loading player trends…</p>
    </main>
  );
}
