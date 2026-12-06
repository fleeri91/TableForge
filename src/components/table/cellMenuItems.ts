import { CELL_EMOJIS } from "../../config/cellEmojis";
import type { MenuItem } from "./ContextMenu";
import { cellKey, common, type CellRef, type HandicapPosition } from "./model";
import type { TableData } from "./useTableData";

// ── Cell menu items ─────────────────────────────────────────────────────────
// What the cell menu offers: everything for one cell, or the edits that
// make sense across a Ctrl+click selection of several.

export function singleCellMenuItems(
  data: TableData,
  single: CellRef,
  onDeleteRow: (rowId: string) => void,
): MenuItem[] {
  const key = cellKey(single.rowId, single.colId);
  const { rows } = data.state;
  const isLastRow = rows[rows.length - 1]?.id === single.rowId;
  return [
    {
      colorPicker: {
        active: data.getCellColor(single.rowId, single.colId),
        onSelect: (color) =>
          data.setCellColor(single.rowId, single.colId, color),
      },
    },
    {
      emojiPicker: {
        active: data.getCellEmojis(single.rowId, single.colId),
        onToggle: (emoji) =>
          data.toggleCellEmoji(single.rowId, single.colId, emoji),
        topPicks: data.getCellTopPicks(single.rowId, single.colId),
        onToggleTopPick: (emoji) =>
          data.toggleCellTopPick(single.rowId, single.colId, emoji),
      },
    },
    { divider: true },
    {
      toggle: {
        label: "Struken",
        checked: data.isCellDisabled(single.rowId, single.colId),
        onToggle: () =>
          data.toggleCellDisabled(single.rowId, single.colId),
        locksMenu: true,
      },
    },
    { divider: true },
    {
      staffPicker: {
        driver: data.isCellElite(single.rowId, single.colId),
        onDriver: (on) =>
data.setCellsElite([key], on),
        trainer: data.isCellEliteTrainer(single.rowId, single.colId),
        onTrainer: (on) =>
data.setCellsEliteTrainer([key], on),
      },
    },
    { divider: true },
    // The handicap badge sits below the cell, so the last row has
    // no room for one.
    ...(isLastRow
      ? []
      : [
          {
            handicapPicker: {
              active: data.getCellHandicap(single.rowId, single.colId),
              onSet: (meters: number, position: HandicapPosition) =>
                data.setCellHandicap(
                  single.rowId,
                  single.colId,
                  meters,
                  position,
                ),
              onClear: () =>
                data.clearCellHandicap(single.rowId, single.colId),
            },
          },
        ]),
    {
      trendPicker: {
        active: data.getCellTrend(single.rowId, single.colId),
        onSelect: (trend) =>
          data.setCellTrend(single.rowId, single.colId, trend),
      },
    },
    { divider: true },
    {
      label: "Radera rad",
      onClick: () => onDeleteRow(single.rowId),
      danger: true,
      disabled: !data.canDeleteRow(single.rowId),
    },
  ];
}

export function multiCellMenuItems(
  data: TableData,
  cells: CellRef[],
  onDeselect: () => void,
): MenuItem[] {
  const menuKeys = cells.map((c) => cellKey(c.rowId, c.colId));
  return [
    {
      colorPicker: {
        active: common(cells.map((c) => data.getCellColor(c.rowId, c.colId))),
        onSelect: (color) => data.setCellsColor(menuKeys, color),
      },
    },
    {
      emojiPicker: {
        // Only the emojis every selected cell has show as picked.
        active: CELL_EMOJIS.map((e) => e.value).filter((e) =>
          cells.every((c) => data.getCellEmojis(c.rowId, c.colId).includes(e)),
        ),
        onToggle: (emoji) => data.toggleCellsEmoji(cells, emoji),
      },
    },
    { divider: true },
    (() => {
      const checked = cells.every((c) =>
        data.isCellDisabled(c.rowId, c.colId),
      );
      return {
        toggle: {
          label: "Struken",
          checked,
          onToggle: () =>
            data.setCellsDisabled(menuKeys, !checked),
          locksMenu: true,
        },
      };
    })(),
    { divider: true },
    {
      staffPicker: {
        // Shown as on only when every selected cell has it.
        driver: cells.every((c) => data.isCellElite(c.rowId, c.colId)),
        onDriver: (on) => data.setCellsElite(menuKeys, on),
        trainer: cells.every((c) =>
          data.isCellEliteTrainer(c.rowId, c.colId),
        ),
        onTrainer: (on) => data.setCellsEliteTrainer(menuKeys, on),
      },
    },
    { divider: true },
    {
      trendPicker: {
        active:
          common(cells.map((c) => data.getCellTrend(c.rowId, c.colId))) ?? null,
        onSelect: (trend) => data.setCellsTrend(menuKeys, trend),
      },
    },
    { divider: true },
    {
      label: "Avmarkera",
      onClick: onDeselect,
    },
  ];
}
