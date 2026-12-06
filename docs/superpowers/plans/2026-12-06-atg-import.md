# ATG Import Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a board from an ATG game JSON file on the startup screen, and update an open board from a newer file without touching the user's marks.

**Architecture:** All ATG logic is pure and lives in `src/lib/atg.ts`: parse/validate the file, turn it into a `TableState`, and merge an update into an existing `TableState`. `TableState` gains an optional `atgGameId`, carried through saves, `loadTable` and share links. `App.tsx` does the I/O: reads the picked file, writes the resulting state to the right storage key and remounts the editor, the same way loading a save works.

**Tech Stack:** React 19, TypeScript (strict), Vite, Vitest, Bun.

**Spec:** `docs/superpowers/specs/2026-12-06-atg-import-design.md`

## Global Constraints

- No network requests: the user always picks the file. Read it with `File.text()`.
- Supported types: `V75`, `V86`, `GS75`, `V64`, `V5`, `V4` → template ids `v75`, `v86`, `gs75`, `v64`, `v5`, `v4`. Anything else is refused.
- An update never changes `cellColors`, `cellEmojis`, `columnTopPicks`, `cellElite`, `cellEliteTrainer`, `cellTrends`, the row count or column names. It never removes a `cellDisabled` entry.
- Existing saves, the `tableforge:` storage keys and the frozen share-link fixtures in `src/lib/share.test.ts` must keep working unchanged.
- User-facing text is Swedish.
- `v86.json` (repo root) holds personal data: never commit it, never copy owner/breeder/driver/trainer data into fixtures.
- The user commits: tasks end with a suggested message, not a `git commit`.
- Each task is done when `bun run lint`, `bun run test` and `bun run build` all pass.

## Review Focus

- A file for a game type the app doesn't have (e.g. `V65`, `dd`) → refused with `Spelformen <type> stöds inte.`, nothing opens. (Task 1)
- A JSON file that isn't a game (e.g. a single race or a start list from another ATG endpoint) or isn't JSON at all → an error toast, nothing changes. (Tasks 1, 5)
- Updating with a file from another round → refused with `Filen gäller en annan omgång.`, the table is untouched. (Task 4)
- Updating a hand-made table that has had rows deleted, from a file with higher start numbers → those starts are ignored, no crash. (Task 4)
- A scratched horse at a handicap boundary (e.g. horse 4 scratched, horses 5+ start 20 m back) → the +20 m still goes on horse 4's cell, and horse 4 is "Struken". (Task 3)

---

### Task 1: Parse and validate an ATG game file

**Files:**
- Create: `src/lib/atg.ts`
- Create: `src/lib/atg.fixture.json` (trimmed from `v86.json`)
- Test: `src/lib/atg.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface AtgStart { number: number; distance: number; scratched: boolean }
  export interface AtgRace {
    date: string;          // "2026-12-09"
    track: string;         // "Jägersro"
    distance: number;      // metres
    startMethod: StartMethod; // "A" | "V"
    starts: AtgStart[];    // sorted by number
  }
  export interface AtgGame { id: string; type: string; templateId: string; races: AtgRace[] }
  export type AtgResult<T> = { ok: true; value: T } | { ok: false; error: string };
  export function parseAtgGame(json: unknown): AtgResult<AtgGame>;
  ```

- [ ] **Step 1: Create the trimmed fixture**

Run (from the repo root):
```sh
python3 -I -c "import json;d=json.load(open('v86.json'));json.dump({'id':d['id'],'type':d['type'],'races':[{'date':r['date'],'distance':r['distance'],'startMethod':r['startMethod'],'track':{'name':r['track']['name']},'starts':[{'number':s['number'],'distance':s['distance'],**({'scratched':True} if s.get('scratched') else {})} for s in r['starts']]} for r in d['races']]},open('src/lib/atg.fixture.json','w'),ensure_ascii=False,indent=1)"
```
Expected: `src/lib/atg.fixture.json` with 8 races, no names other than track names.

- [ ] **Step 2: Write the failing tests** in `src/lib/atg.test.ts`

- `parses the V86 fixture`: `ok` is true; `value.id === "V86_2026-12-09_40_1"`, `value.templateId === "v86"`, `value.races.length === 8`; race 0: `{ date: "2026-12-09", track: "Jägersro", distance: 2140, startMethod: "V" }`, 9 starts, `starts[4]` is `{ number: 5, distance: 2160, scratched: false }`; race 1 `startMethod === "A"`.
- `reads scratched starts`: a fixture copy with `scratched: true` on race 0 start 3 → that start's `scratched === true`.
- `sorts starts by number`: starts given as 3, 1, 2 → returned 1, 2, 3.
- `refuses unsupported game types`: `type: "V65"` → `{ ok: false, error: "Spelformen V65 stöds inte." }`.
- `refuses things that aren't a game`: `null`, `[]`, `{}`, the fixture's first race on its own, a race with `startMethod: "x"`, a start without a numeric `number` → each `ok: false` with `error === "Filen kunde inte läsas som en ATG-omgång."`.

