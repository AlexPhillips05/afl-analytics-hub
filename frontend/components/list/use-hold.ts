import { type TouchEvent, useRef } from "react";

/** dnd-kit lifts a row after this hold; let go without moving, a little later, and it opens the row's options. */
export const LIFT_MS = 200;
export const OPTIONS_MS = 300;
/** Finger travel, in pixels, that still counts as holding still. */
export const HOLD_TOLERANCE = 6;

type Press = { id: string; x: number; y: number; at: number; scroll: number };

/**
 * Hold a row and let go without moving: `onHold(player id)`. One set of handlers for the whole table body, beside
 * dnd-kit's own (hold and move still drags). Works while the list is sorted too, when dragging is off.
 */
export function useHold(onHold: (id: string) => void) {
  const press = useRef<Press | null>(null);
  const cancel = () => { press.current = null; };
  return {
    onTouchStart: (e: TouchEvent) => {
      const target = e.target as Element;
      const id = target.closest("tr[data-player]")?.getAttribute("data-player");
      // The rank box and a row's own buttons keep their press; the drag handle is part of the row.
      const control = target.closest("input, a, button:not([data-grip])");
      const t = e.touches[0];
      press.current = id && !control && e.touches.length === 1
        ? { id, x: t.clientX, y: t.clientY, at: e.timeStamp, scroll: window.scrollY } : null;
    },
    onTouchMove: (e: TouchEvent) => {
      const p = press.current, t = e.touches[0];
      if (p && Math.hypot(t.clientX - p.x, t.clientY - p.y) > HOLD_TOLERANCE) cancel();
    },
    onTouchCancel: cancel,
    onTouchEnd: (e: TouchEvent) => {
      const p = press.current;
      cancel();
      if (!p || e.timeStamp - p.at < OPTIONS_MS || window.scrollY !== p.scroll) return;
      e.preventDefault();      // or the tap that follows would land on the sheet just opened
      onHold(p.id);
    },
    // A long press must not open the browser's own menu over the row.
    onContextMenu: (e: { preventDefault: () => void }) => { if (press.current) e.preventDefault(); },
  };
}
