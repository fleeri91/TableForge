// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import type { TableTemplate } from "../../config/templates";
import { loadTable, type TableState } from "./tableState";
import { useTableData, type TableData } from "./useTableData";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const V4: TableTemplate = { id: "v4", label: "V4", columns: 4, rows: 15, columnPrefix: "V4" };

// Renders the hook and hands back its latest result.
function renderData(initial: TableState) {
  let latest: TableData | null = null;
  function Probe({ onData }: { onData: (data: TableData) => void }) {
    onData(useTableData(initial));
    return null;
  }
  act(() =>
    createRoot(document.createElement("div")).render(
      <Probe onData={(d) => (latest = d)} />,
    ),
  );
  return () => latest!;
}

describe("useTableData row deletion", () => {
  it("lets the bottom row of a hand-made table be deleted", () => {
    const data = renderData(loadTable(null, V4));
    const last = data().state.rows.at(-1)!.id;
    expect(data().canDeleteRow(last)).toBe(true);
  });

  it("doesn't let rows of a table from ATG be deleted", () => {
    const data = renderData({ ...loadTable(null, V4), atgGameId: "V4_x" });
    const rows = data().state.rows;
    expect(data().canDeleteRow(rows.at(-1)!.id)).toBe(false);
    let deleted = true;
    act(() => {
      deleted = data().deleteRow(rows.at(-1)!.id);
    });
    expect(deleted).toBe(false);
    expect(data().state.rows).toHaveLength(rows.length);
  });
});

describe("useTableData row adding", () => {
  // A hand-made table one row short of the cap.
  const short = () => {
    const t = loadTable(null, V4);
    return { ...t, rows: t.rows.slice(0, -1) };
  };

  it("lets a hand-made table add a row back", () => {
    const data = renderData(short());
    expect(data().canAddRow).toBe(true);
    act(() => data().addRow());
    expect(data().state.rows).toHaveLength(15);
  });

  it("doesn't let a table from ATG add rows", () => {
    const data = renderData({ ...short(), atgGameId: "V4_x" });
    expect(data().canAddRow).toBe(false);
    act(() => data().addRow());
    expect(data().state.rows).toHaveLength(14);
  });
});