- [ ] **Step 3: Run to verify they fail**

Run: `bun run test src/lib/atg.test.ts`
Expected: FAIL — `parseAtgGame` not found.

- [ ] **Step 4: Implement `parseAtgGame(json: unknown): AtgResult<AtgGame>` in `src/lib/atg.ts`**

Validate by hand (no schema library): `id`/`type` strings, `races` a non-empty array; each race needs `date` string, `track.name` string, numeric `distance`, `startMethod` of `"auto"` (→ `"A"`) or `"volte"` (→ `"V"`), and a `starts` array whose items have numeric `number` and `distance`; `scratched` is `=== true`. Unsupported `type` is checked after the shape, and gives its own message. Race count vs template is **not** checked here (Task 3/4 do it, since they know the template).

- [ ] **Step 5: Run to verify they pass**

Run: `bun run test src/lib/atg.test.ts`
Expected: PASS.

- [ ] **Step 6: Hand off**

Suggested commit: `feat: parse ATG game files`

---

### Task 2: Remember the round on a table

**Files:**
- Modify: `src/components/table/tableState.ts` (`TableState`, `loadTable`)
- Modify: `src/components/table/useTableData.ts` (state object)
- Modify: `src/components/table/usePersist.ts` (effect deps)
- Modify: `src/lib/share.ts` (`WireTable`, `Snapshot`, `toWire`, `fromWire`)
- Test: `src/components/table/tableState.test.ts`, `src/lib/share.test.ts`

**Interfaces:**
- Produces: `TableState.atgGameId?: string` — always the **last** key of the state object (in `loadTable`'s return and in `useTableData`'s `state`), and omitted entirely when absent, so `matchesSaved`'s JSON comparison stays stable. Wire field: `g?: string`.

- [ ] **Step 1: Write the failing tests**

In `tableState.test.ts`:
- `keeps the round id from a save`: `loadTable({ atgGameId: "V86_x" }, V75).atgGameId === "V86_x"`.
- `has no round id key for tables without one`: `"atgGameId" in loadTable(null, V75)` is `false`.
- `ignores a non-string round id`: `loadTable({ atgGameId: 5 }, V75)` has no `atgGameId` key.

In `share.test.ts`:
- `carries the round id through a share link`: encode `{ ...SNAPSHOT, atgGameId: "V86_x" }`, decode → `snapshot.atgGameId === "V86_x"`.
- The existing fixture tests must pass unchanged (they prove old links still decode).

- [ ] **Step 2: Run to verify they fail**

Run: `bun run test`
Expected: the new tests FAIL; all existing tests still PASS.

- [ ] **Step 3: Implement**

- `TableState`: add `atgGameId?: string` (last).
- `loadTable`: spread `...(typeof saved?.atgGameId === "string" ? { atgGameId: saved.atgGameId } : {})` as the last entry.
- `useTableData`: `const [atgGameId] = useState(initial.atgGameId);` (no setter — updates remount the editor) and add it to `state` the same conditional way, last.
- `usePersist`: add `state.atgGameId` to the debounce effect's deps.
- `share.ts`: `g?: string` on `WireTable`; `toWire` sets `g` only when present; `fromWire` adds `atgGameId: w.g` to the snapshot only when `typeof w.g === "string"`. Keep `v: 1`.

- [ ] **Step 4: Run to verify they pass**

Run: `bun run test`
Expected: PASS, including the frozen share-link fixtures.

- [ ] **Step 5: Hand off**

Suggested commit: `feat: remember the ATG round on a table`

---

### Task 3: Build a table from a game

**Files:**
- Modify: `src/lib/atg.ts`
- Test: `src/lib/atg.test.ts`

**Interfaces:**
- Consumes: `AtgGame`, `AtgResult` (Task 1); `TableState` with `atgGameId` (Task 2); `TABLE_TEMPLATES`, `TableTemplate` from `src/config/templates.ts`; `cellKey`, `makeRow`, `uid`, `COL_W`, `MAX_ROWS`, `type Column`, `type Handicap` from `src/components/table/model.ts`.
- Produces:
  ```ts
  export function distanceClass(metres: number): Distance;
  export function atgToTable(game: AtgGame): AtgResult<{
    template: TableTemplate; state: TableState; suggestedName: string;
  }>;
  ```

- [ ] **Step 1: Write the failing tests**

