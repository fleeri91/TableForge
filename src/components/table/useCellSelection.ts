import { useCallback, useEffect, useRef, useState } from "react";
import { cellKey, type CellRef } from "./model";

// ── Cell menu and selection ─────────────────────────────────────────────────
// Which cell menu is open, and the Ctrl/Cmd+click multi-cell selection.

export interface ContextMenuState {
  // The triggering cell — the desktop menu opens beside it.
  anchor: HTMLElement;
  // The cells the menu edits: just the clicked one, or a Ctrl+click
  // selection of several.
  cells: CellRef[];
}

export function useCellSelection() {
  const [ctxMenu, setCtxMenu] = useState<ContextMenuState | null>(null);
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

  // Read through refs so openCtxMenu stays stable for the memoized cells.
  const selectionRef = useRef(selection);
  const ctxMenuRef = useRef(ctxMenu);
  useEffect(() => {
    selectionRef.current = selection;
    ctxMenuRef.current = ctxMenu;
  });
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

  const clearSelection = () => setSelection({});
  const closeMenu = () => setCtxMenu(null);

  return {
    ctxMenu,
    selection,
    selectionCount,
    onGridPointerDown,
    openCtxMenu,
    clearSelection,
    closeMenu,
  };
}
