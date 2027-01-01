import { FlameIcon, SnowflakeIcon } from "@/components/icons";
import { MARK_LABELS } from "@/lib/list/marks";
import type { Mark } from "@/lib/list/types";

/** The flame or snowflake itself, in its colour: the user's note, so never fluoro (the model's voice). */
export function MarkGlyph({ mark, className = "size-4" }: { mark: Mark; className?: string }) {
  return mark === "hot" ? <FlameIcon className={`${className} text-hot`} /> : <SnowflakeIcon className={`${className} text-cold`} />;
}

/** A marked player's icon beside his name, named for screen readers and in its title. */
export function MarkIcon({ mark }: { mark: Mark }) {
  const label = `Marked ${MARK_LABELS[mark].toLowerCase()}`;
  return <span role="img" aria-label={label} title={label} className="flex shrink-0"><MarkGlyph mark={mark} /></span>;
}
