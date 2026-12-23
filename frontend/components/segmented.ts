/** The joined segmented buttons the fantasy pages use (Rankings and Player trends): 40px, edged, the chosen one ink. */
export const SEGMENT =
  "-ml-[1.5px] flex h-10 items-center border-[1.5px] border-rule-strong px-3 text-sm font-semibold first:ml-0 " +
  "transition-colors duration-150 focus-visible:relative focus-visible:z-[1]";
export const segmentState = (on: boolean) => (on ? "bg-ink text-ground" : "bg-surface text-ink hover:bg-ground");
