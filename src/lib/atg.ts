import type { Distance } from "../config/distances";
import type { StartMethod } from "../config/startMethods";
import { TABLE_TEMPLATES, type TableTemplate } from "../config/templates";
import {
  cellKey,
  COL_W,
  makeRow,
  MAX_ROWS,
  uid,
  type Column,
  type Handicap,
  type Trend,
} from "../components/table/model";
import type { TableState } from "../components/table/tableState";

// ── ATG import ──────────────────────────────────────────────────────────────
// Reads a game file from ATG's racinginfo API (downloaded by the user, never
// fetched here) and turns it into a board, or merges a newer one into an
// existing board.

export interface AtgStart {
  number: number;
  distance: number;
  scratched: boolean;
  // How the start's share of the game's pool is moving: null when it is
  // flat, absent when the file has no trend for the start.
  trend?: Trend | null;
}

export interface AtgRace {
  date: string;
  track: string;
  distance: number;
  startMethod: StartMethod;
  // Sorted by number.
  starts: AtgStart[];
}

export interface AtgGame {
  id: string;
  type: string;
  // The app's template for this game type.
  templateId: string;
  races: AtgRace[];
}

export type AtgResult<T> = { ok: true; value: T } | { ok: false; error: string };

// ATG game types the app has a template for.
const SUPPORTED_TYPES = ["V75", "V86", "GS75", "V64", "V5", "V4"];

const START_METHODS: Record<string, StartMethod> = { auto: "A", volte: "V" };

const NOT_A_GAME = "Filen kunde inte läsas som en ATG-omgång.";

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

const isNumber = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);

// The trend sits in the start's pool for the game being played:
// pools.V86.trend in a V86 file, pools.V75.trend in a V75 file.
function parseTrend(
  s: Record<string, unknown>,
  type: string,
): Pick<AtgStart, "trend"> {
  const pool = isObject(s.pools) ? s.pools[type] : undefined;
  const trend = isObject(pool) ? pool.trend : undefined;
  if (!isNumber(trend)) return {};
  return { trend: trend > 0 ? "up" : trend < 0 ? "down" : null };
}

function parseStart(s: unknown, type: string): AtgStart | null {
  if (!isObject(s) || !isNumber(s.number) || !isNumber(s.distance)) return null;
  return {
    number: s.number,
    distance: s.distance,
    scratched: s.scratched === true,
    ...parseTrend(s, type),
  };
}

function parseRace(r: unknown, type: string): AtgRace | null {
  if (!isObject(r) || typeof r.date !== "string" || !isNumber(r.distance)) return null;
  const track = isObject(r.track) ? r.track.name : undefined;
  const startMethod =
    typeof r.startMethod === "string" ? START_METHODS[r.startMethod] : undefined;
  if (typeof track !== "string" || !startMethod || !Array.isArray(r.starts))
    return null;
  const starts = r.starts.map((s) => parseStart(s, type));
  if (starts.some((s) => s === null)) return null;
  return {
    date: r.date,
    track,
    distance: r.distance,
    startMethod,
    starts: (starts as AtgStart[]).sort((a, b) => a.number - b.number),
  };
}

export function parseAtgGame(json: unknown): AtgResult<AtgGame> {
  if (
    !isObject(json) ||
    typeof json.id !== "string" ||
    typeof json.type !== "string" ||
    !Array.isArray(json.races) ||
    json.races.length === 0
  )
    return fail(NOT_A_GAME);
  const races = json.races.map((r) => parseRace(r, json.type as string));
  if (races.some((r) => r === null)) return fail(NOT_A_GAME);
  if (!SUPPORTED_TYPES.includes(json.type))
    return fail(`Spelformen ${json.type} stöds inte.`);
  return {
    ok: true,
    value: {
      id: json.id,
      type: json.type,
      templateId: json.type.toLowerCase(),
      races: races as AtgRace[],
    },
  };
}

/** Parses pasted or file text; anything that isn't JSON isn't a game. */
export function parseAtgText(text: string): AtgResult<AtgGame> {
  try {
    return parseAtgGame(JSON.parse(text));
  } catch {
    return fail(NOT_A_GAME);
  }
}

// ── Choosing what to import ─────────────────────────────────────────────────

