import Link from "@/components/link";
import { SEGMENT, segmentState } from "@/components/segmented";
import { CLASSIC_PATH } from "@/lib/classic";

const VIEWS = [
  { view: "squad", label: "Squad", href: "/fantasy/classic" },
  { view: "prices", label: "Prices", href: CLASSIC_PATH },
] as const;

/** Classic's two pages, drawn as joined segments under the title of each. */
export function ClassicSwitch({ on }: { on: "squad" | "prices" }) {
  return (
    <nav aria-label="Classic views" className="flex">
      {VIEWS.map(({ view, label, href }) => (
        <Link key={view} href={href} aria-current={view === on ? "page" : undefined}
              className={`${SEGMENT} ${segmentState(view === on)}`}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
