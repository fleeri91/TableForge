// Shared types and pure helpers for the table editor and its parts.

import type { Distance } from "../../config/distances";
import type { StartMethod } from "../../config/startMethods";
import { CELL_EMOJIS } from "../../config/cellEmojis";


export type HandicapPosition = "above" | "below";
// Whether a start's form is trending up or down.
export type Trend = "up" | "down";

export interface Handicap {
  meters: number;
  position: HandicapPosition;
}

export interface Column {
  id: string;
  name: string;
  width: number;
  distance: Distance;
  startMethod: StartMethod;
  // The start numbers in this race, from an ATG file. Numbers not listed
  // have no horse and are left out of the ranking. Absent for races set up
  // by hand.
  starters?: number[];
}

export interface Row {
  id: string;
  height: number;
}

// Each emoji can be highlighted as a column's top pick in at most one cell
// of that column: column id → emoji → row id.
export type ColumnTopPicks = Record<string, Record<string, string>>;

// Older saves stored a single { rowId, emoji } pick per column.
export function loadTopPicks(raw: unknown): ColumnTopPicks {
  if (!raw || typeof raw !== "object") return {};
  const out: ColumnTopPicks = {};
  for (const [cId, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== "object") continue;
    const legacy = v as { rowId?: unknown; emoji?: unknown };
    if (typeof legacy.rowId === "string" && typeof legacy.emoji === "string")
      out[cId] = { [legacy.emoji]: legacy.rowId };
    else out[cId] = v as Record<string, string>;
  }
  return out;
}

// Sets (or, with null, clears) the cell holding `emoji`'s top pick in a
// column, dropping the column entry once it has no picks left.
export function withTopPick(
  picks: ColumnTopPicks,
  cId: string,
  emoji: string,
  rId: string | null,
): ColumnTopPicks {
  const col = { ...picks[cId] };
  if (rId === null) delete col[emoji];
  else col[emoji] = rId;
  const next = { ...picks, [cId]: col };
  if (Object.keys(col).length === 0) delete next[cId];
  return next;
}

export interface CellRef {
  rowId: string;
  colId: string;
}

// The value every item shares, or undefined when they differ.
export function common<T>(values: T[]): T | undefined {
  return values.every((v) => v === values[0]) ? values[0] : undefined;
}

export function uid() {
  return crypto.randomUUID();
}

export function colLabel(index: number): string {
  if (index < 26) return String.fromCharCode(65 + index);
  return (
    String.fromCharCode(65 + Math.floor(index / 26) - 1) +
    String.fromCharCode(65 + (index % 26))
  );
}


// Default cell size. Tables saved at the old defaults (140 × 36) are moved
// up to these on load; there's no resizing UI, so any other value was set
// on purpose and is kept.
export const COL_W = 168;
export const ROW_H = 44;
export const OLD_COL_W = 140;
export const OLD_ROW_H = 36;

export function makeRow(height = ROW_H): Row {
  return { id: uid(), height };
}

// Whether a race from an ATG file has no horse with this start number.
// Races set up by hand never do: every row is a horse.
export function hasNoHorse(
  col: { starters?: number[] },
  startNumber: number,
): boolean {
  return col.starters !== undefined && !col.starters.includes(startNumber);
}

export function cellKey(rowId: string, colId: string) {
  return `${rowId}:${colId}`;
}

// Shared reference for "no emojis" so cells without any keep a referentially
// stable prop across renders — letting TableCell's memo actually skip them.
export const EMPTY_EMOJIS: string[] = [];

// Emojis always display in the order CELL_EMOJIS declares them, regardless of
// the order they were added. Unknown emojis (e.g. removed from the config)
// keep their relative order at the end.
const EMOJI_ORDER = new Map(CELL_EMOJIS.map((e, i) => [e.value, i]));
export function sortEmojis(emojis: string[]): string[] {
  const rank = (e: string) => EMOJI_ORDER.get(e) ?? Infinity;
  return [...emojis].sort((a, b) => rank(a) - rank(b));
}

// Rows cap here (the largest a template ever starts with) — adding is only
// ever "restoring" capacity freed up by a previous delete.
export const MAX_ROWS = 15;
