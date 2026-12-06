import { describe, expect, it } from "vitest";
import fixture from "./atg.fixture.json";
import { COL_W, cellKey } from "../components/table/model";
import { loadTable, type TableState } from "../components/table/tableState";
import { TABLE_TEMPLATES } from "../config/templates";
import {
  applyAtgUpdate,
  atgToTable,
  describeAtgGame,
  distanceClass,
  parseAtgGame,
  parseAtgText,
  type AtgGame,
  type AtgStart,
} from "./atg";

// A fresh copy of the trimmed V86 file for each test, typed loosely enough
// to be broken on purpose.
type RawGame = {
  [key: string]: unknown;
  races: { [key: string]: unknown; starts: Record<string, unknown>[] }[];
};
const raw = () => structuredClone(fixture) as RawGame;

function parsed(json: unknown): AtgGame {
  const result = parseAtgGame(json);
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

const NOT_A_GAME = "Filen kunde inte läsas som en ATG-omgång.";

describe("parseAtgGame", () => {
  it("parses the V86 fixture", () => {
    const game = parsed(raw());
    expect(game.id).toBe("V86_2026-12-09_40_1");
    expect(game.type).toBe("V86");
    expect(game.templateId).toBe("v86");
    expect(game.races).toHaveLength(8);
    expect(game.races[0]).toMatchObject({
      date: "2026-12-09",
      track: "Jägersro",
      distance: 2140,
      startMethod: "V",
    });
    expect(game.races[0].starts).toHaveLength(9);
    expect(game.races[0].starts[4]).toEqual({
      number: 5,
      distance: 2160,
      scratched: false,
    });
    expect(game.races[1].startMethod).toBe("A");
  });

  it("reads scratched starts", () => {
    const json = raw();
    json.races[0].starts[2].scratched = true;
    expect(parsed(json).races[0].starts[2].scratched).toBe(true);
  });

  it("sorts starts by number", () => {
    const json = raw();
    json.races[0].starts = [
      { number: 3, distance: 2140 },
      { number: 1, distance: 2140 },
      { number: 2, distance: 2140 },
    ];
    expect(parsed(json).races[0].starts.map((s) => s.number)).toEqual([1, 2, 3]);
  });

  it("refuses unsupported game types", () => {
    expect(parseAtgGame({ ...raw(), type: "V65" })).toEqual({
      ok: false,
      error: "Spelformen V65 stöds inte.",
    });
  });

  it("refuses things that aren't a game", () => {
    const badStartMethod = raw();
    badStartMethod.races[0].startMethod = "x";
    const badStart = raw();
    badStart.races[0].starts[0].number = "1";
    for (const json of [
      null,
      [],
      {},
      "V86",
      raw().races[0],
      { ...raw(), races: [] },
      badStartMethod,
      badStart,
    ])
      expect(parseAtgGame(json)).toEqual({ ok: false, error: NOT_A_GAME });
  });
});

// The table built from a game, or the test fails with the error.
function built(game: AtgGame) {
  const result = atgToTable(game);
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

// Cell key by row and column position.
const at = (state: TableState, row: number, col: number) =>
  cellKey(state.rows[row].id, state.columns[col].id);

const starts = (...distances: number[]): AtgStart[] =>
  distances.map((distance, i) => ({ number: i + 1, distance, scratched: false }));

describe("distanceClass", () => {
  it("picks the nearest class", () => {
    const cases: [number, string][] = [
      [1609, "S"], [1640, "S"], [1899, "S"], [1900, "M"], [2140, "M"],
      [2400, "L"], [2640, "L"], [2900, "ST"], [3140, "ST"],
    ];
    for (const [metres, cls] of cases) expect(distanceClass(metres)).toBe(cls);
  });
});

describe("atgToTable", () => {
  it("builds the V86 fixture", () => {
    const { template, state } = built(parsed(raw()));
    expect(template.id).toBe("v86");
    expect(state.columns.map((c) => c.name)).toEqual(
      Array.from({ length: 8 }, (_, i) => `V86:${i + 1}`),
    );
    expect(state.columns.every((c) => c.width === COL_W)).toBe(true);
    expect(state.rows).toHaveLength(12);
    expect(state.atgGameId).toBe("V86_2026-12-09_40_1");
    expect(state.columns[0]).toMatchObject({ distance: "M", startMethod: "V" });
    expect(state.columns[4].distance).toBe("L");
    expect(state.columns[6].distance).toBe("S");
    expect(state.columns[0].starters).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(state.columns[3].starters).toHaveLength(12);
  });

  it("puts handicaps on the last horse before each step", () => {
    const { state } = built(parsed(raw()));
    const col0 = Object.entries(state.cellHandicaps).filter(([k]) =>
      k.endsWith(`:${state.columns[0].id}`),
    );
    expect(col0).toEqual([[at(state, 3, 0), { meters: 20, position: "below" }]]);

    const game = parsed(raw());
    game.races[0].starts = starts(2140, 2140, 2160, 2160, 2180, 2180);
    const two = built(game).state;
    expect(two.cellHandicaps[at(two, 1, 0)]).toEqual({ meters: 20, position: "below" });
    expect(two.cellHandicaps[at(two, 3, 0)]).toEqual({ meters: 40, position: "below" });
  });

  it("leaves rows beyond a race's field empty", () => {
    const { state } = built(parsed(raw()));
    expect(state.cellDisabled).toEqual({});
  });

  it("marks only scratched horses as Struken", () => {
    const game = parsed(raw());
    game.races[0].starts = [
      { number: 1, distance: 2140, scratched: false },
      { number: 2, distance: 2140, scratched: true },
      { number: 4, distance: 2140, scratched: false },
    ];
    const { state } = built(game);
    expect(state.cellDisabled[at(state, 0, 0)]).toBeUndefined();
    expect(state.cellDisabled[at(state, 1, 0)]).toBe(true);
    // No horse 3: left empty.
    expect(state.cellDisabled[at(state, 2, 0)]).toBeUndefined();
    expect(state.cellDisabled[at(state, 3, 0)]).toBeUndefined();
  });

  it("keeps the handicap when the horse before the step is scratched", () => {
    const json = raw();
    json.races[0].starts[3].scratched = true;
    const { state } = built(parsed(json));
    expect(state.cellDisabled[at(state, 3, 0)]).toBe(true);
    expect(state.cellHandicaps[at(state, 3, 0)]).toEqual({ meters: 20, position: "below" });
  });

  it("has no marks", () => {
    const { state } = built(parsed(raw()));
    for (const k of [
      "cellColors", "cellEmojis", "columnTopPicks",
      "cellTrends", "cellElite", "cellEliteTrainer",
    ] as const)
      expect(state[k]).toEqual({});
  });

  it("suggests a name", () => {
    expect(built(parsed(raw())).suggestedName).toBe("V86 9 dec Jägersro/Solvalla");
  });

  it("refuses a race count that doesn't fit the game type", () => {
    const game = parsed(raw());
    game.races = game.races.slice(0, 7);
    expect(atgToTable(game)).toEqual({ ok: false, error: "Filen har 7 lopp, men V86 har 8." });
  });
});

describe("applyAtgUpdate", () => {
  // An imported V86 table the user has marked up, including a horse they
  // scratched themselves (row 1 of race 2).
  function marked() {
    const state = built(parsed(raw())).state;
    const k = (r: number, c: number) => at(state, r, c);
    return {
      ...state,
      cellColors: { [k(0, 0)]: "green" },
      cellEmojis: { [k(1, 0)]: ["🐝"] },
      columnTopPicks: { [state.columns[0].id]: { "🐝": state.rows[1].id } },
      cellElite: { [k(2, 1)]: true },
      cellTrends: { [k(3, 1)]: "up" as const },
      cellDisabled: { ...state.cellDisabled, [k(0, 1)]: true },
    };
  }

  const update = (state: TableState, game: AtgGame, templateId = "v86") => {
    const result = applyAtgUpdate(state, game, templateId);
    if (!result.ok) throw new Error(result.error);
    return result.value;
  };

  it("refuses another round", () => {
    const game = parsed({ ...raw(), id: "V86_2026-12-16_5_1" });
    expect(applyAtgUpdate(marked(), game, "v86")).toEqual({
      ok: false,
      error: "Filen gäller en annan omgång.",
    });
  });

  it("refuses another game type", () => {
    const state = loadTable(null, TABLE_TEMPLATES.find((t) => t.id === "v75")!);
    expect(applyAtgUpdate(state, parsed(raw()), "v75")).toEqual({
      ok: false,
      error: "Filen gäller V86, men tabellen är V75.",
    });
  });

  it("refuses a different race count", () => {
    const game = parsed(raw());
    game.races = game.races.slice(0, 7);
    expect(applyAtgUpdate(marked(), game, "v86")).toEqual({
      ok: false,
      error: "Filen har 7 lopp, men V86 har 8.",
    });
  });

  it("adds newly scratched horses and keeps the user's marks", () => {
    const before = marked();
    const json = raw();
    json.races[2].starts[6].scratched = true;
    const { state } = update(before, parsed(json));
    expect(state.cellDisabled[at(state, 6, 2)]).toBe(true);
    expect(state.cellDisabled[at(state, 0, 1)]).toBe(true); // the user's own
    for (const k of [
      "cellColors", "cellEmojis", "columnTopPicks",
      "cellElite", "cellEliteTrainer", "cellTrends", "rows",
    ] as const)
      expect(state[k]).toEqual(before[k]);
    expect(state.columns.map((c) => c.name)).toEqual(before.columns.map((c) => c.name));
  });

  it("applies ATG's distance and start method", () => {
    const before = marked();
    before.columns = before.columns.map((c, i) =>
      i === 0 ? { ...c, startMethod: "A", distance: "ST" } : c,
    );
    const { state } = update(before, parsed(raw()));
    expect(state.columns[0]).toMatchObject({ startMethod: "V", distance: "M" });
  });

  it("replaces all handicaps", () => {
    const table = marked();
    const atgHandicaps = table.cellHandicaps;
    const before = {
      ...table,
      cellHandicaps: {
        ...atgHandicaps,
        [at(table, 5, 3)]: { meters: 40, position: "below" as const },
      },
    };
    const { state } = update(before, parsed(raw()));
    expect(state.cellHandicaps).toEqual(atgHandicaps);
    expect(at(state, 5, 3) in state.cellHandicaps).toBe(false);
  });

  it("links a hand-made table to the round", () => {
    const v86 = TABLE_TEMPLATES.find((t) => t.id === "v86")!;
    const { state } = update(loadTable(null, v86), parsed(raw()));
    expect(state.atgGameId).toBe("V86_2026-12-09_40_1");
    expect(state.columns[0].starters).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("sizes a hand-made table to the round's largest field", () => {
    const v86 = TABLE_TEMPLATES.find((t) => t.id === "v86")!;
    const handMade = loadTable(null, v86); // 15 rows
    const { state } = update(handMade, parsed(raw()));
    expect(state.rows).toEqual(handMade.rows.slice(0, 12));
  });

  it("adds rows a hand-made table had deleted", () => {
    const v86 = TABLE_TEMPLATES.find((t) => t.id === "v86")!;
    const short = { ...loadTable(null, v86) };
    short.rows = short.rows.slice(0, 8);
    const json = raw();
    json.races[3].starts[10].scratched = true; // horse 11
    const { state } = update(short, parsed(json));
    expect(state.rows).toHaveLength(12);
    expect(state.rows.slice(0, 8)).toEqual(short.rows);
    expect(state.cellDisabled[at(state, 10, 3)]).toBe(true);
  });

  it("summarizes the changes", () => {
    const before = marked();
    before.columns = before.columns.map((c, i) =>
      i === 0 ? { ...c, startMethod: "A" } : c,
    );
    const json = raw();
    json.races[2].starts[6].scratched = true;
    json.races[4].starts[1].scratched = true;
    expect(update(before, parsed(json)).summary).toBe(
      "2 nya strukna (V86:3 nr 7, V86:5 nr 2) · 1 lopp ändrat till volt",
    );
    expect(update(marked(), parsed(raw())).summary).toBe("Inga ändringar");
  });
});

describe("parseAtgText", () => {
  it("parses pasted JSON, whitespace and all", () => {
    const result = parseAtgText(`\n  ${JSON.stringify(fixture)}\n`);
    expect(result.ok && result.value.id).toBe("V86_2026-12-09_40_1");
  });

  it("refuses text that isn't JSON, or nothing", () => {
    for (const text of ["not json", ""])
      expect(parseAtgText(text)).toEqual({ ok: false, error: NOT_A_GAME });
  });
});

describe("describeAtgGame", () => {
  it("names type, race count, date and tracks", () => {
    expect(describeAtgGame(parsed(raw()))).toBe("V86 · 8 lopp · 9 dec Jägersro/Solvalla");
  });
});
