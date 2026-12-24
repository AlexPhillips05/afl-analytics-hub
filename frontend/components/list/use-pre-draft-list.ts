"use client";

import { type Dispatch, useCallback, useEffect, useReducer, useRef, useState } from "react";

import type { FantasyPlayerRow } from "@/lib/api";
import type { DraftNotice } from "@/lib/draft/storage";
import { initialListState, type ListAction, listReducer, type ListState, toSaved } from "@/lib/list/state";
import { readList, writeList } from "@/lib/list/storage";

/** A season's pre-draft list: loaded from localStorage after mount, merged with the board, saved after each change
 * (an untouched list isn't saved, so draft mode offers My list only once there is one; opening a saved list doesn't rewrite it). */
export function usePreDraftList(season: number, rows: FantasyPlayerRow[]): {
  state: ListState; dispatch: Dispatch<ListAction>; ready: boolean; notice: DraftNotice;
} {
  const [state, rawDispatch] = useReducer(listReducer, undefined, initialListState);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState<DraftNotice>("none");
  // True once the user has changed the list since it was loaded: only then is it written.
  const changed = useRef(false);
  const dispatch = useCallback((action: ListAction) => {
    if (action.type !== "load") changed.current = true;
    rawDispatch(action);
  }, []);
  // The latest rows, read only when a season loads: league settings change numbers, never who is on the board.
  const rowsRef = useRef(rows);
  rowsRef.current = rows; // eslint-disable-line react-hooks/refs -- latest value for the load effect
  useEffect(() => {
    const loaded = readList(season);
    changed.current = false;
    rawDispatch({ type: "load", list: loaded.list, rows: rowsRef.current });
    setNotice(loaded.notice); // eslint-disable-line react-hooks/set-state-in-effect -- localStorage exists only after mount
    setReady(true);
  }, [season]);
  useEffect(() => {
    if (ready && changed.current && state.saved && !writeList(season, toSaved(state, season))) setNotice("unavailable");
  }, [season, state, ready]);
  return { state, dispatch, ready, notice };
}
