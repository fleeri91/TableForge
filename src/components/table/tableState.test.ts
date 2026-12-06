import { describe, expect, it } from "vitest";
import { GREEN } from "../../config/cellColors";
import type { TableTemplate } from "../../config/templates";
import { COL_W, OLD_COL_W, OLD_ROW_H, ROW_H } from "./model";
import { loadTable, matchesSaved } from "./tableState";

const V75: TableTemplate = {
  id: "v75",
  label: "V75",
  columns: 7,
  rows: 15,
  columnPrefix: "V75",
};

const column = (over: Record<string, unknown> = {}) => ({
  id: "c1",
  name: "V75:1",
  width: COL_W,
  distance: "L",
  startMethod: "V",
  ...over,
});

describe("loadTable", () => {
  it("builds a fresh table from the template when nothing is saved", () => {
    const t = loadTable(null, V75);
    expect(t.columns).toHaveLength(7);
    expect(t.rows).toHaveLength(15);
    expect(t.columns[2]).toMatchObject({
      name: "V75:3",
      width: COL_W,
      distance: "M",
      startMethod: "A",
    });
    expect(t.cellColors).toEqual({});
  });

  it("keeps valid saved columns as they are", () => {
    const t = loadTable({ columns: [column()], rows: [{ id: "r1", height: 50 }] }, V75);
    expect(t.columns).toEqual([column()]);
    expect(t.rows).toEqual([{ id: "r1", height: 50 }]);
  });

  it("defaults a missing or unknown distance and start method", () => {
    const t = loadTable(
      {
        columns: [
          column({ distance: undefined, startMethod: undefined }),
          column({ id: "c2", distance: "XL", startMethod: "Z" }),
        ],
      },
      V75,
    );
    for (const c of t.columns)
      expect(c).toMatchObject({ distance: "M", startMethod: "A" });
  });

  it("moves cells saved at the old default size up to the new one", () => {
    const t = loadTable(
      {
        columns: [column({ width: OLD_COL_W }), column({ id: "c2", width: 200 })],
        rows: [{ id: "r1", height: OLD_ROW_H }, { id: "r2", height: 60 }],
      },
      V75,
    );
    expect(t.columns.map((c) => c.width)).toEqual([COL_W, 200]);
    expect(t.rows.map((r) => r.height)).toEqual([ROW_H, 60]);
  });

  it("migrates old colors and single top picks, and sorts emojis", () => {
    const t = loadTable(
      {
        cellColors: { "r1:c1": "var(--green-5)" },
        columnTopPicks: { c1: { rowId: "r1", emoji: "🐝" } },
        cellEmojis: { "r1:c1": ["🤖", "🐝"] },
      },
      V75,
    );
    expect(t.cellColors).toEqual({ "r1:c1": GREEN });
    expect(t.columnTopPicks).toEqual({ c1: { "🐝": "r1" } });
    expect(t.cellEmojis).toEqual({ "r1:c1": ["🐝", "🤖"] });
  });
});

describe("loadTable round id", () => {
  it("keeps the round id from a save", () => {
    expect(loadTable({ atgGameId: "V86_x" }, V75).atgGameId).toBe("V86_x");
  });

  it("has no round id key for tables without one", () => {
    expect("atgGameId" in loadTable(null, V75)).toBe(false);
  });

  it("ignores a non-string round id", () => {
    expect("atgGameId" in loadTable({ atgGameId: 5 }, V75)).toBe(false);
  });
});

describe("matchesSaved", () => {
  // A save from before the size, color and top-pick migrations.
  const oldSave = {
    columns: [column({ width: OLD_COL_W, distance: undefined })],
    rows: [{ id: "r1", height: OLD_ROW_H }],
    cellColors: { "r1:c1": "var(--green-5)" },
    columnTopPicks: { c1: { rowId: "r1", emoji: "🐝" } },
  };
  const raw = JSON.stringify(oldSave);
  // What the editor holds right after opening it.
  const live = () =>
    loadTable(JSON.parse(raw), V75) as unknown as Record<string, unknown>;

  it("treats a freshly opened old save as unchanged", () => {
    expect(raw).not.toBe(JSON.stringify(live()));
    expect(matchesSaved(live(), raw, V75)).toBe(true);
  });

  it("notices a real edit", () => {
    const edited = live();
    edited.cellColors = {};
    expect(matchesSaved(edited, raw, V75)).toBe(false);
  });

  it("treats a missing or corrupt save as changed", () => {
    expect(matchesSaved(live(), null, V75)).toBe(false);
    expect(matchesSaved(live(), "{not json", V75)).toBe(false);
  });
});

describe("loadTable starters", () => {
  it("keeps a race's start numbers", () => {
    const t = loadTable({ columns: [column({ starters: [1, 2, 3] })] }, V75);
    expect(t.columns[0].starters).toEqual([1, 2, 3]);
  });

  it("drops start numbers that aren't a list of numbers", () => {
    const t = loadTable({ columns: [column({ starters: "1-3" })] }, V75);
    expect("starters" in t.columns[0]).toBe(false);
  });
});
