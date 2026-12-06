# ATG import — design

## Intent

Setting up a board by hand each round (distance and start method per race,
handicaps, scratched horses) is tedious and error-prone. The user downloads
the round's JSON from ATG's API themselves (e.g. `v86.json`) and wants the app
to build the board from that file — and, later in the week, to update an
already-marked board from a newer file when scratchings or conditions change.

## Goals

- **Import** (startup screen): read an ATG game file and open a ready board —
  game type, one column per race, rows sized to the field, distance, start
  method, handicaps and "Struken" all filled in.
- **Update** (inside an open table): read a newer file for the same round and
  apply ATG's facts without touching the user's own marks.

## Non-goals

- Fetching from ATG. The app never makes network requests; the user picks the
  file. (CORS and keeping the app server-free both rule fetching out anyway.)
- Showing horse names, drivers, trainers, odds or bet distribution. The file
  holds them, but this feature only sets up the board.
- Auto-marking star drivers/trainers or trends from ATG data — those are the
  user's judgement.
- Game types the app doesn't have (V65, DD, …): refused.

## Anti-goals

- An update must never remove or change the user's colors, emojis, top
  picks, star driver/trainer or trends.
- An update from a different round must never be applied to a marked table.
- Nothing from the file may break existing saves or share links.

## Decisions

### Where a fresh import lands — option 1 (chosen)

Approaches considered:

1. **As the game type's working copy (chosen).** Same as clicking the game
   type and setting it up by hand. Reuses the existing flow; the user saves
   when ready. If the currently open table has unsaved work, the existing
   "Byta till …?" confirmation is shown first.
2. Straight into a new named save. Nothing can be lost, but re-imports fill
   the saves list with near-duplicates.
3. Like an opened share link (in memory). Leaves the working copy alone, but
   share links are for viewing someone else's table and are the most fragile
   place to start a week's work.

The save dialog's suggested name, for an imported table, is built from the
file: `V86 9 dec Jägersro/Solvalla` (game type, date of the first race,
distinct track names in race order).

### Mapping a game file to a table

Input fields used (ATG `racinginfo` game format):

- `type` → game type. `V75`, `V86`, `GS75`, `V64`, `V5`, `V4` map to the
  templates with the same id (lowercased). Anything else is refused.
- `id` → stored on the table as `atgGameId` (see below).
- `races[]`, in order → columns. The race count must equal the template's
  column count, otherwise the file is refused.
- Per race:
  - `distance` (metres) → distance class, by nearest class:
    under 1900 → S, under 2400 → M, under 2900 → L, otherwise ST. (Swedish
    races are almost always 1640/2140/2640/3140; nearest-class keeps odd
    distances like 1609 or 2100 sensible.)
  - `startMethod`: `auto` → A, `volte` → V.
- Per start (`races[].starts[]`):
  - `number` → the row (start number N is row N, as today).
  - `distance` → handicap. Walk starts in number order; wherever the start
    distance increases from one horse to the next, put a handicap on the
    earlier horse's cell with `meters = nextDistance − raceDistance`
    (absolute, as the app's presets are) and `position: "below"`.
    Example (race 1 of `v86.json`): horses 1–4 at 2140, 5–9 at 2160 → horse
    4 gets `+20m`. A later step to 2180 would put `+40m` on the last 2160
    horse.
  - `scratched: true` → that cell is "Struken" (`cellDisabled`). *To verify*
    against a file that contains a scratched start; the sample has none.

Rows: the largest field in the round (12 in the sample), capped at
`MAX_ROWS` (15). In a race with a smaller field, the cells with no horse are
left empty (changed after first build, at the user's request: only scratched
horses are "Struken").

Column names stay `V86:1` … as today.

### Updating an open table

A toolbar button **"Uppdatera från ATG"** next to the rank import. The user
picks a newer file for the same round.

Refused, with a clear message and no changes, when:

- the table has an `atgGameId` and the file's `id` differs ("Filen gäller en
  annan omgång"), or
- the file's game type or race count doesn't match the table.

A table set up by hand (no `atgGameId`) can be updated if type and race count
match; the update then stores the file's id on it.

What an update changes (ATG wins — these are the organizer's facts):

- each race's distance and start method,
- handicaps: every handicap in the table is replaced with the ones derived
  from the file,
- "Struken": newly scratched starts are added. Existing "Struken" marks are
  never removed — a horse the user marked themselves stays marked.
- the row count: the round's largest field. An imported table already
  fits; a hand-made table being linked loses rows past it or gets missing
  ones back (changed after first build, when a hand-made 15-row table kept
  15 rows after an update).

What it never changes: colors, emojis, top picks, star driver/trainer,
trends, column names.

Afterwards a toast summarizes what changed, e.g.
`2 nya strukna (V86:3 nr 7, V86:5 nr 2) · 1 lopp ändrat till volt`, or
`Inga ändringar` if nothing did.

### Remembering the round

`TableState` gets an optional `atgGameId: string`. It is saved with the
table like every other field (no localStorage key changes). Share links
carry it as a new optional wire field `g`; the format stays `v: 1`, older
links simply lack it, and the frozen share-link fixtures must still pass
unchanged.

## Shape of the code (for the builder)

- `src/lib/atg.ts` — pure functions, unit-tested against a trimmed fixture
  derived from `v86.json` (only the fields used; no owner/breeder names):
  - `parseAtgGame(json: unknown)` → validated game or a Swedish error
    message.
  - `atgToTable(game)` → `{ template, state: TableState, suggestedName }`.
  - `applyAtgUpdate(state, game)` → `{ state, summary } | { error }`.
- Startup screen: an "Importera från ATG (.json)" button plus drop zone
  below the game-type grid, separated by "eller". Imports write the new
  state to the game type's working copy and open it.
- Toolbar: "Uppdatera från ATG" button that opens a file picker.
- File reading via `File.text()`; malformed JSON or an unrecognized shape
  gives a toast error and changes nothing.
- Applying an update (design call): `App` reads the live table from
  `snapshotRef`, runs `applyAtgUpdate`, writes the result to the open
  table's storage key and remounts the editor (`resetCount`), the same way
  loading a save works. No new channel into the editor's state is needed.
  For an opened share link (no storage key of its own) the result is passed
  as the new `initialSnapshot` instead.

## Left to the builder

- Exact copy, icons and button placement within the existing styles.
- Drag-and-drop details on the startup screen.
- Whether the update button also accepts drag-and-drop onto the table.

## Housekeeping

`v86.json` is untracked in the repo root and contains personal data (owner
and breeder names). It must not be committed; the user will untrack/ignore
it later. The test fixture is a trimmed copy without personal data.
