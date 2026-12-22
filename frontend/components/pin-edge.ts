/**
 * Phones: tables that scroll sideways bleed to the screen edge (`-mx-4 px-4`), and a pinned (sticky) cell sticks inside
 * that 16px padding, so scrolled columns showed through the strip to its left. This paints the strip in the cell's own
 * background (`bg-inherit`: ground, or a tinted row), and takes taps there, so a hidden cell can't be tapped through it.
 * Add it to every sticky left cell in such a table.
 */
export const PIN_EDGE = "max-sm:before:absolute max-sm:before:inset-y-0 "
  + "max-sm:before:-left-4 max-sm:before:w-4 max-sm:before:bg-inherit max-sm:before:content-['']";
