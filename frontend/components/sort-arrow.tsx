/** The mark beside the head a table is sorted by: ▼ highest first, ▲ lowest first. `aria-sort` on the head says it to
 * screen readers. `tight`: smaller and closer, for 32px columns. */
export function SortArrow({ dir, tight = false }: { dir: "asc" | "desc"; tight?: boolean }) {
  return (
    <span aria-hidden="true" className={tight ? "text-[0.5rem]" : "ml-0.5"}>{dir === "desc" ? "▼" : "▲"}</span>
  );
}
