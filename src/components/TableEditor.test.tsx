// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import type { TableTemplate } from "../config/templates";
import { loadTable } from "./table/tableState";
import { TableEditor } from "./TableEditor";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const V4: TableTemplate = { id: "v4", label: "V4", columns: 4, rows: 3, columnPrefix: "V4" };

// Renders a 3-row V4 table from ATG whose races have the given start
// numbers.
function render(starters: number[][]) {
  const base = loadTable(null, V4);
  const snapshot = {
    ...base,
    columns: base.columns.map((c, i) => ({ ...c, starters: starters[i] })),
    atgGameId: "V4_x",
  };
  const el = document.createElement("div");
  act(() =>
    createRoot(el).render(
      <TableEditor template={V4} storageKey="test" initialSnapshot={snapshot} />,
    ),
  );
  return el;
}

// The blank cells of a row (0-based), as "row:col" plus whether each draws
// a right border.
const blanks = (el: HTMLElement, row: number) =>
  [...el.querySelectorAll<HTMLElement>(`[data-blank^="${row}:"]`)].map(
    (b) => [b.dataset.blank, b.classList.contains("border-r")],
  );

describe("blank cells", () => {
  it("draw the left edge of a race with a horse to their right", () => {
    // Race 2 has no horse 3, race 3 does.
    const el = render([[1, 2, 3], [1, 2], [1, 2, 3], [1, 2, 3]]);
    expect(blanks(el, 2)).toEqual([["2:1", true]]);
  });

  it("draw no line between two blank cells, or at the table's edge", () => {
    // Row 3 is blank in races 2–4.
    const el = render([[1, 2, 3], [1, 2], [1, 2], [1, 2]]);
    expect(blanks(el, 2)).toEqual([
      ["2:1", false],
      ["2:2", false],
      ["2:3", false],
    ]);
  });
});
