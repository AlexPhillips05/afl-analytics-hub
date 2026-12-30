"use client";

import { useEffect } from "react";

/**
 * Takes a page opened at "#something" to that element. The page is streamed (its loading state is sent first), so the
 * browser looks for the element before it has arrived and gives up. Put this after the elements it may point to. It
 * leaves the page alone if the visitor has already scrolled or the browser has restored their place.
 */
export function ScrollToHash() {
  useEffect(() => {
    if (window.scrollY > 0 || window.location.hash.length < 2) return;
    document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
  }, []);
  return null;
}
