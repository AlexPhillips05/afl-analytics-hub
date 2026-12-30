/** The joined segmented buttons the fantasy pages use (Rankings and Player trends): 40px, edged, the chosen one ink. */
export const SEGMENT =
  "-ml-[1.5px] flex h-10 items-center border-[1.5px] border-rule-strong px-3 text-sm font-semibold first:ml-0 " +
  "transition-colors duration-150 focus-visible:relative focus-visible:z-[1]";
export const segmentState = (on: boolean) => (on ? "bg-ink text-ground" : "bg-surface text-ink hover:bg-ground");
/** A 40px square button or link with a drawn icon for a face (Undo, Import CSV, Export CSV): give it an aria-label and a title. */
export const ICON_ACTION =
  "flex size-10 shrink-0 items-center justify-center border-[1.5px] border-rule-strong bg-surface text-ink transition-colors " +
  "duration-150 not-disabled:hover:bg-ground disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 " +
  "focus-visible:outline-offset-2 focus-visible:outline-focus";
