import { memo, useCallback, useEffect, useRef, useState } from "react";
import { CarFront, ChevronDown, Plus, RotateCcw, Star, TrendingDown, TrendingUp, X } from "lucide-react";
import { CELL_COLORS, migrateCellColors } from "../config/cellColors";
import { CELL_EMOJIS } from "../config/cellEmojis";
import type { TableTemplate } from "../config/templates";
import { RankImportDialog, type RaceImport } from "./RankImportDialog";
import { DistanceMeter } from "./DistanceMeter";
import { POINTS } from "../lib/ranking";
import {
  DISTANCES,
  DISTANCE_INFO,
  type Distance,
} from "../config/distances";
import { START_METHOD_INFO, type StartMethod } from "../config/startMethods";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Switch } from "@/components/ui/switch";

// ── Types ──────────────────────────────────────────────────────────────────

type HandicapPosition = "above" | "below";
// Whether a start's form is trending up or down.
type Trend = "up" | "down";
// How highly a start's driver or trainer is rated: a star, or good — a
// notch below.
type Level = "elite" | "good";

interface Handicap {
  meters: number;
  position: HandicapPosition;
}

interface Column {
  id: string;
  name: string;
  width: number;
  distance: Distance;
  startMethod: StartMethod;
}

interface Row {
  id: string;
  height: number;
}

// Each emoji can be highlighted as a column's top pick in at most one cell
// of that column: column id → emoji → row id.
type ColumnTopPicks = Record<string, Record<string, string>>;

