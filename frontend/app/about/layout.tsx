import { AboutNav } from "@/components/about-nav";

/** Every About page: the sub-navigation, then the page's own <main>. */
export default function AboutLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="mx-auto w-full max-w-[90rem] px-4 pt-6 sm:px-8 lg:px-12">
        <AboutNav />
      </div>
      {children}
    </>
  );
}
