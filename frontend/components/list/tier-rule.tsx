"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

import { CrossIcon } from "@/components/icons";
import { PIN_EDGE } from "@/components/pin-edge";
import { GripIcon } from "@/components/list/grip-icon";

export const LIST_COLUMNS = 10;

const CAPTION = "cond text-[0.8125rem] leading-6 tracking-[0.08em] [word-spacing:0.15em] text-ink";
const RULE = <span aria-hidden="true" className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 bg-rule-strong" />;

/** The user's tier break: a heavy rule like the board's, "Tier N", with a handle to move it and a cross to remove it. */
export function TierRule({ id, tier, onRemove }: { id: string; tier: number; onRemove: () => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <tr ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }}
        className={isDragging ? "opacity-40" : undefined}>
      <td colSpan={LIST_COLUMNS} data-tier="" className="relative h-8 p-0 pointer-coarse:h-11 text-left align-middle">
        {RULE}
        <span className={`sticky left-0 z-[1] inline-flex items-center gap-1 bg-ground pr-3 ${PIN_EDGE}`}>
          <button type="button" ref={setActivatorNodeRef} aria-label={`Move Tier ${tier} break`} {...attributes} {...listeners}
                  className="flex size-6 shrink-0 pointer-coarse:h-10 pointer-coarse:w-8 touch-none items-center justify-center text-muted hover:text-ink
                    focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
            <GripIcon className="size-4" />
          </button>
          <span className={CAPTION}>Tier {tier}</span>
          <button type="button" aria-label={`Remove Tier ${tier} break`} title="Remove this tier break" onClick={onRemove}
                  className="flex size-6 shrink-0 pointer-coarse:size-10 items-center justify-center text-muted hover:text-ink
                    focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
            <CrossIcon className="size-3.5" />
          </button>
        </span>
      </td>
    </tr>
  );
}

/**
 * "Tier 1" above the first row once the list has a tier break, as the board (and draft mode's My list) heads its first
 * tier. Fixed: no handle, no cross, and not a sortable item. The caption lines up with the user's tier captions.
 */
export function FirstTierRule() {
  return (
    <tr>
      <td colSpan={LIST_COLUMNS} data-tier="" data-first-tier="" className="relative h-8 p-0 pointer-coarse:h-11 text-left align-middle">
        {RULE}
        <span className={`sticky left-0 z-[1] inline-flex items-center bg-ground pr-3 pl-7 pointer-coarse:pl-9 ${PIN_EDGE}`}>
          <span className={CAPTION}>Tier 1</span>
        </span>
      </td>
    </tr>
  );
}
