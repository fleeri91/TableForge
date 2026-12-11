# Rank Emoji Import Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Paste a tipster ranking per race and add one chosen emoji to the top half of each race's active starters.

**Architecture:** Pure helpers in `src/lib/rankImport.ts`; a new `RankEmojiImportDialog` rendered by `TableEditor` (like `RankImportDialog`); `importRankEmojis` in `useTableData`; App toolbar button + open state.

**Tech Stack:** React, TypeScript, Vitest (happy-dom), Bun.

**Spec:** `docs/superpowers/specs/2026-12-11-rank-emoji-import-design.md`

## Global Constraints

- UI copy in Swedish. Button label: "Importera rank".
- Count per race = ⌊active starters / 2⌋.
- No commits (user commits themselves).

## Review Focus

- Ranking containing a struken number → skipped, next number takes its place.
- Ranking with numbers above the row count / not in ATG starters → skipped.
- Duplicate numbers in a ranking → counted once.
- Ranking shorter than the count → all usable numbers used, no error.
- Cell already holding the emoji → not duplicated.

---

### Task 1: Parsing and picking

**Files:** Modify `src/lib/rankImport.ts`; Test `src/lib/rankImport.test.ts`

**Produces:**
- `parseRankNumbers(text: string): number[]`
- `pickRankedStarts(ranking: number[], active: number[]): number[]`

- [ ] Tests: the example text parses to `[8,2,4,10,9,5,12,1,6,3,7,11]`; duplicates dropped; 12 active → 6 picks `[8,2,4,10,9,5]`; active without 2 → 5 picks `[8,4,10,9,5]`; numbers not active skipped; short ranking returns what it has.
- [ ] Implement; run `bun run test src/lib/rankImport.test.ts` → PASS.

### Task 2: Applying to the table

**Files:** Modify `src/components/table/useTableData.ts`; Test `src/components/table/useTableData.test.tsx`

**Produces:** `importRankEmojis(emoji: string, imports: { raceId: string; startNumbers: number[] }[]): void`

- [ ] Tests: emoji added to rows N-1 of the race, existing emojis kept and sorted, no duplicate.
- [ ] Implement; run tests → PASS.

### Task 3: Dialog and wiring

**Files:** Create `src/components/RankEmojiImportDialog.tsx`, `src/components/RankEmojiImportDialog.test.tsx`; Modify `src/components/TableEditor.tsx`, `src/App.tsx`

- [ ] Dialog props: `open`, `onOpenChange`, `races: { id; name; active: number[] }[]`, `accentVars`, `onImport(emoji, imports)`.
- [ ] Test: pasting the example into race 1 with 12 active and pressing Importera calls `onImport("🐝", [{ raceId, startNumbers: [8,2,4,10,9,5] }])`.
- [ ] TableEditor computes `active` per column (1…rows, minus `hasNoHorse`, minus disabled cells); App adds button + state.
- [ ] Run `bun run test`, `bun run build`, lint → all pass.