// The kinds of data a file can bring in. The start numbers, and so the
// rows, always come along: they say which cells have a horse.
export type AtgPart = "scratched" | "handicaps" | "trends" | "races";

export const ATG_PARTS: { value: AtgPart; label: string }[] = [
  { value: "scratched", label: "Strukna" },
  { value: "handicaps", label: "Tillägg" },
  { value: "trends", label: "Trender" },
  { value: "races", label: "Distans & startsätt" },
];

export const ALL_ATG_PARTS: AtgPart[] = ATG_PARTS.map((p) => p.value);

/** Keeps the known parts of a stored list, in their usual order. */
export function toAtgParts(raw: unknown): AtgPart[] | null {
  if (!Array.isArray(raw)) return null;
  return ALL_ATG_PARTS.filter((p) => raw.includes(p));
}

// ── Building a table ────────────────────────────────────────────────────────

/** Distance class by nearest class, so odd distances (1609, 2100) still fit. */
export function distanceClass(metres: number): Distance {
  if (metres < 1900) return "S";
  if (metres < 2400) return "M";
  if (metres < 2900) return "L";
  return "ST";
}

// The facts ATG owns for one race, by start number: where the handicap
// steps are, and which horses are scratched. Numbers with no horse are left
// alone, so their cells stay empty.
function raceFacts(race: AtgRace) {
  const handicaps = new Map<number, Handicap>();
  race.starts.forEach((start, i) => {
    const next = race.starts[i + 1];
    // A step back marks the end of a group: the badge sits under its last
    // horse, saying how far behind the next group starts.
    if (next && next.distance > start.distance)
      handicaps.set(start.number, {
        meters: next.distance - race.distance,
        position: "below",
      });
  });
  const struken = new Set(
    race.starts.filter((s) => s.scratched).map((s) => s.number),
  );
  // Scratched horses have no trend worth showing.
  const trends = new Map<number, Trend>();
  for (const s of race.starts)
    if (s.trend && !s.scratched) trends.set(s.number, s.trend);
  return { handicaps, struken, trends };
}

// Rows a table for this round needs: the largest field, capped at MAX_ROWS.
function fieldSize(game: AtgGame): number {
  const largest = Math.max(
    ...game.races.flatMap((r) => r.starts.map((s) => s.number)),
  );
  return Math.min(MAX_ROWS, largest);
}

function templateFor(game: AtgGame): AtgResult<TableTemplate> {
  const template = TABLE_TEMPLATES.find((t) => t.id === game.templateId);
  if (!template) return fail(`Spelformen ${game.type} stöds inte.`);
  if (game.races.length !== template.columns)
    return fail(
      `Filen har ${game.races.length} lopp, men ${template.label} har ${template.columns}.`,
    );
  return { ok: true, value: template };
}

const MONTHS = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];

// "V86 9 dec Jägersro/Solvalla": game type, first race's date, tracks in
// race order.
// "9 dec Jägersro/Solvalla": the first race's date, tracks in race order.
function dateAndTracks(game: AtgGame): string {
  const [, month, day] = game.races[0].date.split("-").map(Number);
  const tracks = [...new Set(game.races.map((r) => r.track))].join("/");
  return `${day} ${MONTHS[month - 1]} ${tracks}`;
}

function suggestName(game: AtgGame): string {
  return `${game.type} ${dateAndTracks(game)}`;
}

/** "V86 · 8 lopp · 9 dec Jägersro/Solvalla" — what a pasted game is. */
export function describeAtgGame(game: AtgGame): string {
  return `${game.type} · ${game.races.length} lopp · ${dateAndTracks(game)}`;
}

