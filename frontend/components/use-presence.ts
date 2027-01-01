import { useEffect, useState } from "react";

/** The reveals' length: matches the `duration-300` on the elements that use this. */
const DURATION_MS = 300;

/**
 * Presence for an animated reveal: `mounted` while the content is in the page, `visible` while it is shown. Opening
 * mounts first and shows on the next frame (so the transition runs from the closed state); closing hides, then
 * unmounts once the transition has run (at once under reduced motion). Used by components/reveal.tsx, the
 * sub-navigation and the record bar's bookmakers.
 */
export function usePresence(open: boolean) {
  const [mounted, setMounted] = useState(open);
  const [visible, setVisible] = useState(open);
  useEffect(() => {
    // Every update runs in a frame or timer callback: mount, then show a frame later; hide, then unmount after the run.
    let inner = 0;
    let timer = 0;
    const outer = requestAnimationFrame(() => {
      if (open) {
        setMounted(true);
        inner = requestAnimationFrame(() => setVisible(true));
      } else {
        setVisible(false);
        const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
        timer = window.setTimeout(() => setMounted(false), reduced ? 0 : DURATION_MS);
      }
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
      window.clearTimeout(timer);
    };
  }, [open]);
  return { mounted, visible };
}
