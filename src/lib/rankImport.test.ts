// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { BLUE, GREEN, RED, YELLOW } from "../config/cellColors";
import { parseRankHtml, parseRankNumbers, pickRankedStarts } from "./rankImport";

// A start-list row as gratistravtips.se marks it up, trimmed to what the
// parser reads.
function start(nr: number | string, rank: string, scratched = false) {
  return `
    <tr>
      <td class="ay-td-name"><strong> ${nr} </strong>${
        scratched ? '<span class="ay-horse-scratched">Struken</span>' : ""
      } Häst</td>
      <td class="ay-td-rank ay-rank-${rank}">${rank.toUpperCase()}</td>
    </tr>`;
}

function pane(label: string, rows: string) {
  return `
    <div class="tab-pane">
      <div class="text-size-17"> ${label} </div>
      <table><tbody>${rows}</tbody></table>
    </div>`;
}

const card = (...panes: string[]) =>
  `<div class="tab-content">${panes.join("")}</div>`;

describe("parseRankHtml", () => {
  it("returns nothing for empty input or HTML without races", () => {
    expect(parseRankHtml("")).toEqual([]);
    expect(parseRankHtml("   ")).toEqual([]);
    expect(parseRankHtml("<p>hej</p>")).toEqual([]);
  });

  it("maps ranks A–D to green, blue, yellow, red", () => {
    const [race] = parseRankHtml(
      card(pane("V75-1", start(1, "a") + start(2, "b") + start(3, "c") + start(4, "d"))),
    );
    expect(race.starts.map((s) => [s.startNumber, s.rank, s.color])).toEqual([
      [1, "a", GREEN],
      [2, "b", BLUE],
      [3, "c", YELLOW],
      [4, "d", RED],
    ]);
  });

  it("reads every race on the card, numbered from its heading", () => {
    const races = parseRankHtml(
      card(pane("V75-3", start(1, "a")), pane("V75-4", start(1, "b"))),
    );
    expect(races.map((r) => [r.raceNumber, r.label])).toEqual([
      [3, "V75-3"],
      [4, "V75-4"],
    ]);
  });

  it("falls back to the pane's position without a usable heading", () => {
    const races = parseRankHtml(
      card(pane("", start(1, "a")), pane("Lopp", start(1, "a"))),
    );
    expect(races.map((r) => [r.raceNumber, r.label])).toEqual([
      [1, "Lopp 1"],
      [2, "Lopp"],
    ]);
  });

  it("sorts starts by number and keeps the last row for a repeated number", () => {
    const [race] = parseRankHtml(
      card(pane("V75-1", start(3, "c") + start(1, "a") + start(3, "d"))),
    );
    expect(race.starts.map((s) => [s.startNumber, s.rank])).toEqual([
      [1, "a"],
      [3, "d"],
    ]);
  });

  it("flags scratched horses", () => {
    const [race] = parseRankHtml(
      card(pane("V75-1", start(1, "a") + start(2, "b", true))),
    );
    expect(race.starts.map((s) => s.scratched)).toEqual([false, true]);
  });

  it("skips rows without a rank or a valid start number", () => {
    const [race] = parseRankHtml(
      card(
        pane(
          "V75-1",
          start(1, "a") +
            start("x", "b") +
            start(0, "b") +
            '<tr><td class="ay-td-name"><strong>5</strong></td><td class="ay-td-rank"></td></tr>',
        ),
      ),
    );
    expect(race.starts.map((s) => s.startNumber)).toEqual([1]);
  });

  it("skips races where no horse has a rank", () => {
    const races = parseRankHtml(
      card(pane("V75-1", "<tr><td>Inget</td></tr>"), pane("V75-2", start(1, "a"))),
    );
    expect(races.map((r) => r.raceNumber)).toEqual([2]);
  });
});

const RANKING = "A:\n\n8, 2\n\nB:\n\n4, 10, 9, 5, 12, 1\n\nC:\n\n6, 3, 7, 11";
const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

describe("parseRankNumbers", () => {
  it("reads every number in order, ignoring tier letters", () => {
    expect(parseRankNumbers(RANKING)).toEqual([8, 2, 4, 10, 9, 5, 12, 1, 6, 3, 7, 11]);
  });

  it("counts a repeated number once and ignores empty input", () => {
    expect(parseRankNumbers("3, 1, 3, 2")).toEqual([3, 1, 2]);
    expect(parseRankNumbers("  ")).toEqual([]);
  });
});

describe("pickRankedStarts", () => {
  const ranking = parseRankNumbers(RANKING);

  it("picks half of the highest number in the ranking", () => {
    expect(pickRankedStarts(ranking, [], 15)).toEqual([8, 2, 4, 10, 9, 5]);
    expect(pickRankedStarts([11, 1, 2, 3, 4, 5, 6], [], 15)).toEqual([11, 1, 2, 3, 4]);
    expect(pickRankedStarts(range(11), [], 15)).toEqual([1, 2, 3, 4, 5]);
  });

  it("takes scratched horses off the count and skips them in the ranking", () => {
    expect(pickRankedStarts(ranking, [2], 15)).toEqual([8, 4, 10, 9, 5]);
  });

  it("ignores scratched horses above the ranking's highest number", () => {
    expect(pickRankedStarts(range(10), [13], 15)).toEqual([1, 2, 3, 4, 5]);
  });

  it("skips numbers without a row but still counts from the highest", () => {
    expect(pickRankedStarts([14, 1, 2, 3, 4, 5, 6, 7], [], 12)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("returns nothing for an empty ranking", () => {
    expect(pickRankedStarts([], [], 15)).toEqual([]);
  });
});
