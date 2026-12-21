"use client";

import { type Dispatch, useEffect, useReducer, useState } from "react";

import { type DraftAction, draftReducer } from "@/lib/draft/state";
import { type DraftNotice, readDraft, writeDraft } from "@/lib/draft/storage";
import { emptyDraft, type DraftState } from "@/lib/draft/types";

/**
 * A season's draft state: empty for the server render and hydration, then loaded from localStorage; every change after
 * that is saved. `notice` says when saved data was dropped or can't be saved.
 */
export function useDraft(season: number): {
  state: DraftState; dispatch: Dispatch<DraftAction>; ready: boolean; notice: DraftNotice;
} {
  const [state, dispatch] = useReducer(draftReducer, undefined, emptyDraft);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState<DraftNotice>("none");
  useEffect(() => {
    const loaded = readDraft(season);
    dispatch({ type: "load", state: loaded.state });
    setNotice(loaded.notice); // eslint-disable-line react-hooks/set-state-in-effect -- localStorage exists only after mount
    setReady(true);
  }, [season]);
  useEffect(() => {
    if (ready && !writeDraft(season, state)) setNotice("unavailable"); // eslint-disable-line react-hooks/set-state-in-effect -- see above
  }, [season, state, ready]);
  return { state, dispatch, ready, notice };
}