- `distanceClass`: 1609 → `"S"`, 1640 → `"S"`, 1899 → `"S"`, 1900 → `"M"`, 2140 → `"M"`, 2400 → `"L"`, 2640 → `"L"`, 2900 → `"ST"`, 3140 → `"ST"`.
- `builds the V86 fixture`: `template.id === "v86"`; 8 columns named `V86:1`…`V86:8`, width `COL_W`; 12 rows (largest field); `state.atgGameId === "V86_2026-12-09_40_1"`; column 0 is `{ distance: "M", startMethod: "V" }`, column 4 (2640 m) `distance: "L"`, column 6 (1640 m) `distance: "S"`.
- `puts handicaps on the last horse before each step`: race 0 → exactly one handicap, on row 4 (index 3), `{ meters: 20, position: "below" }`. A race with starts at 2140×2, 2160×2, 2180×2 → `+20` on horse 2, `+40` on horse 4.
- `marks rows beyond a race's field as Struken`: race 0 (9 starts) → rows 10–12 disabled in column 0, rows 1–9 not; the 12-start race has none disabled.
- `marks scratched horses and missing start numbers as Struken`.
- `keeps the handicap when the horse before the step is scratched` (Review Focus): race 0 with horse 4 `scratched: true` → horse 4's cell is both disabled and has `+20 m`.
- `has no marks`: `cellColors`, `cellEmojis`, `columnTopPicks`, `cellTrends`, `cellElite`, `cellEliteTrainer` all `{}`.
- `suggests a name`: `"V86 9 dec Jägersro/Solvalla"` (date of the first race, distinct tracks in race order).
- `refuses a race count that doesn't fit the game type`: V86 game with 7 races → `{ ok: false, error: "Filen har 7 lopp, men V86 har 8." }`.

- [ ] **Step 2: Run to verify they fail**

Run: `bun run test src/lib/atg.test.ts`
Expected: the new tests FAIL.

- [ ] **Step 3: Implement `distanceClass` and `atgToTable` in `src/lib/atg.ts`**

