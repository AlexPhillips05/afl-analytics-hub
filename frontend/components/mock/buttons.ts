/** The mock draft's buttons: 40px, edged; `solid` for the one main action. */
const BASE = "inline-flex h-10 items-center justify-center border-[1.5px] border-rule-strong px-3 text-sm font-semibold "
  + "transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 "
  + "focus-visible:outline-offset-2 focus-visible:outline-focus";
export const button = `${BASE} bg-surface text-ink enabled:hover:bg-ground`;
export const solid = `${BASE} bg-ink text-ground enabled:hover:opacity-85`;
/** In a player or queue row: outlined as draft mode's, but 40px tall, since a pick is against the clock. */
export const rowButton = "inline-flex h-10 items-center justify-center text-sm font-semibold ring-[1.5px] ring-rule-strong "
  + "ring-inset transition-colors duration-150 enabled:hover:bg-ink enabled:hover:text-ground disabled:cursor-not-allowed "
  + "disabled:text-muted disabled:ring-rule focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";
/** How the room looks: the layout and the arrow, at the player list's corner. */
export const viewButton = "inline-flex h-8 items-center px-2.5 text-[0.8125rem] font-semibold whitespace-nowrap ring-[1.5px] "
  + "ring-rule-strong ring-inset transition-colors duration-150 hover:bg-ink hover:text-ground focus-visible:outline-2 "
  + "focus-visible:outline-offset-2 focus-visible:outline-focus";
/** On the room's dark band (links too, which are never :enabled). */
export const bandButton = "inline-flex h-9 items-center px-2 text-[0.8125rem] whitespace-nowrap sm:px-3 sm:text-sm font-semibold text-band-ink ring-[1.5px] ring-band-muted "
  + "ring-inset transition-colors duration-150 not-disabled:hover:bg-band-ink not-disabled:hover:text-band "
  + "disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 "
  + "focus-visible:outline-band-ink";
/** The same with a drawn icon for a face; give it an aria-label and a title. */
export const bandIcon = `${bandButton} w-9 justify-center px-0!`;
