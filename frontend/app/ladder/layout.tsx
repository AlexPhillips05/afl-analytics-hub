import { LadderNav } from "@/components/ladder-nav";

/** The Ladder pages: the sub-navigation, then the page's own <main>. */
export default function LadderLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="mx-auto w-full max-w-[90rem] px-4 pt-2 sm:px-8 lg:px-12 lg:pt-6">
        <LadderNav />
      </div>
      {children}
    </>
  );
}