Thresholds: `< 1900` S, `< 2400` M, `< 2900` L, else ST. Rows: `min(MAX_ROWS, max start number in the round)`. Month names for the name: `jan feb mar apr maj jun jul aug sep okt nov dec` (don't rely on `toLocaleDateString`). Handicaps and Struken come from one helper, reused by Task 4:

```ts
// The facts ATG owns for one race, keyed by start number.
function raceFacts(race: AtgRace, rowCount: number): {
  handicaps: Map<number, Handicap>;  // start number → handicap
  struken: Set<number>;              // scratched, or no start with that number
}
```

- [ ] **Step 4: Run to verify they pass**

Run: `bun run test`
Expected: PASS.

- [ ] **Step 5: Hand off**

Suggested commit: `feat: build a table from an ATG game`

---

### Task 4: Merge an update into a table

**Files:**
- Modify: `src/lib/atg.ts`
- Test: `src/lib/atg.test.ts`

**Interfaces:**
- Consumes: Task 3's `raceFacts`, `distanceClass`.
- Produces:
  ```ts
  export function applyAtgUpdate(
    state: TableState, game: AtgGame, templateId: string,
  ): AtgResult<{ state: TableState; summary: string }>;
  ```

- [ ] **Step 1: Write the failing tests**

Build the starting table with `atgToTable(fixtureGame)`, then add user marks on a few cells (a color, an emoji with a top pick, star driver, trend, a manual `cellDisabled` on a running horse).

- `refuses another round`: `atgGameId` differs → `{ ok: false, error: "Filen gäller en annan omgång." }`.
- `refuses another game type`: `templateId` `"v75"` with the V86 game → `{ ok: false, error: "Filen gäller V86, men tabellen är V75." }`.
- `refuses a different race count` → the Task 3 message.
- `adds newly scratched horses and keeps the user's marks`: game copy with race 2 start 7 scratched → that cell disabled; every user mark, including the manual Struken, deep-equals the original.
- `applies ATG's distance and start method`: user sets column 0 to `"A"`; update → `"V"`.
- `replaces all handicaps`: a hand-added handicap on another row disappears; ATG's are present.
- `links a hand-made table to the round`: a table from `loadTable(null, V86 template)` → result has `atgGameId` set.
- `ignores starts beyond the table's rows` (Review Focus): a hand-made table with 8 rows, a race with 12 starts → no keys for rows that don't exist, no throw.
- `summarizes the changes`: two new scratchings and one race changed to volte → `summary === "2 nya strukna (V86:3 nr 7, V86:5 nr 2) · 1 lopp ändrat till volt"`. No changes → `"Inga ändringar"`.

Summary parts, in this order, joined with ` · `, each only if non-zero: `N nya strukna (<col name> nr <n>, …)`, `N lopp ändrat till volt`, `N lopp ändrat till auto`, `N lopp med ny distans`, `nya tillägg i N lopp`.

- [ ] **Step 2: Run to verify they fail**

Run: `bun run test src/lib/atg.test.ts`
Expected: the new tests FAIL.

- [ ] **Step 3: Implement `applyAtgUpdate` in `src/lib/atg.ts`**

Map row index `i` to start number `i + 1` (row ids from `state.rows`, column ids from `state.columns`, races by position). Only `columns`, `cellHandicaps`, `cellDisabled` and `atgGameId` change; return every other field by reference.

- [ ] **Step 4: Run to verify they pass**

Run: `bun run test`
Expected: PASS.

- [ ] **Step 5: Hand off**

Suggested commit: `feat: merge ATG updates into a table`

---

### Task 5: Import on the startup screen

**Files:**
- Modify: `src/App.tsx` (`StartupScreen` props and markup; new `importAtgFile`; `defaultName`)

**Interfaces:**
- Consumes: `parseAtgGame`, `atgToTable` (Tasks 1, 3).
- Produces: `StartupScreen` prop `onImportAtg: (file: File) => void`; App state `atgName: { key: string; name: string } | null`.

- [ ] **Step 1: Implement**

- `StartupScreen`: under the game-type grid, an "eller" separator (same style as the saves separator) and a button `Importera från ATG (.json)` (lucide `FileJson`) that clicks a hidden `<input type="file" accept=".json,application/json">`; the whole block is also a drop target for one file. Calls `onImportAtg(file)`.
- `importAtgFile(file)`: `JSON.parse(await file.text())` (a parse failure gives `"Filen kunde inte läsas som en ATG-omgång."`) → `parseAtgGame` → `atgToTable`; on `ok: false` `toast.error(error)` and stop. On success: write `JSON.stringify(state)` to `draftKeyForTemplate(template.id)` (instead of `clearTemplateDraft`), then do exactly what `onChoose` does after clearing; set `atgName` to `{ key: draftKeyForTemplate(template.id), name: suggestedName }`.
- `defaultName()`: return `atgName.name` when `atgName?.key === storageKey`, else today's behavior.

The import is only offered on the startup screen, where no table is open, so the "Byta till …?" confirmation from the spec never has anything to protect there.

- [ ] **Step 2: Verify**

Run: `bun run lint && bun run test && bun run build`
Expected: all pass.

Manual (`bun run dev`): import `v86.json` → V86 board with 12 rows, race 1 "Medel · Volt" with `+20m` under horse 4, rows 10–12 in race 1 Struken. Click Spara → name field shows `V86 9 dec Jägersro/Solvalla`. Import a `.txt` file and a JSON `{}` → error toast, still on the startup screen.

- [ ] **Step 3: Hand off**

Suggested commit: `feat: import an ATG round from the startup screen`

---

### Task 6: Update from the toolbar

**Files:**
- Modify: `src/App.tsx` (toolbar button next to `Importera färger`; new `updateFromAtgFile`)

**Interfaces:**
- Consumes: `parseAtgGame`, `applyAtgUpdate` (Tasks 1, 4); `loadTable` from `src/components/table/tableState.ts`; `snapshotRef`, `storageKey`, `activeSlot`, `setSharedSnapshot`, `setResetCount`.

- [ ] **Step 1: Implement**

- Button `Uppdatera från ATG` (lucide `RefreshCw`), same classes and `disabled={showRanking}` as `Importera färger`, clicking a hidden file input.
- `updateFromAtgFile(file)`: parse as in Task 5 → `applyAtgUpdate(loadTable(snapshotRef.current, template), game, template.id)`; on error `toast.error`. On success: for `activeSlot.kind === 'shared'` call `setSharedSnapshot(state)`; otherwise write `JSON.stringify(state)` to `storageKey`. Then `setResetCount(c => c + 1)` and `toast.success(summary)`.

The remount reads the new state during render, before the old editor's unmount flush writes its stale copy; the new editor's own debounced save then rewrites the new state. Don't "fix" this by removing the flush.

- [ ] **Step 2: Verify**

Run: `bun run lint && bun run test && bun run build`
Expected: all pass.

Manual: import `v86.json`, mark some cells, then update with a copy of `v86.json` where one start has `"scratched": true` → toast `1 nya strukna (V86:… nr …)`, that cell Struken, marks intact. Wait 1 s and reload: still updated. Update with a file whose `id` is edited → `Filen gäller en annan omgång.`, nothing changes. On a hand-made V86 table (no import) → update works; a V75 table → refused.

- [ ] **Step 3: Hand off**

Suggested commit: `feat: update a table from a newer ATG file`
