import { migrateCellColors } from "../../config/cellColors";
import { isDistance } from "../../config/distances";
import { isStartMethod } from "../../config/startMethods";
import type { TableTemplate } from "../../config/templates";
import {
  COL_W,
  loadTopPicks,
  makeRow,
  OLD_COL_W,
  OLD_ROW_H,
  ROW_H,
  sortEmojis,
  uid,
  type Column,
  type ColumnTopPicks,
  type Handicap,
  type Row,
  type Trend,
} from "./model";

// ── Table state ─────────────────────────────────────────────────────────────
// Everything a table holds. Cell maps are keyed by cellKey (rowId:colId).
// This is also the snapshot that is saved, shared and ranked.

export interface TableState {
  columns: Column[];
  rows: Row[];
  cellColors: Record<string, string>;
  cellEmojis: Record<string, string[]>;
  cellDisabled: Record<string, boolean>;
  cellHandicaps: Record<string, Handicap>;
  columnTopPicks: ColumnTopPicks;
  cellTrends: Record<string, Trend>;
  // Cells whose start has an elite (star) driver.
  cellElite: Record<string, boolean>;
  // Cells whose start has an elite (star) trainer.
  cellEliteTrainer: Record<string, boolean>;
  // Scratched cells that an ATG file marked, as opposed to the user: only
  // these go when "Strukna" is unchecked in the ATG dialog.
  cellAtgScratched: Record<string, boolean>;
  // The ATG round the table was imported from or last updated with. Always
  // last, and left out when there is none, so saved JSON stays comparable.
  atgGameId?: string;
}

export function loadSaved(key: string) {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as Record<
      string,
      unknown
    > | null;
  } catch {
    return null;
  }
}

const isNumberList = (v: unknown): v is number[] =>
  Array.isArray(v) && v.every((n) => typeof n === "number");

// Builds a table from a save or share link, migrating whatever older
// versions stored differently — or a fresh one of the template if there's
// nothing to load.
export function loadTable(
  saved: Record<string, unknown> | null,
  template: TableTemplate,
): TableState {
  const savedColumns = saved?.columns as Column[] | undefined;
  const savedRows = saved?.rows as Row[] | undefined;

  const columns =
    Array.isArray(savedColumns) && savedColumns.length > 0
      ? // Older saves may predate the distance/startMethod fields, and a
        // share link may carry values this version doesn't know — default
        // them.
        savedColumns.map(({ starters, ...c }) => ({
          ...c,
          width: c.width === OLD_COL_W ? COL_W : c.width,
          distance: isDistance(c.distance) ? c.distance : "M",
          startMethod: isStartMethod(c.startMethod) ? c.startMethod : "A",
          ...(isNumberList(starters) ? { starters } : {}),
        }))
      : Array.from({ length: template.columns }, (_, i): Column => ({
          id: uid(),
          name: `${template.columnPrefix}:${i + 1}`,
          width: COL_W,
          distance: "M",
          startMethod: "A",
        }));

  const rows =
    Array.isArray(savedRows) && savedRows.length > 0
      ? savedRows.map((r) =>
          r.height === OLD_ROW_H ? { ...r, height: ROW_H } : r,
        )
      : Array.from({ length: template.rows }, () => makeRow());

  return {
    columns,
    rows,
    cellColors: migrateCellColors(
      (saved?.cellColors as Record<string, string>) ?? {},
    ),
    cellEmojis: Object.fromEntries(
      Object.entries((saved?.cellEmojis as Record<string, string[]>) ?? {}).map(
        ([k, v]) => [k, sortEmojis(v)],
      ),
    ),
    cellDisabled: (saved?.cellDisabled as Record<string, boolean>) ?? {},
    cellHandicaps: (saved?.cellHandicaps as Record<string, Handicap>) ?? {},
    columnTopPicks: loadTopPicks(saved?.columnTopPicks),
    cellTrends: (saved?.cellTrends as Record<string, Trend>) ?? {},
    cellElite: (saved?.cellElite as Record<string, boolean>) ?? {},
    cellEliteTrainer: (saved?.cellEliteTrainer as Record<string, boolean>) ?? {},
    cellAtgScratched: (saved?.cellAtgScratched as Record<string, boolean>) ?? {},
    ...(typeof saved?.atgGameId === "string"
      ? { atgGameId: saved.atgGameId }
      : {}),
  };
}

// Whether a live table matches its stored save. A save written before a
// migration doesn't match the migrated live table byte for byte, so the
// stored copy is loaded the same way before the two are compared —
// otherwise such saves would always look changed.
export function matchesSaved(
  snapshot: Record<string, unknown> | null,
  raw: string | null,
  template: TableTemplate,
): boolean {
  if (snapshot === null || raw === null) return snapshot === null && raw === null;
  try {
    const stored = JSON.parse(raw) as Record<string, unknown> | null;
    return JSON.stringify(snapshot) === JSON.stringify(loadTable(stored, template));
  } catch {
    return false;
  }
}
