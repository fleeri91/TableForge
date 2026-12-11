import { useState } from "react";
import { Plus } from "lucide-react";
import type { TableTemplate } from "../config/templates";
import { RankImportDialog } from "./RankImportDialog";
import { RankEmojiImportDialog } from "./RankEmojiImportDialog";
import { Button } from "@/components/ui/button";
import { TableCell } from "./table/TableCell";
import { RaceHeader } from "./table/RaceHeader";
import { ContextMenu } from "./table/ContextMenu";
import { SelectionHint } from "./table/SelectionHint";
import {
  multiCellMenuItems,
  singleCellMenuItems,
} from "./table/cellMenuItems";
import {
  cellKey,
  colLabel,
  hasNoHorse,
  type Column,
  type Row,
} from "./table/model";
import { loadSaved, loadTable } from "./table/tableState";
import { useTableData } from "./table/useTableData";
import { usePersist } from "./table/usePersist";
import { useCellSelection } from "./table/useCellSelection";

const ROW_NUM_W = 52;
// Tall enough for a race header's two lines: name, then conditions.
const HEADER_H = 54;

export function TableEditor({
  template,
  storageKey,
  initialSnapshot,
  snapshotRef,
  onSettle,
  accentColor = "var(--gray-9)",
  accentSoft = "var(--gray-3)",
  accentBorder = "var(--gray-7)",
  accentInk = "var(--gray-12)",
  importOpen = false,
  onImportOpenChange = () => {},
  rankImportOpen = false,
  onRankImportOpenChange = () => {},
}: {
  template: TableTemplate;
  storageKey: string;
  // Starting state that takes precedence over localStorage — used to open a
  // shared link, which must work even where storage is unavailable.
  initialSnapshot?: Record<string, unknown> | null;
  // Mirrors the live snapshot out to the parent (e.g. for building a share
  // link) without waiting on the debounced localStorage write.
  snapshotRef?: React.RefObject<Record<string, unknown> | null>;
  // Called with the snapshot once edits settle (alongside the debounced
  // localStorage write) — but not on unmount, when the table is being left.
  onSettle?: (snapshot: Record<string, unknown>) => void;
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
  // The rank emoji import dialog, opened the same way.
  rankImportOpen?: boolean;
  onRankImportOpenChange?: (open: boolean) => void;
}) {
  // Parsed once per mount: a shared link's snapshot, or the saved table.
  const [initial] = useState(() =>
    loadTable(initialSnapshot ?? loadSaved(storageKey), template),
  );
  const data = useTableData(initial);
  const { columns, rows } = data.state;
  usePersist(data.state, storageKey, snapshotRef, onSettle);

  const [hoveredRowId, setHoveredRowId] = useState<string | null>(null);
  const {
    ctxMenu,
    selection,
    selectionCount,
    onGridPointerDown,
    openCtxMenu,
    clearSelection,
    closeMenu,
  } = useCellSelection();

  // Closes the menu along with the row it was open on.
  const deleteRow = (rowId: string) => {
    if (data.deleteRow(rowId) && ctxMenu?.cells.some((c) => c.rowId === rowId))
      closeMenu();
  };

  // A cell with no horse (a start number missing from an ATG race) is drawn
  // as empty space — unless something has been put on it, which stays
  // visible so nothing the user entered is hidden.
  const isBlank = (row: Row, col: Column, ri: number) =>
    hasNoHorse(col, ri + 1) &&
    data.getCellColor(row.id, col.id) === null &&
    data.getCellEmojis(row.id, col.id).length === 0 &&
    data.getCellTopPicks(row.id, col.id).length === 0 &&
    data.getCellTrend(row.id, col.id) === null &&
    data.getCellHandicap(row.id, col.id) === null &&
    !data.isCellElite(row.id, col.id) &&
    !data.isCellEliteTrainer(row.id, col.id);

  const menuCells = ctxMenu?.cells ?? [];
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
                autoLocked={data.columnHasHandicap(col.id)}
                accentVars={accentVars}
                onDistance={(d) => data.setColumnDistance(col.id, d)}
                onStartMethod={(m) => data.setColumnStartMethod(col.id, m)}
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
              className="sticky left-0 z-20 shrink-0 flex items-center justify-center border-r border-(--tf-border) print:static print:border-r-0 font-display text-sm font-bold tabular-nums text-(--tf-ink) bg-(--tf-soft) select-none cursor-default transition-colors"
              style={{
                width: ROW_NUM_W,
                backgroundColor:
                  hoveredRowId === row.id
                    ? "color-mix(in oklab, var(--tf-accent) 15%, var(--tf-soft))"
                    : undefined,
              }}
              onContextMenu={(e) => {
                const col = columns.find((c) => !isBlank(row, c, ri));
                if (col) openCtxMenu(e, row.id, col.id);
                else e.preventDefault();
              }}
            >
              {ri + 1}
            </div>

            {/* Cells */}
            {columns.map((col, ci) =>
              isBlank(row, col, ri) ? (
                // Covers the row's divider too, so the race visibly ends.
                // Cells draw only their right border, so a blank one draws
                // it when the next race has a horse here — that race's left
                // edge would be missing otherwise.
                <div
                  key={col.id}
                  aria-hidden
                  data-blank={`${ri}:${ci}`}
                  className={[
                    "relative z-[1] shrink-0 bg-card",
                    ci + 1 < columns.length && !isBlank(row, columns[ci + 1], ri)
                      ? "border-r border-border/60 print:border-r-0"
                      : "",
                  ].join(" ")}
                  style={{ width: col.width, height: row.height }}
                />
              ) : (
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
                  isDisabled={data.isCellDisabled(row.id, col.id)}
                  isHovered={hoveredRowId === row.id}
                  color={data.getCellColor(row.id, col.id)}
                  emojis={data.getCellEmojis(row.id, col.id)}
                  topPicks={data.getCellTopPicks(row.id, col.id)}
                  handicap={data.getCellHandicap(row.id, col.id)}
                  trend={data.getCellTrend(row.id, col.id)}
                  isElite={data.isCellElite(row.id, col.id)}
                  isEliteTrainer={data.isCellEliteTrainer(row.id, col.id)}
                  onOpenMenu={openCtxMenu}
                />
              ),
            )}
          </div>
        ))}

        {/* ── Add row ── */}
        {/* Only shown once a row has been deleted, to restore capacity back
            up to MAX_ROWS — and never on a table from ATG. */}
        {data.canAddRow && (
          <div className="flex w-max print:hidden">
            <div
              className="sticky left-0 z-20 shrink-0 bg-(--tf-soft) border-r border-(--tf-border)"
              style={{ width: ROW_NUM_W }}
            />
            <Button
              variant="ghost"
              className="flex-1 justify-start rounded-none text-xs text-muted-foreground hover:text-(--tf-accent)"
              onClick={() => data.addRow()}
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
        onImport={data.importRanks}
      />

      {/* ── Rank emoji import ── */}
      {/* A number with no horse in an ATG race counts as scratched. */}
      <RankEmojiImportDialog
        open={rankImportOpen && columns.length > 0}
        onOpenChange={onRankImportOpenChange}
        races={columns.map((c, i) => ({
          id: c.id,
          name: c.name || colLabel(i),
          scratched: rows.flatMap((row, ri) =>
            hasNoHorse(c, ri + 1) || data.state.cellDisabled[cellKey(row.id, c.id)]
              ? [ri + 1]
              : [],
          ),
        }))}
        rowCount={rows.length}
        accentVars={accentVars}
        onImport={data.importRankEmojis}
      />

      {/* ── Context Menu ── */}
      {ctxMenu && single && (
        <ContextMenu
          anchor={ctxMenu.anchor}
          accentVars={accentVars}
          onClose={closeMenu}
          items={singleCellMenuItems(data, single, deleteRow)}
        />
      )}

      {ctxMenu && menuCells.length > 1 && (
        <ContextMenu
          anchor={ctxMenu.anchor}
          accentVars={accentVars}
          onClose={closeMenu}
          title={`${menuCells.length} celler`}
          items={multiCellMenuItems(data, menuCells, () => {
            clearSelection();
            closeMenu();
          })}
        />
      )}

      {/* ── Selection hint ── */}
      {selectionCount > 0 && !ctxMenu && (
        <SelectionHint count={selectionCount} onClear={clearSelection} />
      )}
    </div>
  );
}
