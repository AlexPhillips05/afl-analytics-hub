import { AboutNav } from "@/components/about-nav";

/** Every About page: the sub-navigation, then the page's own <main>. */
export default function AboutLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="mx-auto w-full max-w-[90rem] px-4 pt-6 sm:px-8 lg:px-12">
        <AboutNav />
      </div>
      {/* Archivo's space is narrow (about 0.22em), so words beside bold text can look run together in long prose:
          a touch of word spacing for the About pages. `contents` keeps the wrapper out of the layout. */}
      <div className="contents [word-spacing:0.08em]">{children}</div>
    </>
  );
}
