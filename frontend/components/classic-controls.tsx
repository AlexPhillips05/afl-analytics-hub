"use client";

import { useCallback } from "react";

import { ExportIcon } from "@/components/icons";
import Link from "@/components/link";
import { PlayerSearch } from "@/components/player-search";
import { ICON_ACTION, SEGMENT, segmentState } from "@/components/segmented";
import { CLASSIC_POSITIONS, classicExportHref, classicHref, type ClassicParams } from "@/lib/classic";

/** Position, search and CSV; every change is a URL. */
export function ClassicControls({ params }: { params: ClassicParams }) {
  const hrefFor = useCallback((q: string | undefined) => classicHref(params, { q }), [params]);
  return (
    <div className="flex flex-wrap items-end gap-x-4 gap-y-3 sm:gap-x-6">
      <div role="group" aria-labelledby="classic-position" className="flex flex-col gap-1">
        <span id="classic-position" className="text-xs font-semibold text-muted">Position</span>
        <div className="flex">
          {[undefined, ...CLASSIC_POSITIONS].map((pos) => (
            <Link key={pos ?? "all"} href={classicHref(params, { pos })} scroll={false}
                  aria-current={params.pos === pos ? "true" : undefined}
                  className={`${SEGMENT} ${segmentState(params.pos === pos)}`}>
              {pos ?? "All"}
            </Link>
          ))}
        </div>
      </div>
      {/* One unit, on its own line on phones: beside the buttons the search box was squeezed narrower than itself. */}
      <div className="flex w-full items-end gap-2 sm:w-auto">
        <PlayerSearch q={params.q} hrefFor={hrefFor} className="min-w-0 flex-1 sm:w-48 sm:flex-none" />
        <a href={classicExportHref(params)} download aria-label="Export CSV" title="Export CSV" className={ICON_ACTION}>
          <ExportIcon />
        </a>
      </div>
    </div>
  );
}
