import { FantasyNav } from "@/components/fantasy-nav";

/** Every Fantasy page: the sub-navigation (Rankings | Player trends | Fantasy data | Pre-draft list | Mock draft), then the page's own <main>. */
export default function FantasyLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="mx-auto w-full max-w-[90rem] px-4 pt-2 md:pt-6 sm:px-8 lg:px-12">
        <FantasyNav />
      </div>
      {children}
    </>
  );
}
