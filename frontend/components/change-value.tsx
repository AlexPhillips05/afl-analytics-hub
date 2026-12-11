import { changeTone } from "@/lib/ratings";

/**
 * A formatted rating change ("▲ +4.1"): the arrow in green (up) or red (down), the signed amount in ink. A change that rounds
 * to nothing ("–") stays muted. `data-change` carries the whole text.
 */
export function ChangeValue({ text }: { text: string }) {
  const tone = changeTone(text);
  if (tone === "flat") return <span data-change={text} className="text-muted">{text}</span>;
  return (
    <span data-change={text} className="text-ink">
      <span className={tone === "up" ? "text-up" : "text-down"}>{text.slice(0, 1)}</span>
      {text.slice(1)}
    </span>
  );
}
