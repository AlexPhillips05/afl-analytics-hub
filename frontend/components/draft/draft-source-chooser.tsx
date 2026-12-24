"use client";

const button = "flex h-10 items-center px-4 text-sm font-semibold ring-[1.5px] ring-rule-strong ring-inset "
  + "transition-colors duration-150 hover:bg-ink hover:text-ground focus-visible:outline-2 "
  + "focus-visible:outline-offset-2 focus-visible:outline-focus";

/** The first question in a season's draft mode: rank with the model, your pre-draft list, or an imported CSV. */
export function DraftSourceChooser({ hasSaved, savedName, hasList, listUrl, onModel, onList, onSaved, onImport }: {
  hasSaved: boolean; hasList: boolean; listUrl: string; onList: () => void; savedName?: string; onModel: () => void; onSaved: () => void; onImport: () => void;
}) {
  return (
    <section aria-label="Choose rankings for this draft"
             className="flex flex-col gap-3 border-y-[3px] border-rule-strong py-3">
      <div className="flex flex-col gap-1">
        <h2 className="cond text-lg">Draft with which rankings?</h2>
        <p className="max-w-[72ch] text-sm leading-6 text-muted">
          Mark each pick as Taken (another team&apos;s) or Draft (yours); VORP, tiers and My team update as you go.
          Your marks are saved in this browser, one draft per season.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} onClick={onModel}>Model rankings</button>
        {hasList ? (
          <button type="button" className={button} onClick={onList}>My list</button>
        ) : (
          <a href={listUrl} className={button}>Make a pre-draft list</a>
        )}
        {hasSaved ? (
          <button type="button" className={button} onClick={onSaved}>Imported CSV ({savedName})</button>
        ) : null}
        <button type="button" className={button} onClick={onImport}>Import a CSV</button>
      </div>
    </section>
  );
}
