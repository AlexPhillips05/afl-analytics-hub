/** A button in the panels beside the squad: 40px to a finger, shorter where there is a mouse and room is tight. */
export const PANEL_BUTTON = "flex h-10 shrink-0 items-center justify-center border-[1.5px] border-rule-strong "
  + "bg-surface px-2.5 text-sm font-semibold whitespace-nowrap text-ink transition-colors duration-150 "
  + "hover:bg-ground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus "
  + "disabled:cursor-not-allowed disabled:opacity-40 "
  + "aria-disabled:cursor-not-allowed aria-disabled:opacity-40 xl:h-8 xl:pointer-coarse:h-10";
/** A button set in a line of text. Its touch area is 40px tall without moving the line. */
export const TEXT_BUTTON = "relative font-semibold whitespace-nowrap text-ink underline underline-offset-[3px] "
  + "after:absolute after:-inset-x-1 after:-inset-y-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 "
  + "focus-visible:outline-focus";
/** The panels' close button, its cross in line with the panel's edge. */
export const CLOSE_BUTTON = "-my-1.5 -mr-3 flex size-10 shrink-0 items-center justify-center text-muted "
  + "transition-colors duration-150 hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 "
  + "focus-visible:outline-focus";
