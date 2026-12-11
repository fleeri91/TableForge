import { BLUE, GREEN, RED, YELLOW } from "../config/cellColors";

// ── Rank import ─────────────────────────────────────────────────────────────
// Parses start lists copied as HTML from gratistravtips.se into a cell color
// per start number. Each horse's rank cell carries an `ay-rank-a`…`ay-rank-d`
// class, which maps onto the palette below.
//
// The paste is the whole `<div class="tab-content">` (or anything containing
// its `tab-pane`s): one race per pane, so a full card is imported at once.

export const RANK_COLORS: Record<string, string> = {
  a: GREEN,
  b: BLUE,
  c: YELLOW,
  d: RED,
};

export interface ImportedStart {
  startNumber: number;
  rank: string; // "a" | "b" | "c" | "d"
  color: string;
  scratched: boolean;
}

export interface ImportedRace {
  // 1-based race number within the card ("V75-3" → 3).
  raceNumber: number;
  label: string;
  starts: ImportedStart[];
}

function parseStarts(root: ParentNode): ImportedStart[] {
  const byNumber = new Map<number, ImportedStart>();
  for (const tr of root.querySelectorAll("tr")) {
    const rankCell = tr.querySelector("td.ay-td-rank");
    const rank = rankCell
      ? /\bay-rank-([a-d])\b/i.exec(rankCell.className)?.[1]?.toLowerCase()
      : undefined;
    if (!rank) continue;

    const numberText = tr.querySelector("td.ay-td-name strong")?.textContent;
    const startNumber = Number.parseInt(numberText?.trim() ?? "", 10);
    if (!Number.isFinite(startNumber) || startNumber < 1) continue;

    byNumber.set(startNumber, {
      startNumber,
      rank,
      color: RANK_COLORS[rank],
      scratched: tr.querySelector(".ay-horse-scratched") !== null,
    });
  }
  return [...byNumber.values()].sort((a, b) => a.startNumber - b.startNumber);
}

export function parseRankHtml(html: string): ImportedRace[] {
  if (html.trim() === "") return [];

  const doc = new DOMParser().parseFromString(html, "text/html");
  const panes = [...doc.querySelectorAll(".tab-pane, [role=tabpanel]")];

  const races: ImportedRace[] = [];
  panes.forEach((pane, i) => {
    const starts = parseStarts(pane);
    if (starts.length === 0) return;
    // The heading reads e.g. "V75-3"; fall back to the pane's position.
    const label =
      pane.querySelector(".text-size-17")?.textContent?.trim() ?? "";
    const n = Number.parseInt(/(\d+)\s*$/.exec(label)?.[1] ?? "", 10);
    races.push({
      raceNumber: Number.isFinite(n) && n >= 1 ? n : i + 1,
      label: label || `Lopp ${i + 1}`,
      starts,
    });
  });
  return races;
}

// ── Rank emoji import ───────────────────────────────────────────────────────
// A tipster's ranking pasted as plain text ("A: 8, 2  B: 4, 10, …"). Tier
// letters carry no meaning: only the order of the start numbers does.

// Every whole number in the text, in order; a repeated number counts once.
export function parseRankNumbers(text: string): number[] {
  const seen = new Set<number>();
  for (const m of text.matchAll(/\d+/g)) {
    const n = Number.parseInt(m[0], 10);
    if (n >= 1) seen.add(n);
  }
  return [...seen];
}

// Half (rounded down) of the field the ranking covers: its highest number,
// less the scratched horses up to that number. Picks are taken in ranking
// order, skipping scratched numbers and numbers without a row, so the next
// one takes their place.
export function pickRankedStarts(
  ranking: number[],
  scratched: number[],
  rowCount: number,
): number[] {
  if (ranking.length === 0) return [];
  const highest = Math.max(...ranking);
  const out = new Set(scratched);
  const field = highest - [...out].filter((n) => n <= highest).length;
  const count = Math.max(0, Math.floor(field / 2));
  return ranking.filter((n) => !out.has(n) && n <= rowCount).slice(0, count);
}
