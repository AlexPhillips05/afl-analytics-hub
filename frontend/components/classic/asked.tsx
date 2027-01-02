import { FOCUS_HOME } from "@/components/classic/keep-focus";
import { CrossIcon } from "@/components/icons";
import type { SquadControl } from "@/components/classic/use-squad";

/** What the visitor has asked for, each undone by its own button: players locked and ruled out (our squad only), kept
 * and not traded in (their team only) and their own numbers. The one place to take back a lock
 * on a player who isn't in the squad on show, as when no squad
 * fits the locks. */
export function Asked({ squad, names }: { squad: SquadControl; names: Map<string, string> }) {
  const { act, ours, stage, state } = squad;
  const team = stage === "team";
  const groups = [
    { title: "Locked", ids: ours ? state.locked : [], undo: "Unlock",
      clear: (id: string) => act({ type: "unlock", id }) },
    { title: "Ruled out", ids: ours ? state.out : [], undo: "Allow",
      clear: (id: string) => act({ type: "allow", id }) },
    { title: "Keeping", ids: team ? state.hold : [], undo: "Stop keeping",
      clear: (id: string) => act({ type: "unlock", id }) },
    { title: "Not trading in", ids: team ? state.avoid : [], undo: "Allow",
      clear: (id: string) => act({ type: "allow", id }) },
    { title: "Your numbers", ids: Object.keys(state.edits), undo: "Use our numbers for",
      clear: (id: string) => act({ type: "edit", id, edit: null }) },
  ].filter((g) => g.ids.length > 0);
  if (groups.length === 0) return null;
  return (
    <section {...FOCUS_HOME} id="classic-asked" tabIndex={-1} aria-label="What you asked for"
             className="flex scroll-mt-24 flex-col gap-2 border-t-[1.5px] border-rule-strong bg-surface px-4 py-3
               text-sm outline-none">
      {groups.map(({ title, ids, undo, clear }) => (
        <div key={title}>
          <h2 className="font-semibold">{title}</h2>
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {ids.map((id) => (
              <li key={id}>
                <button type="button" aria-label={`${undo} ${names.get(id)}`} title={`${undo} ${names.get(id)}`}
                        onClick={() => clear(id)}
                        className="flex h-10 items-center gap-2 px-2.5 ring-1 ring-rule-strong transition-colors
                          duration-150 ring-inset hover:bg-ground focus-visible:outline-2
                          focus-visible:outline-offset-2 focus-visible:outline-focus xl:h-8
                          xl:pointer-coarse:h-10">
                  {names.get(id)} <CrossIcon className="size-3" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
