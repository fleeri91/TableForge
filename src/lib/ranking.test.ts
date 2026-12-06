import { describe, expect, it } from "vitest";
import { BLUE, GREEN, RED, YELLOW } from "../config/cellColors";
import { POINTS, rankRaces } from "./ranking";

// One race (column "c") with `n` horses (rows "r1"…"rn"); cell keys are
// "r<n>:c".
function race(n: number, marks: Record<string, unknown> = {}) {
  return {
    columns: [{ id: "c", name: "V75:1", distance: "M", startMethod: "A" }],
    rows: Array.from({ length: n }, (_, i) => ({ id: `r${i + 1}` })),
    ...marks,
  };
}

const horses = (snap: Record<string, unknown>) => rankRaces(snap)[0].horses;
const byNumber = (snap: Record<string, unknown>, nr: number) =>
  horses(snap).find((h) => h.number === nr)!;

describe("rankRaces", () => {
  it("returns no races for an empty or missing snapshot", () => {
    expect(rankRaces(null)).toEqual([]);
    expect(rankRaces({})).toEqual([]);
  });

  it("scores colors green 3, blue 2, yellow 1, red 0", () => {
    const snap = race(4, {
      cellColors: { "r1:c": RED, "r2:c": YELLOW, "r3:c": BLUE, "r4:c": GREEN },
    });
    expect(horses(snap).map((h) => [h.number, h.points])).toEqual([
      [4, 3],
      [3, 2],
      [2, 1],
      [1, 0],
    ]);
  });

  it("scores each emoji, the top pick, star driver and star trainer", () => {
    const snap = race(1, {
      cellEmojis: { "r1:c": ["🐝", "🦆"] },
      columnTopPicks: { c: { "🐝": "r1", "🦆": "r1" } },
      cellElite: { "r1:c": true },
      cellEliteTrainer: { "r1:c": true },
    });
    expect(byNumber(snap, 1).points).toBe(
      2 * POINTS.perEmoji + POINTS.topPick + POINTS.elite + POINTS.eliteTrainer,
    );
  });

  it("counts the top-pick bonus once however many tipsters pick the horse", () => {
    const one = race(1, {
      cellEmojis: { "r1:c": ["🐝"] },
      columnTopPicks: { c: { "🐝": "r1" } },
    });
    const two = race(1, {
      cellEmojis: { "r1:c": ["🐝"] },
      columnTopPicks: { c: { "🐝": "r1", "🦆": "r1" } },
    });
    expect(byNumber(two, 1).points).toBe(byNumber(one, 1).points);
    expect(byNumber(two, 1).topPicks).toEqual(["🐝", "🦆"]);
  });

  it("leaves scratched horses out", () => {
    const snap = race(3, {
      cellColors: { "r2:c": GREEN },
      cellDisabled: { "r2:c": true },
    });
    expect(horses(snap).map((h) => h.number)).toEqual([1, 3]);
  });

  it("ranks a red-only horse at 0 points above unmarked horses", () => {
    const snap = race(3, { cellColors: { "r3:c": RED } });
    const [first, ...rest] = horses(snap);
    expect(first).toMatchObject({ number: 3, points: 0, place: 1 });
    expect(rest.map((h) => [h.number, h.place])).toEqual([
      [1, null],
      [2, null],
    ]);
  });

  it("shares places on equal points and skips the next ones", () => {
    const snap = race(4, {
      cellColors: { "r1:c": BLUE, "r2:c": GREEN, "r3:c": GREEN, "r4:c": YELLOW },
    });
    expect(horses(snap).map((h) => [h.number, h.place])).toEqual([
      [2, 1],
      [3, 1],
      [1, 3],
      [4, 4],
    ]);
  });

  it("takes the start number from the row's position", () => {
    const snap = {
      ...race(0),
      rows: [{ id: "x" }, { id: "y" }],
      cellColors: { "y:c": GREEN },
    };
    expect(horses(snap)[0].number).toBe(2);
  });

  it("names unnamed races by position", () => {
    const snap = race(1);
    snap.columns[0].name = "";
    expect(rankRaces(snap)[0].name).toBe("Lopp 1");
  });
});

describe("rankRaces with an ATG field", () => {
  // Race "c" from an ATG file with horses 1 and 2 only; the table has 4 rows.
  const field = (marks: Record<string, unknown> = {}) => {
    const snap = race(4, marks);
    (snap.columns[0] as Record<string, unknown>).starters = [1, 2];
    return snap;
  };

  it("hides start numbers with no horse", () => {
    expect(horses(field()).map((h) => h.number)).toEqual([1, 2]);
  });

  it("still shows a number with no horse if it has been marked", () => {
    const snap = field({ cellColors: { "r4:c": GREEN } });
    expect(horses(snap).map((h) => h.number)).toEqual([4, 1, 2]);
  });

  it("shows every row for a table set up by hand", () => {
    expect(horses(race(4))).toHaveLength(4);
  });
});
