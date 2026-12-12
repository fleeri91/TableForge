import { useState } from "react";
import { toast } from "sonner";
import type { Distance } from "../../config/distances";
import type { StartMethod } from "../../config/startMethods";
import type { RaceImport } from "../RankImportDialog";
import type { RankEmojiImport } from "../RankEmojiImportDialog";
import {
  cellKey,
  EMPTY_EMOJIS,
  makeRow,
  MAX_ROWS,
  sortEmojis,
  withTopPick,
  type CellRef,
  type HandicapPosition,
  type Trend,
} from "./model";
import type { TableState } from "./tableState";

// ── Table data ──────────────────────────────────────────────────────────────
// The table's state, with a getter and setter per kind of mark, bulk edits
// for a Ctrl+click selection, and row and column operations.

export type TableData = ReturnType<typeof useTableData>;

export function useTableData(initial: TableState) {
  const [columns, setColumns] = useState(initial.columns);
  const [rows, setRows] = useState(initial.rows);
  const [cellColors, setCellColors] = useState(initial.cellColors);
  const [cellEmojis, setCellEmojis] = useState(initial.cellEmojis);
  const [cellDisabled, setCellDisabled] = useState(initial.cellDisabled);
  const [cellHandicaps, setCellHandicaps] = useState(initial.cellHandicaps);
  const [columnTopPicks, setColumnTopPicks] = useState(initial.columnTopPicks);
  const [cellTrends, setCellTrends] = useState(initial.cellTrends);
  const [cellElite, setCellElite] = useState(initial.cellElite);
  const [cellEliteTrainer, setCellEliteTrainer] = useState(
    initial.cellEliteTrainer,
  );
  const [cellAtgScratched, setCellAtgScratched] = useState(
    initial.cellAtgScratched,
  );
  // Never set here: an ATG update remounts the editor with a new table.
  const [atgGameId] = useState(initial.atgGameId);

  const state: TableState = {
    columns,
    rows,
    cellColors,
    cellEmojis,
    cellDisabled,
    cellHandicaps,
    columnTopPicks,
    cellTrends,
    cellElite,
    cellEliteTrainer,
    cellAtgScratched,
    ...(atgGameId !== undefined ? { atgGameId } : {}),
  };

  // ── Cell accessors ────────────────────────────────────────────────────────

  const getCellColor = (rId: string, cId: string) =>
    cellColors[cellKey(rId, cId)] ?? null;
  const setCellColor = (rId: string, cId: string, color: string | null) =>
    setCellColors((prev) => {
      const next = { ...prev };
      if (color === null) delete next[cellKey(rId, cId)];
      else next[cellKey(rId, cId)] = color;
      return next;
    });

  const getCellEmojis = (rId: string, cId: string) =>
    cellEmojis[cellKey(rId, cId)] ?? EMPTY_EMOJIS;
  const toggleCellEmoji = (rId: string, cId: string, emoji: string) => {
    // Removing an emoji that is the column's top pick also clears the pick.
    if (
      columnTopPicks[cId]?.[emoji] === rId &&
      getCellEmojis(rId, cId).includes(emoji)
    ) {
      setColumnTopPicks((prev) => withTopPick(prev, cId, emoji, null));
    }
    setCellEmojis((prev) => {
      const k = cellKey(rId, cId);
      const current = prev[k] ?? [];
      const next = current.includes(emoji)
        ? current.filter((e) => e !== emoji)
        : sortEmojis([...current, emoji]);
      if (next.length === 0) {
        const { [k]: _, ...rest } = prev;
        return rest;
      }
      return { ...prev, [k]: next };
    });
  };

  // The emojis in this cell that are their column's top pick.
  const getCellTopPicks = (rId: string, cId: string) => {
    const picks = columnTopPicks[cId];
    if (!picks) return EMPTY_EMOJIS;
    const mine = Object.keys(picks).filter((e) => picks[e] === rId);
    return mine.length > 0 ? mine : EMPTY_EMOJIS;
  };
  // Marking an emoji as top pick replaces that emoji's previous pick in the
  // same column; other emojis' picks are unaffected.
  const toggleCellTopPick = (rId: string, cId: string, emoji: string) =>
    setColumnTopPicks((prev) =>
      withTopPick(prev, cId, emoji, prev[cId]?.[emoji] === rId ? null : rId),
    );

  const isCellDisabled = (rId: string, cId: string) =>
    cellDisabled[cellKey(rId, cId)] ?? false;
  const toggleCellDisabled = (rId: string, cId: string) => {
    const k = cellKey(rId, cId);
    // Unscratched by the user, a horse is theirs to scratch again.
    if (cellDisabled[k]) forgetAtgScratched([k]);
    setCellDisabled((prev) => {
      if (prev[k]) {
        const { [k]: _, ...rest } = prev;
        return rest;
      }
      return { ...prev, [k]: true };
    });
  };
  const forgetAtgScratched = (keys: string[]) =>
    setCellsFlag(setCellAtgScratched, keys, false);

  const getCellHandicap = (rId: string, cId: string) =>
    cellHandicaps[cellKey(rId, cId)] ?? null;
  const setCellHandicap = (
    rId: string,
    cId: string,
    meters: number,
    position: HandicapPosition,
  ) => {
    setCellHandicaps((prev) => ({
      ...prev,
      [cellKey(rId, cId)]: { meters, position },
    }));
    // Handicaps only exist in volt starts, so adding one makes the race volt.
    setColumnStartMethod(cId, "V");
  };
  const columnHasHandicap = (cId: string) =>
    rows.some((r) => cellKey(r.id, cId) in cellHandicaps);
  const clearCellHandicap = (rId: string, cId: string) =>
    setCellHandicaps((prev) => {
      const k = cellKey(rId, cId);
      if (!(k in prev)) return prev;
      const { [k]: _, ...rest } = prev;
      return rest;
    });

  const getCellTrend = (rId: string, cId: string) =>
    cellTrends[cellKey(rId, cId)] ?? null;
  const setCellTrend = (rId: string, cId: string, trend: Trend | null) =>
    setCellTrends((prev) => {
      const k = cellKey(rId, cId);
      if (trend === null) {
        if (!(k in prev)) return prev;
        const { [k]: _, ...rest } = prev;
        return rest;
      }
      return { ...prev, [k]: trend };
    });

  const isCellElite = (rId: string, cId: string) =>
    cellElite[cellKey(rId, cId)] ?? false;
  const isCellEliteTrainer = (rId: string, cId: string) =>
    cellEliteTrainer[cellKey(rId, cId)] ?? false;

  // ── Bulk cell operations (Ctrl+click selection) ───────────────────────────

  const setCellsColor = (keys: string[], color: string | null) =>
    setCellColors((prev) => {
      const next = { ...prev };
      for (const k of keys) {
        if (color === null) delete next[k];
        else next[k] = color;
      }
      return next;
    });

  const setCellsTrend = (keys: string[], trend: Trend | null) =>
    setCellTrends((prev) => {
      const next = { ...prev };
      for (const k of keys) {
        if (trend === null) delete next[k];
        else next[k] = trend;
      }
      return next;
    });

  const setCellsFlag = (
    setter: React.Dispatch<React.SetStateAction<Record<string, boolean>>>,
    keys: string[],
    on: boolean,
  ) =>
    setter((prev) => {
      if (keys.every((k) => (prev[k] ?? false) === on)) return prev;
      const next = { ...prev };
      for (const k of keys) {
        if (on) next[k] = true;
        else delete next[k];
      }
      return next;
    });

  // Adds the emoji to every cell, or — when they all have it already —
  // removes it from every cell (clearing any top pick it held).
  const toggleCellsEmoji = (cells: CellRef[], emoji: string) => {
    const remove = cells.every((c) => getCellEmojis(c.rowId, c.colId).includes(emoji));
    if (remove) {
      setColumnTopPicks((prev) => {
        let next = prev;
        for (const c of cells)
          if (next[c.colId]?.[emoji] === c.rowId)
            next = withTopPick(next, c.colId, emoji, null);
        return next;
      });
    }
    setCellEmojis((prev) => {
      const next = { ...prev };
      for (const { rowId, colId } of cells) {
        const k = cellKey(rowId, colId);
        const current = next[k] ?? [];
        if (remove) {
          const left = current.filter((e) => e !== emoji);
          if (left.length === 0) delete next[k];
          else next[k] = left;
        } else if (!current.includes(emoji)) {
          next[k] = sortEmojis([...current, emoji]);
        }
      }
      return next;
    });
  };

  // ── Column operations ─────────────────────────────────────────────────────
  // Columns are fixed by the template (one per race) — no add or delete.

  const setColumnDistance = (colId: string, distance: Distance) =>
    setColumns((prev) =>
      prev.map((c) => (c.id === colId ? { ...c, distance } : c)),
    );

  const setColumnStartMethod = (colId: string, startMethod: StartMethod) =>
    setColumns((prev) =>
      prev.map((c) => (c.id === colId ? { ...c, startMethod } : c)),
    );

  // ── Rank import ───────────────────────────────────────────────────────────
  // Start number N maps to the table's Nth row. Only the imported starts'
  // cells change; the rest of the column keeps its colors.

  const importRanks = (imports: RaceImport[], markScratched: boolean) => {
    const targets = imports.flatMap(({ raceId, starts }) =>
      starts.flatMap((s) => {
        const row = rows[s.startNumber - 1];
        return row ? [{ key: cellKey(row.id, raceId), start: s }] : [];
      }),
    );
    setCellColors((prev) => {
      const next = { ...prev };
      for (const { key, start } of targets) next[key] = start.color;
      return next;
    });
    if (markScratched) {
      setCellDisabled((prev) => {
        const next = { ...prev };
        for (const { key, start } of targets)
          if (start.scratched) next[key] = true;
        return next;
      });
    }
  };

  // Adds one tipster emoji to each imported start's cell. Emojis already on
  // a cell stay; start numbers without a row are skipped.
  const importRankEmojis = (emoji: string, imports: RankEmojiImport[]) =>
    setCellEmojis((prev) => {
      const next = { ...prev };
      for (const { raceId, startNumbers } of imports) {
        for (const n of startNumbers) {
          const row = rows[n - 1];
          if (!row) continue;
          const k = cellKey(row.id, raceId);
          const current = next[k] ?? [];
          if (!current.includes(emoji)) next[k] = sortEmojis([...current, emoji]);
        }
      }
      return next;
    });

  // ── Row operations ────────────────────────────────────────────────────────
  // Rows cap at MAX_ROWS (the largest a template ever starts with) — adding
  // is only ever "restoring" capacity freed up by a previous delete.

  // A table from an ATG file has exactly the round's start numbers, so no
  // rows can be added to it either.
  const canAddRow = atgGameId === undefined && rows.length < MAX_ROWS;
  const addRow = () => {
    if (!canAddRow) return;
    setRows((prev) => (prev.length >= MAX_ROWS ? prev : [...prev, makeRow()]));
  };

  // Start numbers come from row position, so only the bottom row can be
  // deleted — removing a middle row would shift every later horse's marks
  // onto the wrong number. A deleted row's cell data stays keyed by its id,
  // so undo only has to put the row itself back at the end. Returns whether
  // the row was deleted.
  // A table from an ATG file has exactly the round's start numbers, so its
  // rows can't be deleted.
  const canDeleteRow = (rowId: string) =>
    atgGameId === undefined &&
    rows.length > 1 &&
    rows[rows.length - 1].id === rowId;
  const deleteRow = (rowId: string) => {
    if (!canDeleteRow(rowId)) return false;
    const index = rows.length - 1;
    const row = rows[index];
    setRows((prev) => prev.filter((r) => r.id !== rowId));
    toast(`Rad ${index + 1} raderad`, {
      // Longer than the default, so there's time to reach for Undo.
      duration: 8000,
      action: {
        label: "Ångra",
        onClick: () =>
          setRows((prev) =>
            prev.some((r) => r.id === row.id) || prev.length >= MAX_ROWS
              ? prev
              : [...prev, row],
          ),
      },
    });
    return true;
  };

  return {
    state,
    getCellColor,
    setCellColor,
    getCellEmojis,
    toggleCellEmoji,
    getCellTopPicks,
    toggleCellTopPick,
    isCellDisabled,
    toggleCellDisabled,
    getCellHandicap,
    setCellHandicap,
    clearCellHandicap,
    columnHasHandicap,
    getCellTrend,
    setCellTrend,
    isCellElite,
    isCellEliteTrainer,
    setCellsColor,
    setCellsTrend,
    setCellsDisabled: (keys: string[], on: boolean) => {
      if (!on) forgetAtgScratched(keys);
      setCellsFlag(setCellDisabled, keys, on);
    },
    setCellsElite: (keys: string[], on: boolean) =>
      setCellsFlag(setCellElite, keys, on),
    setCellsEliteTrainer: (keys: string[], on: boolean) =>
      setCellsFlag(setCellEliteTrainer, keys, on),
    toggleCellsEmoji,
    setColumnDistance,
    setColumnStartMethod,
    importRanks,
    importRankEmojis,
    canAddRow,
    addRow,
    canDeleteRow,
    deleteRow,
  };
}