export function atgToTable(
  game: AtgGame,
  parts: readonly AtgPart[] = ALL_ATG_PARTS,
): AtgResult<{ template: TableTemplate; state: TableState; suggestedName: string }> {
  const found = templateFor(game);
  if (!found.ok) return found;
  const template = found.value;

  const rows = Array.from({ length: fieldSize(game) }, () => makeRow());
  const columns: Column[] = game.races.map((race, i) => ({
    id: uid(),
    name: `${template.columnPrefix}:${i + 1}`,
    width: COL_W,
    // Left out, a race starts as one set up by hand would.
    distance: parts.includes("races") ? distanceClass(race.distance) : "M",
    startMethod: parts.includes("races") ? race.startMethod : "A",
    starters: race.starts.map((s) => s.number),
  }));

  const cellHandicaps: TableState["cellHandicaps"] = {};
  const cellDisabled: TableState["cellDisabled"] = {};
  const cellTrends: TableState["cellTrends"] = {};
  game.races.forEach((race, ci) => {
    const { handicaps, struken, trends } = raceFacts(race);
    rows.forEach((row, ri) => {
      const key = cellKey(row.id, columns[ci].id);
      const handicap = handicaps.get(ri + 1);
      if (handicap && parts.includes("handicaps")) cellHandicaps[key] = handicap;
      if (struken.has(ri + 1) && parts.includes("scratched")) cellDisabled[key] = true;
      const trend = trends.get(ri + 1);
      if (trend && parts.includes("trends")) cellTrends[key] = trend;
    });
  });

  return {
    ok: true,
    value: {
      template,
      suggestedName: suggestName(game),
      state: {
        columns,
        rows,
        cellColors: {},
        cellEmojis: {},
        cellDisabled,
        cellHandicaps,
        columnTopPicks: {},
        cellTrends,
        cellElite: {},
        cellEliteTrainer: {},
        // Every scratched mark here is the file's.
        cellAtgScratched: { ...cellDisabled },
        atgGameId: game.id,
      },
    },
  };
}

// ── Removing a part ─────────────────────────────────────────────────────────

const ATG_PART_REMOVED: Record<AtgPart, string> = {
  scratched: "Strukna borttagna",
  handicaps: "Tillägg borttagna",
  trends: "Trender borttagna",
  races: "Distans & startsätt återställda",
};

// Takes one part off a table, as when it is unchecked in the dialog: its
// marks cleared — of the scratched, only those an ATG file made, so the
// user's own stay — or for the races, each back to how one set up by hand
// starts. Null when the table has none of it.
export function removeAtgPart(
  state: TableState,
  part: AtgPart,
): { state: TableState; summary: string } | null {
  const next = ((): TableState | null => {
    switch (part) {
      case "scratched": {
        const fromAtg = Object.keys(state.cellAtgScratched);
        if (!fromAtg.some((k) => state.cellDisabled[k])) return null;
        const cellDisabled = { ...state.cellDisabled };
        for (const k of fromAtg) delete cellDisabled[k];
        return { ...state, cellDisabled, cellAtgScratched: {} };
      }
      case "handicaps":
        return Object.keys(state.cellHandicaps).length > 0 ? { ...state, cellHandicaps: {} } : null;
      case "trends":
        return Object.keys(state.cellTrends).length > 0 ? { ...state, cellTrends: {} } : null;
      case "races":
        return state.columns.some((c) => c.distance !== "M" || c.startMethod !== "A")
          ? {
              ...state,
              columns: state.columns.map((c) => ({ ...c, distance: "M", startMethod: "A" })),
            }
          : null;
    }
  })();
  return next && { state: next, summary: ATG_PART_REMOVED[part] };
}

// ── Updating a table ────────────────────────────────────────────────────────

const count = (n: number, text: string) => (n > 0 ? [`${n} ${text}`] : []);

