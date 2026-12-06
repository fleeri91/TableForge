// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { BLUE, GREEN, RED, YELLOW } from "../config/cellColors";
import { parseRankHtml } from "./rankImport";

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
