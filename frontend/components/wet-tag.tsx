import Link from "@/components/link";

import { RainCloudIcon } from "@/components/icons";
import type { FixtureWeather } from "@/lib/api";
import { wetTag } from "@/lib/weather";

/**
 * A wet game's tag on its time line: a rain cloud and "Wet · 12mm forecast" in 12px 600 ink inside a 1px ink ring. Ink, never
 * fluoro (the forecast is not the model's voice) and never blue (club colours own the hues). Nothing when dry.
 */
export function WetTag({ weather }: { weather: FixtureWeather | null | undefined }) {
  const tag = wetTag(weather);
  if (!tag) return null;
  return (
    <span title={tag.title} data-wet=""
          className="inline-flex items-center gap-1 px-1 text-xs leading-4 font-semibold text-ink ring-1 ring-ink ring-inset">
      <RainCloudIcon className="size-3" />
      {tag.label} · {tag.detail}
    </span>
  );
}

/** The rain cloud alone, for a row beside its opponent (the Players list), its forecast as title and screen-reader text. */
export function WetMark({ weather }: { weather: FixtureWeather | null | undefined }) {
  const tag = wetTag(weather);
  if (!tag) return null;
  return (
    <span title={tag.title} data-wet="" className="inline-flex text-ink">
      <RainCloudIcon className="size-3.5" />
      <span className="sr-only">{tag.title}</span>
    </span>
  );
}

/** The key's line, shown when any game in view is wet: what the tag means, and where the effects are explained. */
export function WetKeyItem() {
  return (
    <span className="flex max-w-[72ch] items-start gap-1.5 text-xs leading-5 text-muted">
      <RainCloudIcon className="mt-1 size-3 shrink-0 text-ink" />
      <span>
        Wet: 5mm or more of rain at the ground on the day (forecast before the game).{" "}
        <Link href="/about/fantasy#wet-weather" className="font-semibold text-ink underline">
          Read about weather effects on fantasy
        </Link>
      </span>
    </span>
  );
}
