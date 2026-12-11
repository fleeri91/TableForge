# Rank emoji import — design

## Intent

Tipsters publish a ranking per race as plain text, e.g.

```
A:
8, 2
B:
4, 10, 9, 5, 12, 1
C:
6, 3, 7, 11
```

The user wants to paste such a ranking for each race and have one chosen
tipster emoji placed on the top half of that ranking, so it feeds the
existing per-emoji scoring in `src/lib/ranking.ts`.

## Goals

- A "Importera rank" button next to "Importera färger" opens a modal.
- The modal has one emoji picker (from `CELL_EMOJIS`) for the whole import,
  and one textarea per race (column).
- Per race, the chosen emoji is added to the first ⌊(highest ranked number −
  scratched up to it) / 2⌋ horses of the pasted ranking.

## Non-goals

- Tier letters (A, B, C, D…) carry no meaning; only the number order matters.
- No colors, top picks or scratching are set by this import.
- No multi-race single paste.

## Rules

- **Parsing:** every whole number in order of appearance; letters, colons
  and line breaks ignored; a repeated number counts once.
- **Scratched:** start numbers whose cell is disabled (struken), or that
  have no horse in an ATG race.
- **Count:** ⌊(highest number in the ranking − scratched numbers ≤ it) / 2⌋.
  Highest 12 → 6; highest 11 → 5; highest 12 with one struken → 5.
- **Selection:** walk the ranking in order, skipping scratched numbers and
  numbers without a row, until the count is reached.
- **Apply:** add the emoji to each selected cell (no duplicates); other
  emojis and cells are untouched. Races with an empty textarea are skipped.

## Approaches

1. **Separate dialog (chosen):** mirrors the existing color import pattern;
   keeps the two formats apart.
2. Extend the color import dialog: mixes unrelated formats in one place.
3. Multi-race single paste: the source text has no race headings.

## Builder's calls

- Pure helpers in `src/lib/rankImport.ts`: `parseRankNumbers`,
  `pickRankedStarts`.
- New `RankEmojiImportDialog` component; `importRankEmojis` in
  `useTableData`; App owns the open state as for the color import.
