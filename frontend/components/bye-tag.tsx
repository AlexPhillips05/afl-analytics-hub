/** "Bye 14" beside a player's positions: graphite text, never fluoro (it's the fixture, not the model). */
export function ByeTag({ label }: { label: string | null }) {
  return label === null ? null : (
    <span data-bye="" className="ml-auto pl-1 text-xs leading-4 whitespace-nowrap text-muted tabular-nums">{label}</span>
  );
}
