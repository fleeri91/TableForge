import { useCallback, useEffect, useRef } from "react";
import type { TableState } from "./tableState";

  // ── Persist to localStorage ────────────────────────────────────────────────
  // Debounced: typing fires many state updates in
  // quick succession, and writing the whole table to localStorage on every one
  // of them (synchronously) is what actually causes visible jank. Only the
  // settled value after a short quiet period gets written, and any pending
  // write is flushed immediately on unmount so switching templates/saves
  // never drops the last edit.
export function usePersist(
  state: TableState,
  storageKey: string,
  // Mirrors the live snapshot out to the parent (e.g. for building a share
  // link) without waiting on the debounced localStorage write.
  snapshotRef?: React.RefObject<Record<string, unknown> | null>,
  // Called with the snapshot once edits settle (alongside the debounced
  // localStorage write) — but not on unmount, when the table is being left.
  onSettle?: (snapshot: Record<string, unknown>) => void,
) {
  // The latest committed state, for the timer and unmount flush below and
  // the parent's snapshotRef. Updated in an effect, which runs before any of
  // them can read it.
  const latestSnapshotRef = useRef<Record<string, unknown>>({});
  useEffect(() => {
    const snapshot = state as unknown as Record<string, unknown>;
    latestSnapshotRef.current = snapshot;
    if (snapshotRef) snapshotRef.current = snapshot;
  });

  const persist = useCallback(() => {
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify(latestSnapshotRef.current),
      );
    } catch {
      /* storage full or unavailable */
    }
  }, [storageKey]);

  // Whether an edit is waiting on the debounce. Only then does closing the
  // table write it: an idle editor must not write its copy back over newer
  // data put under the same key (an ATG update, or reopening a save).
  const pending = useRef(false);

  // Kept in a ref so a new callback each render doesn't restart the debounce.
  const onSettleRef = useRef(onSettle);
  useEffect(() => {
    onSettleRef.current = onSettle;
  });

  useEffect(() => {
    pending.current = true;
    const timeout = window.setTimeout(() => {
      pending.current = false;
      persist();
      onSettleRef.current?.(latestSnapshotRef.current);
    }, PERSIST_DEBOUNCE_MS);
    return () => window.clearTimeout(timeout);
  }, [
    persist,
    state.columns,
    state.rows,
    state.cellColors,
    state.cellEmojis,
    state.cellDisabled,
    state.cellHandicaps,
    state.columnTopPicks,
    state.cellTrends,
    state.cellElite,
    state.cellEliteTrainer,
    state.cellAtgScratched,
    state.atgGameId,
  ]);

  useEffect(
    () => () => {
      if (pending.current) persist();
    },
    [persist],
  );
}

const PERSIST_DEBOUNCE_MS = 400;
