import type { ReactNode } from "react";

/** Empty and error states: a ruled block in the page's own voice, not a floating card. */
export function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div role="status" className="max-w-2xl border-t-[3px] border-rule-strong pt-4">
      <h2 className="cond text-2xl leading-tight">{title}</h2>
      <div className="mt-2 text-sm leading-6 text-muted">{children}</div>
    </div>
  );
}
