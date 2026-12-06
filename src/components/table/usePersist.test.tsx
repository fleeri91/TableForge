// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TableTemplate } from "../../config/templates";
import { loadTable, type TableState } from "./tableState";
import { usePersist } from "./usePersist";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const V4: TableTemplate = { id: "v4", label: "V4", columns: 4, rows: 15, columnPrefix: "V4" };
const KEY = "test-table";

function Probe({ state }: { state: TableState }) {
  usePersist(state, KEY);
  return null;
}

describe("usePersist", () => {
  let root: ReturnType<typeof createRoot>;
  const state = loadTable(null, V4);

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    root = createRoot(document.createElement("div"));
    act(() => root.render(<Probe state={state} />));
  });
  afterEach(() => vi.useRealTimers());

  it("saves after the debounce", () => {
    act(() => vi.advanceTimersByTime(500));
    expect(localStorage.getItem(KEY)).toBe(JSON.stringify(state));
  });

  it("flushes a pending save when the table closes", () => {
    act(() => root.unmount());
    expect(localStorage.getItem(KEY)).toBe(JSON.stringify(state));
  });

  // An ATG update (or reopening a save) writes the new table under the same
  // key and remounts the editor; the old editor, with nothing unsaved, must
  // not write its stale copy back over it.
  it("doesn't overwrite newer data when closing with nothing unsaved", () => {
    act(() => vi.advanceTimersByTime(500));
    localStorage.setItem(KEY, "newer");
    act(() => root.unmount());
    expect(localStorage.getItem(KEY)).toBe("newer");
  });
});