// Applies a newer file for the same round. ATG's facts win: each race's
// distance and start method, all handicaps, and the trend of every start the
// file has one for (a flat trend clears the cell's). Scratched starts are
// only added — a horse the user marked "Struken" themselves stays marked.
// The user's other marks, the rows and the column names are never touched.
// Parts left out of `parts` stay as the table has them.
export function applyAtgUpdate(
  state: TableState,
  game: AtgGame,
  templateId: string,
  parts: readonly AtgPart[] = ALL_ATG_PARTS,
): AtgResult<{ state: TableState; summary: string }> {
  if (state.atgGameId !== undefined && state.atgGameId !== game.id)
    return fail("Filen gäller en annan omgång.");
  if (game.templateId !== templateId) {
    const label = TABLE_TEMPLATES.find((t) => t.id === templateId)?.label ?? templateId;
    return fail(`Filen gäller ${game.type}, men tabellen är ${label}.`);
  }
  const found = templateFor(game);
  if (!found.ok) return found;
  if (state.columns.length !== game.races.length)
    return fail(
      `Filen har ${game.races.length} lopp, men tabellen har ${state.columns.length}.`,
    );

  // The round decides the rows: an imported table already fits, a hand-made
  // one being linked loses rows past the largest field or gets missing
  // ones back. Existing rows keep their ids, so their marks stay put.
  const size = fieldSize(game);
  const rows = [
    ...state.rows.slice(0, size),
    ...Array.from({ length: Math.max(0, size - state.rows.length) }, () => makeRow()),
  ];

  const cellHandicaps: TableState["cellHandicaps"] = parts.includes("handicaps")
    ? {}
    : state.cellHandicaps;
  const cellDisabled = { ...state.cellDisabled };
  const cellAtgScratched = { ...state.cellAtgScratched };
  const cellTrends = { ...state.cellTrends };
  const newlyStruken: string[] = [];
  let toVolt = 0;
  let toAuto = 0;
  let newDistance = 0;
  let newHandicaps = 0;
  let newTrends = 0;

  // A part left out goes over nothing, so the table keeps its own.
  const only = <T>(part: AtgPart, items: T[]) => (parts.includes(part) ? items : []);

  const columns = state.columns.map((col, ci) => {
    const race = game.races[ci];
    const withRace = parts.includes("races");
    const distance = withRace ? distanceClass(race.distance) : col.distance;
    const startMethod = withRace ? race.startMethod : col.startMethod;
    if (distance !== col.distance) newDistance++;
    if (startMethod !== col.startMethod) {
      if (startMethod === "V") toVolt++;
      else toAuto++;
    }

    const { handicaps } = raceFacts(race);
    let handicapsChanged = false;
    only("handicaps", rows).forEach((row, ri) => {
      const key = cellKey(row.id, col.id);
      const handicap = handicaps.get(ri + 1);
      if (handicap) cellHandicaps[key] = handicap;
      const old = state.cellHandicaps[key];
      if (old?.meters !== handicap?.meters || old?.position !== handicap?.position)
        handicapsChanged = true;
    });
    if (handicapsChanged) newHandicaps++;

    let trendsChanged = false;
    for (const start of only("trends", race.starts)) {
      const row = rows[start.number - 1];
      if (!row) continue;
      const key = cellKey(row.id, col.id);
      // Scratched or flat: no arrow. A start whose file has no pool data
      // for the game leaves the user's own trend alone.
      const trend = start.scratched ? null : start.trend;
      if (trend === undefined || trend === (cellTrends[key] ?? null)) continue;
      if (trend) cellTrends[key] = trend;
      else delete cellTrends[key];
      trendsChanged = true;
    }
    if (trendsChanged) newTrends++;

    for (const start of only("scratched", race.starts)) {
      const row = rows[start.number - 1];
      if (!start.scratched || !row) continue;
      const key = cellKey(row.id, col.id);
      if (cellDisabled[key]) continue;
      cellDisabled[key] = true;
      cellAtgScratched[key] = true;
      newlyStruken.push(`${col.name} nr ${start.number}`);
    }

    const { starters: _old, ...rest } = col;
    return {
      ...rest,
      distance,
      startMethod,
      starters: race.starts.map((s) => s.number),
    };
  });

  const changes = [
    ...(newlyStruken.length > 0
      ? [`${newlyStruken.length} nya strukna (${newlyStruken.join(", ")})`]
      : []),
    ...count(toVolt, "lopp ändrat till volt"),
    ...count(toAuto, "lopp ändrat till auto"),
    ...count(newDistance, "lopp med ny distans"),
    ...(newHandicaps > 0 ? [`nya tillägg i ${newHandicaps} lopp`] : []),
    ...(newTrends > 0 ? [`ny trend i ${newTrends} lopp`] : []),
  ];

  return {
    ok: true,
    value: {
      summary: changes.length > 0 ? changes.join(" · ") : "Inga ändringar",
      state: {
        columns,
        rows,
        cellColors: state.cellColors,
        cellEmojis: state.cellEmojis,
        cellDisabled,
        cellHandicaps,
        columnTopPicks: state.columnTopPicks,
        cellTrends,
        cellElite: state.cellElite,
        cellEliteTrainer: state.cellEliteTrainer,
        cellAtgScratched,
        atgGameId: game.id,
      },
    },
  };
}