// Older saves stored a single { rowId, emoji } pick per column.
function loadTopPicks(raw: unknown): ColumnTopPicks {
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
function withTopPick(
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

interface CellRef {
  rowId: string;
  colId: string;
}

interface ContextMenuState {
  // The triggering cell — the desktop menu opens beside it.
  anchor: HTMLElement;
  // The cells the menu edits: just the clicked one, or a Ctrl+click
  // selection of several.
  cells: CellRef[];
}

// The value every item shares, or undefined when they differ.
function common<T>(values: T[]): T | undefined {
  return values.every((v) => v === values[0]) ? values[0] : undefined;
}

interface MenuItem {
  label?: string;
  onClick?: () => void;
  danger?: boolean;
  disabled?: boolean;
  divider?: boolean;
  colorPicker?: {
    // undefined: several cells with different colors, so none is shown
    // as picked.
    active: string | null | undefined;
    onSelect: (color: string | null) => void;
  };
  emojiPicker?: {
    active: string[];
    onToggle: (emoji: string) => void;
    // The emojis in this cell marked as their column's top pick. Left out
    // when editing several cells at once.
    topPicks?: string[];
    onToggleTopPick?: (emoji: string) => void;
  };
  handicapPicker?: {
    active: Handicap | null;
    onSet: (meters: number, position: HandicapPosition) => void;
    onClear: () => void;
  };
  trendPicker?: {
    active: Trend | null;
    onSelect: (trend: Trend | null) => void;
  };
  // Driver and trainer level, one row each, one choice per row.
  // undefined: several cells that differ, so nothing is shown as picked.
  staffPicker?: {
    driver: Level | null | undefined;
    onDriver: (level: Level | null) => void;
    trainer: Level | null | undefined;
    onTrainer: (level: Level | null) => void;
  };
  // A labeled on/off switch row, styled like the picker sections above it.
  toggle?: {
    label: string;
    checked: boolean;
    onToggle: () => void;
    // While checked, every other item in the menu is disabled.
    locksMenu?: boolean;
  };
}

const HANDICAP_PRESETS = [20, 40, 60, 80];
// The color picker's "no color" option, as a ToggleGroup value.
const NO_COLOR = "none";
// The "Kusk & tränare" picker's rows and their buttons, in order.
const STAFF_ROWS: {
  key: "driver" | "trainer";
  label: string;
  options: { value: Level; label: string; points: number; stars: number }[];
}[] = [
  {
    key: "driver",
    label: "Kusk",
    options: [
      { value: "elite", label: "Stjärnkusk", points: POINTS.elite, stars: 2 },
      { value: "good", label: "Bra kusk", points: POINTS.goodDriver, stars: 1 },
    ],
  },
  {
    key: "trainer",
    label: "Tränare",
    options: [
      { value: "elite", label: "Stjärntränare", points: POINTS.eliteTrainer, stars: 2 },
      { value: "good", label: "Bra tränare", points: POINTS.goodTrainer, stars: 1 },
    ],
  },
];
const TRENDS: { value: Trend; label: string }[] = [
  { value: "up", label: "Uppåt" },
  { value: "down", label: "Nedåt" },
];

// ── Helpers ────────────────────────────────────────────────────────────────

function uid() {
  return crypto.randomUUID();
}

function colLabel(index: number): string {
  if (index < 26) return String.fromCharCode(65 + index);
  return (
    String.fromCharCode(65 + Math.floor(index / 26) - 1) +
    String.fromCharCode(65 + (index % 26))
  );
}


function makeRow(height = 36): Row {
  return { id: uid(), height };
}

function cellKey(rowId: string, colId: string) {
  return `${rowId}:${colId}`;
}

// A floating popup anchored to a specific cell doesn't translate well to
// touch — the cell context menu instead becomes a bottom sheet below this
// breakpoint. Mirrors the dark-mode media-query pattern in App.tsx.
function useIsMobile() {
  const query = "(max-width: 639px)";
  const [isMobile, setIsMobile] = useState(
    () => window.matchMedia(query).matches,
  );
  useEffect(() => {
    const mq = window.matchMedia(query);
    const handler = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);
  return isMobile;
}

// Shared reference for "no emojis" so cells without any keep a referentially
// stable prop across renders — letting TableCell's memo actually skip them.
const EMPTY_EMOJIS: string[] = [];

// Emojis always display in the order CELL_EMOJIS declares them, regardless of
// the order they were added. Unknown emojis (e.g. removed from the config)
// keep their relative order at the end.
const EMOJI_ORDER = new Map(CELL_EMOJIS.map((e, i) => [e.value, i]));
function sortEmojis(emojis: string[]): string[] {
  const rank = (e: string) => EMOJI_ORDER.get(e) ?? Infinity;
  return [...emojis].sort((a, b) => rank(a) - rank(b));
}

const ROW_NUM_W = 44;
// Tall enough for a race header's two lines: name, then conditions.
const HEADER_H = 46;
const MAX_ROWS = 15;
const PERSIST_DEBOUNCE_MS = 400;

// ── TableEditor ────────────────────────────────────────────────────────────

function loadSaved(key: string) {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as Record<
      string,
      unknown
    > | null;
  } catch {
    return null;
  }
}

export function TableEditor({
  template,
  storageKey,
  initialSnapshot,
  snapshotRef,
  accentColor = "var(--gray-9)",
  accentSoft = "var(--gray-3)",
  accentBorder = "var(--gray-7)",
  accentInk = "var(--gray-12)",
  importOpen = false,
  onImportOpenChange = () => {},
}: {
  template: TableTemplate;
  storageKey: string;
  // Starting state that takes precedence over localStorage — used to open a
  // shared link, which must work even where storage is unavailable.
  initialSnapshot?: Record<string, unknown> | null;
  // Mirrors the live snapshot out to the parent (e.g. for building a share
  // link) without waiting on the debounced localStorage write.
  snapshotRef?: React.RefObject<Record<string, unknown> | null>;
  accentColor?: string;
  accentSoft?: string;
  accentBorder?: string;
  // High-contrast text on the soft header fill (a step-12 Radix color), so
  // race names and row numbers read in both light and dark mode.
  accentInk?: string;
  // The rank import dialog — opened from the app toolbar, but rendered here
  // since it writes into this table's state.
  importOpen?: boolean;
  onImportOpenChange?: (open: boolean) => void;
}) {
  // Parsed once per mount and reused by every initializer below, instead of
  // re-parsing the same localStorage string once per field.
  const [saved] = useState(() => initialSnapshot ?? loadSaved(storageKey));

  const [columns, setColumns] = useState<Column[]>(() => {
    if (
      Array.isArray(saved?.columns) &&
      (saved!.columns as Column[]).length > 0
    ) {
      // Older saves may predate the distance/startMethod fields — default them.
      return (saved!.columns as Column[]).map((c) => ({
        ...c,
        distance: c.distance ?? "M",
        startMethod: c.startMethod ?? "A",
      }));
    }
    return Array.from({ length: template.columns }, (_, i) => ({
      id: uid(),
      name: `${template.columnPrefix}:${i + 1}`,
      width: 140,
      distance: "M" as Distance,
      startMethod: "A" as StartMethod,
    }));
  });
  const [rows, setRows] = useState<Row[]>(() => {
    if (Array.isArray(saved?.rows) && (saved!.rows as Row[]).length > 0)
      return saved!.rows as Row[];
    return Array.from({ length: template.rows }, () => makeRow());
  });
  const [cellColors, setCellColors] = useState<Record<string, string>>(() =>
    migrateCellColors((saved?.cellColors as Record<string, string>) ?? {}),
  );
  const [cellEmojis, setCellEmojis] = useState<Record<string, string[]>>(
    () =>
      Object.fromEntries(
        Object.entries(
          (saved?.cellEmojis as Record<string, string[]>) ?? {},
        ).map(([k, v]) => [k, sortEmojis(v)]),
      ),
  );
  const [cellDisabled, setCellDisabled] = useState<Record<string, boolean>>(
    () => (saved?.cellDisabled as Record<string, boolean>) ?? {},
  );
  const [cellHandicaps, setCellHandicaps] = useState<Record<string, Handicap>>(
    () => (saved?.cellHandicaps as Record<string, Handicap>) ?? {},
  );
  const [columnTopPicks, setColumnTopPicks] = useState<ColumnTopPicks>(() =>
    loadTopPicks(saved?.columnTopPicks),
  );
  const [cellTrends, setCellTrends] = useState<Record<string, Trend>>(
    () => (saved?.cellTrends as Record<string, Trend>) ?? {},
  );
  // Cells whose start has an elite (star) driver.
  const [cellElite, setCellElite] = useState<Record<string, boolean>>(
    () => (saved?.cellElite as Record<string, boolean>) ?? {},
  );
  // Cells whose start has a good driver — a notch below a star driver, and
  // never set on the same cell as one.
  const [cellGoodDriver, setCellGoodDriver] = useState<
    Record<string, boolean>
  >(() => (saved?.cellGoodDriver as Record<string, boolean>) ?? {});
  // Cells whose start has an elite (star) trainer.
  const [cellEliteTrainer, setCellEliteTrainer] = useState<
    Record<string, boolean>
  >(() => (saved?.cellEliteTrainer as Record<string, boolean>) ?? {});
  // Cells whose start has a good trainer; never together with an elite one.
  const [cellGoodTrainer, setCellGoodTrainer] = useState<
    Record<string, boolean>
  >(() => (saved?.cellGoodTrainer as Record<string, boolean>) ?? {});

  // ── Persist to localStorage ────────────────────────────────────────────────
  // Debounced: typing fires many state updates in
  // quick succession, and writing the whole table to localStorage on every one
  // of them (synchronously) is what actually causes visible jank. Only the
  // settled value after a short quiet period gets written, and any pending
  // write is flushed immediately on unmount so switching templates/saves
  // never drops the last edit.
  const latestSnapshotRef = useRef<Record<string, unknown>>({});
  latestSnapshotRef.current = {
    columns,
    rows,
    cellColors,
    cellEmojis,
    cellDisabled,
    cellHandicaps,
    columnTopPicks,
    cellTrends,
    cellElite,
    cellGoodDriver,
    cellEliteTrainer,
    cellGoodTrainer,
  };
  if (snapshotRef) snapshotRef.current = latestSnapshotRef.current;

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

  useEffect(() => {
    const timeout = window.setTimeout(persist, PERSIST_DEBOUNCE_MS);
    return () => window.clearTimeout(timeout);
  }, [
    persist,
    columns,
    rows,
    cellColors,
    cellEmojis,
    cellDisabled,
    cellHandicaps,
    columnTopPicks,
    cellTrends,
    cellElite,
    cellGoodDriver,
    cellEliteTrainer,
    cellGoodTrainer,
  ]);

  useEffect(() => () => persist(), [persist]);

  const [ctxMenu, setCtxMenu] = useState<ContextMenuState | null>(null);
  const [hoveredRowId, setHoveredRowId] = useState<string | null>(null);
  // Cells picked with Ctrl/Cmd+click, keyed by cellKey.
  const [selection, setSelection] = useState<Record<string, CellRef>>({});
  const selectionCount = Object.keys(selection).length;

  // Escape, or a click anywhere but a cell, the cell menu or the selection
  // hint, drops the selection.
  useEffect(() => {
    if (selectionCount === 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelection({});
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (
        target?.closest("[data-cell], [data-ctx-menu], [data-selection-hint]")
      )
        return;
      setSelection({});
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [selectionCount]);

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
  const toggleCellDisabled = (rId: string, cId: string) =>
    setCellDisabled((prev) => {
      const k = cellKey(rId, cId);
      if (prev[k]) {
        const { [k]: _, ...rest } = prev;
        return rest;
      }
      return { ...prev, [k]: true };
    });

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

  // Star driver and good driver are two levels of the same thing, stored
  // as separate flags; setting one clears the other.
  const isCellElite = (rId: string, cId: string) =>
    cellElite[cellKey(rId, cId)] ?? false;
  const isCellGoodDriver = (rId: string, cId: string) =>
    cellGoodDriver[cellKey(rId, cId)] ?? false;
  const getCellDriver = (rId: string, cId: string): Level | null =>
    isCellElite(rId, cId) ? "elite" : isCellGoodDriver(rId, cId) ? "good" : null;
  const setCellsDriver = (keys: string[], level: Level | null) => {
    setCellsFlag(setCellElite, keys, level === "elite");
    setCellsFlag(setCellGoodDriver, keys, level === "good");
  };

  // The trainer works the same way.
  const isCellEliteTrainer = (rId: string, cId: string) =>
    cellEliteTrainer[cellKey(rId, cId)] ?? false;
  const isCellGoodTrainer = (rId: string, cId: string) =>
    cellGoodTrainer[cellKey(rId, cId)] ?? false;
  const getCellTrainer = (rId: string, cId: string): Level | null =>
    isCellEliteTrainer(rId, cId)
      ? "elite"
      : isCellGoodTrainer(rId, cId)
        ? "good"
        : null;
  const setCellsTrainer = (keys: string[], level: Level | null) => {
    setCellsFlag(setCellEliteTrainer, keys, level === "elite");
    setCellsFlag(setCellGoodTrainer, keys, level === "good");
  };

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

  // ── Row operations ────────────────────────────────────────────────────────
  // Rows cap at MAX_ROWS (the largest a template ever starts with) — adding
  // is only ever "restoring" capacity freed up by a previous delete.

  const addRow = () =>
    setRows((prev) => (prev.length >= MAX_ROWS ? prev : [...prev, makeRow()]));

  // A deleted row's cell data stays keyed by its id, so undo only has to put
  // the row itself back where it was.
  const deleteRow = (rowId: string) => {
    if (rows.length <= 1) return;
    const index = rows.findIndex((r) => r.id === rowId);
    if (index === -1) return;
    const row = rows[index];
    setRows((prev) => prev.filter((r) => r.id !== rowId));
    if (ctxMenu?.cells.some((c) => c.rowId === rowId)) setCtxMenu(null);
    toast(`Rad ${index + 1} raderad`, {
      // Longer than the default, so there's time to reach for Undo.
      duration: 8000,
      action: {
        label: "Ångra",
        onClick: () =>
          setRows((prev) =>
            prev.some((r) => r.id === row.id) || prev.length >= MAX_ROWS
              ? prev
              : [...prev.slice(0, index), row, ...prev.slice(index)],
          ),
      },
    });
  };

  // ── Context menu ──────────────────────────────────────────────────────────

  // Read through refs so openCtxMenu stays stable for the memoized cells.
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const ctxMenuRef = useRef(ctxMenu);
  ctxMenuRef.current = ctxMenu;
  // The single cell whose menu was open when the pointer went down. The
  // menu closes itself on that pointerdown, before the click arrives, so
  // ctxMenu alone can't tell a Ctrl+click which cell was open.
  const openAtPointerDown = useRef<CellRef | null>(null);
  const onGridPointerDown = () => {
    const open = ctxMenuRef.current;
    openAtPointerDown.current =
      open && open.cells.length === 1 ? open.cells[0] : null;
  };

  // Ctrl/Cmd+click toggles a cell in the selection. A selection stays
  // within one column: any click on a cell in another column drops it and
  // opens that cell's menu. A plain click on a selected cell opens one menu
  // for the whole selection; on any other cell it drops the selection and
  // opens that cell's menu.
  const openCtxMenu = useCallback(
    (e: React.SyntheticEvent<HTMLElement>, rowId: string, colId: string) => {
      e.preventDefault();
      const key = cellKey(rowId, colId);
      const sel = selectionRef.current;
      const { ctrlKey, metaKey } = e as unknown as React.MouseEvent;
      // Click a cell, then Ctrl+click more: the first one joins too.
      const seed =
        ctxMenuRef.current?.cells.length === 1
          ? ctxMenuRef.current.cells[0]
          : openAtPointerDown.current;
      const selCol =
        Object.values(sel)[0]?.colId ??
        (ctrlKey || metaKey ? seed?.colId : undefined);
      const otherColumn = selCol !== undefined && selCol !== colId;
      if ((ctrlKey || metaKey) && !otherColumn) {
        const next = { ...sel };
        if (Object.keys(next).length === 0 && seed)
          next[cellKey(seed.rowId, seed.colId)] = seed;
        if (key in next) delete next[key];
        else next[key] = { rowId, colId };
        openAtPointerDown.current = null;
        setSelection(next);
        setCtxMenu(null);
        return;
      }
      openAtPointerDown.current = null;
      const anchor = e.currentTarget as HTMLElement;
      if (key in sel && Object.keys(sel).length > 1) {
        setCtxMenu({ anchor, cells: Object.values(sel) });
        return;
      }
      if (Object.keys(sel).length > 0) setSelection({});
      setCtxMenu({ anchor, cells: [{ rowId, colId }] });
    },
    [],
  );

  const menuCells = ctxMenu?.cells ?? [];
  const menuKeys = menuCells.map((c) => cellKey(c.rowId, c.colId));
  const single = menuCells.length === 1 ? menuCells[0] : null;

  // ── Render ────────────────────────────────────────────────────────────────

  // The game-color variables. The cell menu renders in a portal outside this
  // tree, so it gets them passed in too.
  const accentVars = {
    "--tf-accent": accentColor,
    "--tf-soft": accentSoft,
    "--tf-border": accentBorder,
    "--tf-ink": accentInk,
  } as React.CSSProperties;

  return (
    <div className="relative min-w-0 max-w-full" style={accentVars}>
      {/* The table scrolls horizontally on itself (rather than relying on
          the page-level scroll container) specifically so the sticky row-
          number column below has a well-defined scroll ancestor to stick
          against — an intervening `overflow-hidden` wrapper with no scroll
          of its own would otherwise block position:sticky from tracking the
          real scroll position. `max-w-full` is what lets `overflow-x-auto`
          ever actually kick in: without it this shrink-to-fit box would
          just keep growing to match its content instead of clipping/
          scrolling it. Each row below also needs `w-max`: as a column-flex
          child with no explicit width it would otherwise stretch to this
          container's post-clamp (scrollport) width rather than its own
          shrink-0 cells' full width, and a sticky child can only stay
          stuck up to (its row's width − its own width) — on a narrow
          screen that cap is reached a couple columns in, so the sticky
          column desyncs from scroll right around there. */}
      <div
        data-scroll-hide
        data-table-grid
        onPointerDownCapture={onGridPointerDown}
        className="animate-in fade-in zoom-in-[0.98] duration-300 inline-flex flex-col max-w-full overflow-x-auto rounded-xl border border-(--tf-border) border-t-[3px] border-t-(--tf-accent) shadow-lg bg-card print:overflow-visible"
      >
        {/* ── Header Row ── */}
        <div className="flex w-max border-b-2 border-(--tf-border) print:border-b-0">
          {/* Corner cell — sticky so it (and the row numbers below it) stay
              visible while horizontally scrolling a wide table on mobile. */}
          <div
            className="sticky left-0 z-20 shrink-0 bg-(--tf-soft) border-r border-(--tf-border) print:static print:border-r-0"
            style={{ width: ROW_NUM_W, height: HEADER_H }}
          />

          {/* Column headers — each one shows its race's distance and start
              method under the name, and opens a menu to change them. */}
          {columns.map((col, ci) => (
            <div
              key={col.id}
              className="relative shrink-0 bg-(--tf-soft) border-r border-(--tf-border) print:border-r-0"
              style={{ width: col.width, height: HEADER_H }}
            >
              <RaceHeader
                name={col.name || colLabel(ci)}
                distance={col.distance}
                startMethod={col.startMethod}
                // Auto start can't have handicaps — remove them first.
                autoLocked={columnHasHandicap(col.id)}
                accentVars={accentVars}
                onDistance={(d) => setColumnDistance(col.id, d)}
                onStartMethod={(m) => setColumnStartMethod(col.id, m)}
              />
            </div>
          ))}
        </div>

        {/* ── Data rows ── */}
        {rows.map((row, ri) => (
          <div
            key={row.id}
            className="flex w-max border-b border-border/60 print:border-b-0 group/row"
            style={{ height: row.height }}
            onMouseEnter={() => setHoveredRowId(row.id)}
            onMouseLeave={() => setHoveredRowId(null)}
          >
            {/* Row number — sticky so it stays visible while horizontally
                scrolling a wide table on mobile. */}
            <div
              // Sticky, so its fill must stay opaque — a translucent hover
              // tint would let cells scrolling underneath show through.
              className="sticky left-0 z-20 shrink-0 flex items-center justify-center border-r border-(--tf-border) print:static print:border-r-0 font-display text-xs font-bold tabular-nums text-(--tf-ink) bg-(--tf-soft) select-none cursor-default transition-colors"
              style={{
                width: ROW_NUM_W,
                backgroundColor:
                  hoveredRowId === row.id
                    ? "color-mix(in oklab, var(--tf-accent) 15%, var(--tf-soft))"
                    : undefined,
              }}
              onContextMenu={(e) =>
                openCtxMenu(e, row.id, columns[0]?.id ?? "")
              }
            >
              {ri + 1}
            </div>

            {/* Cells */}
            {columns.map((col, ci) => (
              <TableCell
                key={col.id}
                rowId={row.id}
                colId={col.id}
                label={`${col.name || colLabel(ci)}, nr ${ri + 1}`}
                rowIndex={ri}
                colIndex={ci}
                width={col.width}
                height={row.height}
                isActive={
                  single?.rowId === row.id && single?.colId === col.id
                }
                isSelected={cellKey(row.id, col.id) in selection}
                isDisabled={isCellDisabled(row.id, col.id)}
                isHovered={hoveredRowId === row.id}
                color={getCellColor(row.id, col.id)}
                emojis={getCellEmojis(row.id, col.id)}
                topPicks={getCellTopPicks(row.id, col.id)}
                handicap={getCellHandicap(row.id, col.id)}
                trend={getCellTrend(row.id, col.id)}
                isElite={isCellElite(row.id, col.id)}
                isGoodDriver={isCellGoodDriver(row.id, col.id)}
                isEliteTrainer={isCellEliteTrainer(row.id, col.id)}
                isGoodTrainer={isCellGoodTrainer(row.id, col.id)}
                onOpenMenu={openCtxMenu}
              />
            ))}
          </div>
        ))}

        {/* ── Add row ── */}
        {/* Only shown once a row has been deleted, to restore capacity back up to MAX_ROWS. */}
        {rows.length < MAX_ROWS && (
          <div className="flex w-max print:hidden">
            <div
              className="sticky left-0 z-20 shrink-0 bg-(--tf-soft) border-r border-(--tf-border)"
              style={{ width: ROW_NUM_W }}
            />
            <Button
              variant="ghost"
              className="flex-1 justify-start rounded-none text-xs text-muted-foreground hover:text-(--tf-accent)"
              onClick={() => addRow()}
            >
              <Plus className="size-2.5" />
              Lägg till rad
            </Button>
          </div>
        )}
      </div>

      {/* ── Rank import ── */}
      <RankImportDialog
        open={importOpen && columns.length > 0}
        onOpenChange={onImportOpenChange}
        races={columns.map((c, i) => ({ id: c.id, name: c.name || colLabel(i) }))}
        rowCount={rows.length}
        accentVars={accentVars}
        onImport={importRanks}
      />

      {/* ── Context Menu ── */}
      {ctxMenu && single && (
        <ContextMenu
          anchor={ctxMenu.anchor}
          accentVars={accentVars}
          onClose={() => setCtxMenu(null)}
          items={[
            {
              colorPicker: {
                active: getCellColor(single.rowId, single.colId),
                onSelect: (color) =>
                  setCellColor(single.rowId, single.colId, color),
              },
            },
            {
              emojiPicker: {
                active: getCellEmojis(single.rowId, single.colId),
                onToggle: (emoji) =>
                  toggleCellEmoji(single.rowId, single.colId, emoji),
                topPicks: getCellTopPicks(single.rowId, single.colId),
                onToggleTopPick: (emoji) =>
                  toggleCellTopPick(single.rowId, single.colId, emoji),
              },
            },
            { divider: true },
            {
              toggle: {
                label: "Struken",
                checked: isCellDisabled(single.rowId, single.colId),
                onToggle: () =>
                  toggleCellDisabled(single.rowId, single.colId),
                locksMenu: true,
              },
            },
            { divider: true },
            {
              staffPicker: {
                driver: getCellDriver(single.rowId, single.colId),
                onDriver: (d) =>
                  setCellsDriver([cellKey(single.rowId, single.colId)], d),
                trainer: getCellTrainer(single.rowId, single.colId),
                onTrainer: (t) =>
                  setCellsTrainer([cellKey(single.rowId, single.colId)], t),
              },
            },
            { divider: true },
            // The handicap badge sits below the cell, so the last row has
            // no room for one.
            ...(rows[rows.length - 1]?.id === single.rowId
              ? []
              : [
                  {
                    handicapPicker: {
                      active: getCellHandicap(single.rowId, single.colId),
                      onSet: (meters: number, position: HandicapPosition) =>
                        setCellHandicap(
                          single.rowId,
                          single.colId,
                          meters,
                          position,
                        ),
                      onClear: () =>
                        clearCellHandicap(single.rowId, single.colId),
                    },
                  },
                ]),
            {
              trendPicker: {
                active: getCellTrend(single.rowId, single.colId),
                onSelect: (trend) =>
                  setCellTrend(single.rowId, single.colId, trend),
              },
            },
            { divider: true },
            {
              label: "Radera rad",
              onClick: () => deleteRow(single.rowId),
              danger: true,
              disabled: rows.length <= 1,
            },
          ]}
        />
      )}

      {ctxMenu && menuCells.length > 1 && (
        <ContextMenu
          anchor={ctxMenu.anchor}
          accentVars={accentVars}
          onClose={() => setCtxMenu(null)}
          title={`${menuCells.length} celler`}
          items={[
            {
              colorPicker: {
                active: common(menuCells.map((c) => getCellColor(c.rowId, c.colId))),
                onSelect: (color) => setCellsColor(menuKeys, color),
              },
            },
            {
              emojiPicker: {
                // Only the emojis every selected cell has show as picked.
                active: CELL_EMOJIS.map((e) => e.value).filter((e) =>
                  menuCells.every((c) => getCellEmojis(c.rowId, c.colId).includes(e)),
                ),
                onToggle: (emoji) => toggleCellsEmoji(menuCells, emoji),
              },
            },
            { divider: true },
            (() => {
              const checked = menuCells.every((c) =>
                isCellDisabled(c.rowId, c.colId),
              );
              return {
                toggle: {
                  label: "Struken",
                  checked,
                  onToggle: () =>
                    setCellsFlag(setCellDisabled, menuKeys, !checked),
                  locksMenu: true,
                },
              };
            })(),
            { divider: true },
            {
              staffPicker: {
                driver: common(
                  menuCells.map((c) => getCellDriver(c.rowId, c.colId)),
                ),
                onDriver: (d) => setCellsDriver(menuKeys, d),
                trainer: common(
                  menuCells.map((c) => getCellTrainer(c.rowId, c.colId)),
                ),
                onTrainer: (t) => setCellsTrainer(menuKeys, t),
              },
            },
            { divider: true },
            {
              trendPicker: {
                active:
                  common(menuCells.map((c) => getCellTrend(c.rowId, c.colId))) ?? null,
                onSelect: (trend) => setCellsTrend(menuKeys, trend),
              },
            },
            { divider: true },
            {
              label: "Avmarkera",
              onClick: () => {
                setSelection({});
                setCtxMenu(null);
              },
            },
          ]}
        />
      )}

      {/* ── Selection hint ── */}
      {selectionCount > 0 && !ctxMenu && (
        <div
          data-selection-hint
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 rounded-full border border-(--tf-border) bg-card px-4 py-2 text-sm shadow-lg print:hidden animate-in fade-in slide-in-from-bottom-2"
        >
          <span className="font-display font-bold tabular-nums">
            {selectionCount} {selectionCount === 1 ? "cell" : "celler"}
          </span>
          <span className="text-muted-foreground">
            {selectionCount === 1
              ? "· Ctrl+klicka fler celler"
              : "· Klicka på en markerad cell för att redigera"}
          </span>
          <button
            type="button"
            aria-label="Avmarkera"
            title="Avmarkera (Esc)"
            className="-mr-1.5 rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            onClick={() => setSelection({})}
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

// ── Sub-components ─────────────────────────────────────────────────────────

interface TableCellProps {
  rowId: string;
  colId: string;
  width: number;
  height: number;
  isActive: boolean;
  /** Part of the Ctrl+click selection. */
  isSelected: boolean;
  isDisabled: boolean;
  isHovered: boolean;
  color: string | null;
  emojis: string[];
  topPicks: string[];
  handicap: Handicap | null;
  trend: Trend | null;
  isElite: boolean;
  isGoodDriver: boolean;
  isEliteTrainer: boolean;
  isGoodTrainer: boolean;
  /** "Race, start number" — the cell's name for screen readers. */
  label: string;
  /** Row and column index, for arrow-key moves between cells. */
  rowIndex: number;
  colIndex: number;
  onOpenMenu: (
    e: React.SyntheticEvent<HTMLElement>,
    rowId: string,
    colId: string,
  ) => void;
}

// Memoized so that a change unrelated to this specific cell doesn't force
// it to re-render — only cells whose
// own props actually changed do. Relies on all callback props and the
// `emojis` array staying referentially stable when this cell's own data
// hasn't changed (see EMPTY_EMOJIS and the functional setState updates
// above).
const TableCell = memo(function TableCell({
  rowId,
  colId,
  width,
  height,
  isActive,
  isSelected,
  isDisabled,
  isHovered,
  color,
  emojis,
  topPicks,
  handicap,
  trend,
  isElite,
  isGoodDriver,
  isEliteTrainer,
  isGoodTrainer,
  label,
  rowIndex,
  colIndex,
  onOpenMenu,
}: TableCellProps) {
  // Arrow keys move focus to the neighboring cell; Enter or Space opens
  // this cell's menu, just like a click.
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      onOpenMenu(e, rowId, colId);
      return;
    }
    const step: Record<string, [number, number]> = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
    };
    const move = step[e.key];
    if (!move) return;
    e.preventDefault();
    const table = e.currentTarget.closest("[data-table-grid]");
    table
      ?.querySelector<HTMLElement>(
        `[data-cell="${rowIndex + move[0]}:${colIndex + move[1]}"]`,
      )
      ?.focus();
  };

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={label}
      data-cell={`${rowIndex}:${colIndex}`}
      onKeyDown={onKeyDown}
      className={[
        "relative shrink-0 border-r border-border/60 print:border-r-0 transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-(--tf-accent) focus-visible:z-10",
        isSelected
          ? "ring-2 ring-inset ring-(--tf-accent) z-10 after:absolute after:inset-0 after:bg-(--tf-accent)/20 after:pointer-events-none"
          : "",
        isDisabled
          ? "bg-muted-foreground/40"
          : isActive
            ? "ring-2 ring-inset ring-(--tf-accent) z-10"
            : isHovered
              ? "bg-(--tf-accent)/10"
              : "",
      ].join(" ")}
      style={{
        width,
        height,
        backgroundColor: isDisabled ? undefined : (color ?? undefined),
      }}
      onContextMenu={(e) => onOpenMenu(e, rowId, colId)}
      onClick={(e) => onOpenMenu(e, rowId, colId)}
    >
      {/* Emoji overlay */}
      {!isDisabled && emojis.length > 0 && (
        <div
          className="absolute inset-0 flex items-center px-2 gap-1 pointer-events-none overflow-hidden"
          data-emoji-halo={color !== null || undefined}
        >
          {emojis.map((e) => (
            <span
              key={e}
              style={{ fontSize: 18 }}
              data-top-pick={topPicks.includes(e) || undefined}
            >
              <span data-emoji-glyph>{e}</span>
            </span>
          ))}
        </div>
      )}

      {/* Scratched marker */}
      {isDisabled && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none overflow-hidden">
          <span className="font-display text-xs font-bold tracking-widest text-foreground/80 whitespace-nowrap">
            STRUKEN
          </span>
        </div>
      )}

      {/* Driver/trainer and form trend — corner flags that take no space
          from the cell's contents. The driver flag folds into the top-left
          corner and the trainer flag into the bottom-left, each with two
          stars for a star and one for a good one; the trend flag sits top-right for up, bottom-right
          for down, so its position alone reads as the direction. */}
      {!isDisabled && isElite && (
        <span
          className="absolute top-0 left-0 size-5 bg-amber-400 pointer-events-none [clip-path:polygon(0_0,100%_0,0_100%)]"
          title="Stjärnkusk"
        >
          <Star
            className="absolute top-px left-px size-1.5 text-white fill-current"
            strokeWidth={0}
          />
          <Star
            className="absolute top-px left-[7px] size-1.5 text-white fill-current"
            strokeWidth={0}
          />
        </span>
      )}
      {!isDisabled && !isElite && isGoodDriver && (
        <span
          className="absolute top-0 left-0 size-4 bg-amber-400 pointer-events-none [clip-path:polygon(0_0,100%_0,0_100%)]"
          title="Bra kusk"
        >
          <Star
            className="absolute top-px left-px size-2 text-white fill-current"
            strokeWidth={0}
          />
        </span>
      )}
      {!isDisabled && isEliteTrainer && (
        <span
          className="absolute bottom-0 left-0 size-5 bg-sky-500 pointer-events-none [clip-path:polygon(0_0,100%_100%,0_100%)]"
          title="Stjärntränare"
        >
          <Star
            className="absolute bottom-px left-px size-1.5 text-white fill-current"
            strokeWidth={0}
          />
          <Star
            className="absolute bottom-px left-[7px] size-1.5 text-white fill-current"
            strokeWidth={0}
          />
        </span>
      )}
      {!isDisabled && !isEliteTrainer && isGoodTrainer && (
        <span
          className="absolute bottom-0 left-0 size-4 bg-sky-500 pointer-events-none [clip-path:polygon(0_0,100%_100%,0_100%)]"
          title="Bra tränare"
        >
          <Star
            className="absolute bottom-px left-px size-2 text-white fill-current"
            strokeWidth={0}
          />
        </span>
      )}
      {!isDisabled && trend && (
        <span
          className={[
            "absolute right-0 size-3 pointer-events-none",
            trend === "up"
              ? "top-0 bg-emerald-600 [clip-path:polygon(0_0,100%_0,100%_100%)]"
              : "bottom-0 bg-red-600 [clip-path:polygon(100%_0,100%_100%,0_100%)]",
          ].join(" ")}
          title={trend === "up" ? "Trend uppåt" : "Trend nedåt"}
        />
      )}

      {/* Handicap badge — straddles the cell's top or bottom edge */}
      {handicap && (
        <div
          className={[
            "absolute inset-x-0 flex justify-center pointer-events-none z-20",
            handicap.position === "above"
              ? "top-0 -translate-y-1/2"
              : "bottom-0 translate-y-1/2",
          ].join(" ")}
        >
          <span className="w-full text-center bg-(--tf-accent) text-white font-display text-[9px] font-bold tabular-nums leading-none px-1.5 py-0.5 shadow-sm whitespace-nowrap">
            +{handicap.meters}m
          </span>
        </div>
      )}
    </div>
  );
});

// The start methods in menu order, with their icons (start car / volte).
const START_OPTIONS: { value: StartMethod; Icon: typeof CarFront }[] = [
  { value: "A", Icon: CarFront },
  { value: "V", Icon: RotateCcw },
];

// A race's column header. It names the race and, on a second line, its
// conditions ("▂▄▆█ Medel · Auto"), so they're readable at a glance. The
// whole header is a button that opens one menu with both settings; it stays
// open after a pick, so distance and start method can be set in one go.
// When the race has handicaps, Auto is disabled with a note saying why.
function RaceHeader({
  name,
  distance,
  startMethod,
  autoLocked,
  accentVars,
  onDistance,
  onStartMethod,
}: {
  name: string;
  distance: Distance;
  startMethod: StartMethod;
  autoLocked: boolean;
  accentVars: React.CSSProperties;
  onDistance: (d: Distance) => void;
  onStartMethod: (m: StartMethod) => void;
}) {
  const StartIcon = startMethod === "A" ? CarFront : RotateCcw;
  const distanceName = DISTANCE_INFO[distance].name;
  const startName = START_METHOD_INFO[startMethod].full;
  const autoDisabled = autoLocked && startMethod !== "A";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`${name}: ${distanceName}, ${startName.toLowerCase()}. Ändra distans och startmetod`}
        title={`${distanceName} · ${startName} — klicka för att ändra`}
        className="group/race flex size-full flex-col justify-center gap-1.5 px-2 text-left cursor-pointer select-none outline-none transition-colors hover:bg-[color-mix(in_oklab,var(--tf-accent)_12%,var(--tf-soft))] data-popup-open:bg-[color-mix(in_oklab,var(--tf-accent)_12%,var(--tf-soft))] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-(--tf-accent)"
      >
        <span className="flex w-full items-center gap-1">
          <span className="min-w-0 truncate font-display text-sm font-bold leading-none tracking-tight text-(--tf-ink)">
            {name}
          </span>
          <ChevronDown className="ml-auto size-3.5 shrink-0 text-(--tf-ink) opacity-50 transition-opacity group-hover/race:opacity-100 group-data-popup-open/race:opacity-100 print:hidden" />
        </span>
        <span className="flex w-full min-w-0 items-center gap-1.5 text-[11px] font-medium leading-none text-(--tf-ink)/75">
          <DistanceMeter
            distance={distance}
            className="h-2.5 shrink-0 text-(--tf-accent)"
          />
          <span className="truncate">{distanceName}</span>
          <span aria-hidden className="opacity-50">
            ·
          </span>
          <StartIcon className="size-3 shrink-0" strokeWidth={2.5} />
          <span className="truncate">{START_METHOD_INFO[startMethod].name}</span>
        </span>
      </DropdownMenuTrigger>
      {/* The popup renders in a portal, outside the table's color scope,
          so it gets the game-color variables passed in. */}
      <DropdownMenuContent
        align="start"
        className="w-auto min-w-48"
        style={accentVars}
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel>Distans</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={distance}
            onValueChange={(v) => onDistance(v as Distance)}
          >
            {DISTANCES.map((d) => (
              <DropdownMenuRadioItem key={d} value={d}>
                <span className="flex w-full items-center gap-2.5">
                  <DistanceMeter
                    distance={d}
                    className="h-3 text-(--tf-accent)"
                  />
                  <span className="w-5 font-display font-bold">{d}</span>
                  <span className="font-medium">{DISTANCE_INFO[d].name}</span>
                </span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Startmetod</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={startMethod}
            onValueChange={(v) => onStartMethod(v as StartMethod)}
          >
            {START_OPTIONS.map(({ value, Icon }) => (
              <DropdownMenuRadioItem
                key={value}
                value={value}
                disabled={value === "A" && autoDisabled}
              >
                <span className="flex w-full items-center gap-2.5">
                  <Icon
                    className="size-3.5 text-(--tf-accent)"
                    strokeWidth={2.5}
                  />
                  <span className="font-medium">
                    {START_METHOD_INFO[value].full}
                  </span>
                </span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          {autoDisabled && (
            <p className="max-w-48 px-1.5 py-1 text-xs text-muted-foreground">
              Ta bort tilläggen för att välja autostart.
            </p>
          )}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ContextMenu({
  anchor,
  accentVars,
  onClose,
  items,
  title = "Cellalternativ",
}: {
  anchor: HTMLElement;
  accentVars: React.CSSProperties;
  onClose: () => void;
  items: MenuItem[];
  /** Heading of the mobile sheet (and of the desktop menu, when not the default). */
  title?: string;
}) {
  const isMobile = useIsMobile();

  // On desktop this is a DropdownMenu anchored beside the cell, which flips
  // and shifts itself to stay inside the viewport. On a narrow phone
  // viewport a small popup tacked onto the edge of a cell is awkward to hit
  // with a thumb, so below the `sm` breakpoint it renders as a full-width
  // bottom sheet instead (see the `isMobile` branch below). The sheet isn't
  // a menu, so toggles, actions and dividers render as plain controls there
  // and as DropdownMenu items on desktop; the picker sections are the same
  // in both.

  const locked = items.some(
    (item) => item.toggle?.locksMenu && item.toggle.checked,
  );

  const renderItem = (item: MenuItem, i: number, isLocked: boolean) => {
    // The pickers are ToggleGroups: arrow keys move between options, and each
    // option reports its pressed state. The single-choice ones clear when the
    // selected option is clicked again (the group's value becomes empty).
    if (item.colorPicker) {
      const { active, onSelect } = item.colorPicker;
      return (
        <div key={i} className="px-3 pt-2.5 pb-1.5">
          <p className="font-display text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
            Cellfärg
          </p>
          <ToggleGroup
            aria-label="Cellfärg"
            spacing={1.5}
            className="flex-wrap"
            value={active === undefined ? [] : [active ?? NO_COLOR]}
            onValueChange={([next]) =>
              onSelect(next === undefined || next === NO_COLOR ? null : next)
            }
          >
            <ToggleGroupItem
              value={NO_COLOR}
              title="Ingen färg"
              aria-label="Ingen färg"
              className="size-8 min-w-0 p-0 rounded-full border-2 border-border bg-background hover:bg-background hover:scale-110 transition-transform aria-pressed:bg-background aria-pressed:border-primary aria-pressed:scale-110"
            >
              <X className="size-2.5 text-muted-foreground" />
            </ToggleGroupItem>
            {CELL_COLORS.map((c) => (
              <ToggleGroupItem
                key={c.value}
                value={c.value}
                title={c.label}
                aria-label={c.label}
                className="size-8 min-w-0 p-0 rounded-full border-2 border-transparent hover:border-muted-foreground hover:scale-110 transition-transform aria-pressed:border-primary aria-pressed:scale-110"
                style={{ backgroundColor: c.value }}
              />
            ))}
          </ToggleGroup>
        </div>
      );
    }

    if (item.emojiPicker) {
      // Each button's ::before pads its hit area by 5px, so the whole row
      // (and a margin around it) is tappable without enlarging the visible
      // buttons. Neighbors' pads overlap in the 6px gap; the later one wins.
      const { active, onToggle, topPicks, onToggleTopPick } = item.emojiPicker;
      const emojiClass =
        "relative p-4 w-6 h-6 min-w-0 rounded-lg text-[24px] leading-none transition-colors before:absolute before:-inset-[5px] before:content-[''] hover:bg-accent aria-pressed:bg-accent aria-pressed:ring-1";
      return (
        <div key={i} className="px-3 pt-2 pb-2.5">
          <p className="font-display text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
            Emojis
          </p>
          <ToggleGroup
            aria-label="Emojis"
            multiple
            spacing={1.5}
            className="flex-wrap"
            value={active}
          >
            {CELL_EMOJIS.map((e) => (
              <ToggleGroupItem
                key={e.value}
                value={e.value}
                title={e.label}
                aria-label={e.label}
                className={`${emojiClass} aria-pressed:ring-primary`}
                onPressedChange={() => onToggle(e.value)}
              >
                {e.value}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          {topPicks && onToggleTopPick && active.length > 0 && (
            <>
              <p className="font-display text-xs font-semibold text-muted-foreground uppercase tracking-wider mt-2.5 mb-2">
                Kolumnens toppval
              </p>
              <ToggleGroup
                aria-label="Kolumnens toppval"
                multiple
                spacing={1.5}
                className="flex-wrap"
                value={topPicks}
              >
                {active.map((emoji) => (
                  <ToggleGroupItem
                    key={emoji}
                    value={emoji}
                    className={`${emojiClass} aria-pressed:ring-amber-400`}
                    onPressedChange={() => onToggleTopPick(emoji)}
                    title={
                      topPicks.includes(emoji)
                        ? "Ta bort toppval"
                        : "Markera som kolumnens toppval"
                    }
                  >
                    <span data-top-pick={topPicks.includes(emoji) || undefined}>
                      {emoji}
                    </span>
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </>
          )}
        </div>
      );
    }

    if (item.handicapPicker) {
      const { active, onSet, onClear } = item.handicapPicker;
      return (
        <div key={i} className="px-3 pt-2.5 pb-1.5">
          <p className="font-display text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
            Handicap
          </p>
          {/* New handicaps always go below the cell; older saves may still
              hold "above" ones, which keep rendering where they were. */}
          <ToggleGroup
            aria-label="Handicap"
            spacing={1.5}
            value={active ? [String(active.meters)] : []}
            onValueChange={([next]) =>
              next === undefined ? onClear() : onSet(Number(next), "below")
            }
          >
            {HANDICAP_PRESETS.map((meters) => (
              <ToggleGroupItem
                key={meters}
                value={String(meters)}
                className="h-8 min-w-0 px-1.5 rounded-md font-display text-sm font-bold tabular-nums bg-muted text-muted-foreground hover:bg-accent hover:text-accent-foreground aria-pressed:bg-(--tf-accent) aria-pressed:text-white aria-pressed:hover:bg-(--tf-accent) aria-pressed:hover:text-white"
              >
                {meters}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      );
    }

    if (item.trendPicker) {
      const { active, onSelect } = item.trendPicker;
      return (
        <div key={i} className="px-3 pt-2.5 pb-1.5">
          <p className="font-display text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
            Trend
          </p>
          <ToggleGroup
            aria-label="Trend"
            spacing={1.5}
            value={active ? [active] : []}
            onValueChange={([next]) => onSelect((next as Trend) ?? null)}
          >
            {TRENDS.map(({ value, label }) => {
              const Icon = value === "up" ? TrendingUp : TrendingDown;
              return (
                <ToggleGroupItem
                  key={value}
                  value={value}
                  className={[
                    "h-8 px-2 gap-1.5 rounded-md font-display text-sm font-bold bg-muted text-muted-foreground hover:bg-accent hover:text-accent-foreground aria-pressed:text-white aria-pressed:hover:text-white",
                    value === "up"
                      ? "aria-pressed:bg-emerald-600 aria-pressed:hover:bg-emerald-600"
                      : "aria-pressed:bg-red-600 aria-pressed:hover:bg-red-600",
                  ].join(" ")}
                >
                  <Icon className="size-4" strokeWidth={2.5} />
                  {label}
                </ToggleGroupItem>
              );
            })}
          </ToggleGroup>
        </div>
      );
    }

    if (item.staffPicker) {
      const picker = item.staffPicker;
      const handlers = {
        driver: [picker.driver, picker.onDriver],
        trainer: [picker.trainer, picker.onTrainer],
      } as const;
      const stars = (n: number) => (
        <span data-stars className="flex shrink-0 items-center">
          {Array.from({ length: n }, (_, s) => (
            <Star
              key={s}
              className={["size-3.5 fill-current", s > 0 ? "-ml-1" : ""].join(" ")}
              strokeWidth={0}
            />
          ))}
        </span>
      );
      return (
        <div key={i} className="px-3 pt-2.5 pb-1.5">
          <p className="font-display text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
            Kusk & tränare
          </p>
          <div className="flex flex-col gap-1.5">
            {STAFF_ROWS.map((row) => {
              const [active, onSelect] = handlers[row.key];
              // One choice per row: picking the other level switches to
              // it, picking the active one clears it.
              return (
                <ToggleGroup
                  key={row.key}
                  aria-label={row.label}
                  spacing={1.5}
                  className="grid w-full grid-cols-2"
                  value={active ? [active] : []}
                  onValueChange={([next]) =>
                    onSelect((next as Level | undefined) ?? null)
                  }
                >
                  {row.options.map((o) => (
                    <ToggleGroupItem
                      key={o.value}
                      value={o.value}
                      title={`${o.label} (${o.points} p)`}
                      className={[
                        "h-8 min-w-0 justify-start gap-1.5 rounded-md px-2 font-display text-xs font-bold whitespace-nowrap bg-muted text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                        row.key === "trainer"
                          ? "[&>[data-stars]]:text-sky-500 aria-pressed:bg-sky-600 aria-pressed:text-white aria-pressed:hover:bg-sky-600 aria-pressed:hover:text-white aria-pressed:[&>[data-stars]]:text-white"
                          : "[&>[data-stars]]:text-amber-400 aria-pressed:bg-amber-400 aria-pressed:text-amber-950 aria-pressed:hover:bg-amber-400 aria-pressed:hover:text-amber-950 aria-pressed:[&>[data-stars]]:text-amber-950",
                      ].join(" ")}
                    >
                      {stars(o.stars)}
                      {o.label}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              );
            })}
          </div>
        </div>
      );
    }

    if (item.toggle) {
      const { label, checked, onToggle } = item.toggle;
      if (!isMobile) {
        return (
          <DropdownMenuCheckboxItem
            key={i}
            checked={checked}
            onCheckedChange={onToggle}
            disabled={isLocked}
            className="mx-1 h-8 pl-2"
          >
            {label}
          </DropdownMenuCheckboxItem>
        );
      }
      return (
        <label
          key={i}
          className="w-full h-10 flex items-center justify-between gap-3 px-3 cursor-pointer hover:bg-accent"
        >
          <span>{label}</span>
          <Switch
            checked={checked}
            onCheckedChange={onToggle}
            className="data-checked:bg-(--tf-accent)"
          />
        </label>
      );
    }

    if (item.divider) {
      return isMobile ? (
        <Separator key={i} className="my-1.5 mx-2 data-horizontal:w-auto" />
      ) : (
        <DropdownMenuSeparator key={i} className="my-1.5 mx-2" />
      );
    }

    if (!isMobile) {
      return (
        <DropdownMenuItem
          key={i}
          variant={item.danger ? "destructive" : "default"}
          disabled={item.disabled || isLocked}
          // Deleting this cell's row closes the menu on its own (the parent
          // clears ctxMenu); everything else keeps it open.
          closeOnClick={false}
          className="mx-1 h-8 px-2"
          onClick={item.onClick}
        >
          {item.label}
        </DropdownMenuItem>
      );
    }

    return (
      <Button
        key={i}
        variant="ghost"
        disabled={item.disabled}
        className={[
          "w-full h-10 sm:h-8 justify-start rounded-none px-4 font-normal",
          item.danger
            ? "text-destructive hover:bg-destructive/10 hover:text-destructive"
            : "",
        ].join(" ")}
        onClick={() => {
          // Deleting this cell's row closes the menu on its own (the parent
          // clears ctxMenu); everything else keeps it open.
          if (!item.disabled) item.onClick?.();
        }}
      >
        {item.label}
      </Button>
    );
  };

  // Locked items are also wrapped in an inert, dimmed container so the
  // picker sections' plain buttons (and the mobile sheet's controls) can't
  // be clicked or focused either.
  const content = items.map((item, i) => {
    const isLocked = locked && !item.toggle?.locksMenu && !item.divider;
    const el = renderItem(item, i, isLocked);
    return isLocked ? (
      <div key={i} inert className="opacity-50">
        {el}
      </div>
    ) : (
      el
    );
  });

  if (isMobile) {
    // The Drawer brings the backdrop, swipe-down and Escape to close, focus
    // handling and scroll locking. It's capped below the full viewport
    // height so the header (with its close button) and a strip of backdrop
    // always stay on screen; the options scroll inside it instead.
    return (
      <Drawer
        open
        showSwipeHandle
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
      >
        <DrawerContent
          data-ctx-menu
          className="rounded-t-2xl border-t-[3px] border-t-(--tf-accent) shadow-2xl"
          style={accentVars}
        >
          <DrawerHeader className="flex-row items-center justify-between border-b border-border px-4 py-2.5">
            <DrawerTitle className="font-display text-base font-bold tracking-tight">
              {title}
            </DrawerTitle>
            <DrawerClose
              className="-mr-1.5 rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              aria-label="Stäng"
            >
              <X className="size-4" />
            </DrawerClose>
          </DrawerHeader>
          <div className="min-h-0 overflow-y-auto overscroll-contain pb-[max(env(safe-area-inset-bottom),0.375rem)]">
            {content}
          </div>
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    // Non-modal so a click on another cell both closes this menu and opens
    // that cell's, instead of being swallowed by a modal backdrop.
    <DropdownMenu
      open
      modal={false}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DropdownMenuContent
        data-ctx-menu
        anchor={anchor}
        side="right"
        align="start"
        collisionPadding={8}
        className="w-auto min-w-50 overscroll-contain rounded-xl border border-border border-t-[3px] border-t-(--tf-accent) px-0 py-1.5 shadow-2xl"
        style={accentVars}
      >
        {title !== "Cellalternativ" && (
          <p className="px-3 pt-1 pb-1 font-display text-sm font-bold tracking-tight">
            {title}
          </p>
        )}
        {content}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
