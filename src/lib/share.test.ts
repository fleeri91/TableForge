import { describe, expect, it } from "vitest";
import { BLUE, GREEN, RED } from "../config/cellColors";
import { rankRaces } from "./ranking";
import { decodeShare, encodeShare, readShareToken } from "./share";

// A table touching every field the share format carries, including a color
// outside the palette (stored raw) and a flag emoji (multi-codepoint).
const SNAPSHOT = {
  columns: [
    { id: "c1", name: "V75:1", width: 120, distance: "S", startMethod: "A" },
    { id: "c2", name: "V75:2", width: 140, distance: "ST", startMethod: "V" },
  ],
  rows: [
    { id: "r1", height: 40 },
    { id: "r2", height: 40 },
    { id: "r3", height: 56 },
  ],
  cellColors: { "r1:c1": GREEN, "r2:c1": BLUE, "r3:c2": RED, "r1:c2": "#123456" },
  cellEmojis: { "r1:c1": ["🐝", "🇳🇴"], "r2:c2": ["🤖"] },
  cellDisabled: { "r3:c1": true },
  cellHandicaps: {
    "r2:c2": { meters: 20, position: "below" },
    "r3:c2": { meters: 40, position: "above" },
  },
  columnTopPicks: { c1: { "🐝": "r1" }, c2: { "🤖": "r2" } },
  cellTrends: { "r1:c1": "up", "r2:c1": "down" },
  cellElite: { "r2:c1": true },
  cellEliteTrainer: { "r1:c2": true },
  cellAtgScratched: {},
};

// SNAPSHOT as encoded when these tests were written. Links like these are
// already out in the wild: if a fixture stops decoding to SNAPSHOT, the
// format changed in a way that breaks them. Don't regenerate them to make
// a test pass — add a new version instead.
const LINK_DEFLATE =
  "zPY49TgNRDITv8tGOVvbLbiK54wygNKtXIEBCokH8pIlenZYqHdomN4CD7RGQs1Ea2zMee2bPjnDxSbDbDIhHYhzZboZw5MXEHeKWqoUtyPtk7xFbahXvxNibetOwruKV2GOdESvh2YsonRMmLDs3Xlb9sKaJ56t6ZJ6-fxDzdPidp8MfNe992ZyO1CaeEpXOcveSp4ugmLxeXDKLpfbt_DrL-XFYE77A05Hw1sTX1d4vYVP1kS6-uDzknLFr-wc";
const LINK_JSON =
  "jeyJ2IjoxLCJ0Ijoidjc1IiwiYyI6W1siVjc1OjEiLDEyMCwiUyIsIkEiXSxbIlY3NToyIiwxNDAsIlNUIiwiViJdXSwiciI6WzQwLDQwLDU2XSwiayI6eyIwLjAiOjMsIjEuMCI6MiwiMi4xIjowLCIwLjEiOiIjMTIzNDU2In0sImUiOnsiMC4wIjpbIvCfkJ0iLCLwn4ez8J-HtCJdLCIxLjEiOlsi8J-kliJdfSwiZCI6WyIyLjAiXSwiaCI6eyIxLjEiOlsyMCwxXSwiMi4xIjpbNDAsMF19LCJwIjp7IjAiOnsi8J-QnSI6MH0sIjEiOnsi8J-kliI6MX19LCJ1Ijp7IjAuMCI6MSwiMS4wIjowfSwicyI6WyIxLjAiXSwiYSI6WyIwLjEiXX0";

// Decoding mints fresh random ids; swap them back for SNAPSHOT's ids (by
// position) so the result can be compared to it directly.
function withFixtureIds(snapshot: Record<string, unknown>) {
  const cols = snapshot.columns as { id: string }[];
  const rows = snapshot.rows as { id: string }[];
  const ids = new Map<string, string>([
    ...cols.map((c, i) => [c.id, `c${i + 1}`] as const),
    ...rows.map((r, i) => [r.id, `r${i + 1}`] as const),
  ]);
  const swap = (s: string) =>
    s.split(":").map((p) => ids.get(p) ?? p).join(":");
  // Fresh ids are UUIDs, so no color, emoji or name can be mistaken for one.
  return JSON.parse(JSON.stringify(snapshot), (_k, v) => {
    if (typeof v === "string") return swap(v);
    if (v && typeof v === "object" && !Array.isArray(v))
      return Object.fromEntries(Object.entries(v).map(([kk, vv]) => [swap(kk), vv]));
    return v;
  });
}

describe("share links", () => {
  it("round-trips a table unchanged", async () => {
    const decoded = await decodeShare(await encodeShare("v75", SNAPSHOT));
    expect(decoded.templateId).toBe("v75");
    expect(withFixtureIds(decoded.snapshot)).toEqual(SNAPSHOT);
  });

  it("keeps which scratched horses an ATG file marked", async () => {
    const snapshot = { ...SNAPSHOT, cellAtgScratched: { "r3:c1": true } };
    const decoded = await decodeShare(await encodeShare("v75", snapshot));
    expect(withFixtureIds(decoded.snapshot)).toEqual(snapshot);
  });

  it("gives the same ranking after a round trip", async () => {
    const decoded = await decodeShare(await encodeShare("v75", SNAPSHOT));
    const strip = (snap: Record<string, unknown>) =>
      rankRaces(snap).map(({ id: _id, ...race }) => race);
    expect(strip(decoded.snapshot)).toEqual(strip(SNAPSHOT));
  });

  it("still decodes a previously sent deflated link", async () => {
    const decoded = await decodeShare(LINK_DEFLATE);
    expect(decoded.templateId).toBe("v75");
    expect(withFixtureIds(decoded.snapshot)).toEqual(SNAPSHOT);
  });

  it("still decodes a previously sent plain-JSON link", async () => {
    const decoded = await decodeShare(LINK_JSON);
    expect(withFixtureIds(decoded.snapshot)).toEqual(SNAPSHOT);
  });

  it("drops marks on rows or columns that no longer exist", async () => {
    const decoded = await decodeShare(
      await encodeShare("v75", {
        ...SNAPSHOT,
        cellColors: { "gone:c1": GREEN, "r1:c1": GREEN },
      }),
    );
    expect(Object.keys(decoded.snapshot.cellColors as object)).toHaveLength(1);
  });

  it("carries the round id through a share link", async () => {
    const decoded = await decodeShare(
      await encodeShare("v86", { ...SNAPSHOT, atgGameId: "V86_x" }),
    );
    expect(decoded.snapshot.atgGameId).toBe("V86_x");
  });

  it("carries each race's start numbers through a share link", async () => {
    const columns = SNAPSHOT.columns.map((c, i) =>
      i === 0 ? { ...c, starters: [1, 2] } : c,
    );
    const decoded = await decodeShare(
      await encodeShare("v75", { ...SNAPSHOT, columns }),
    );
    const cols = decoded.snapshot.columns as { starters?: number[] }[];
    expect(cols[0].starters).toEqual([1, 2]);
    expect("starters" in cols[1]).toBe(false);
  });

  it("keeps links short", async () => {
    expect((await encodeShare("v75", SNAPSHOT)).length).toBeLessThan(300);
  });

  it("rejects broken or unknown tokens", async () => {
    await expect(decodeShare("x" + LINK_JSON.slice(1))).rejects.toThrow();
    await expect(decodeShare("jbm90IGpzb24")).rejects.toThrow();
    await expect(decodeShare("zAAAA")).rejects.toThrow();
    const wrongVersion = "j" + btoa(JSON.stringify({ v: 2, t: "v75", c: [], r: [] }));
    await expect(decodeShare(wrongVersion)).rejects.toThrow("Unsupported");
  });

  it("reads the token from the URL fragment", () => {
    expect(readShareToken("#t=abc")).toBe("abc");
    expect(readShareToken("#s=123")).toBeNull();
    expect(readShareToken("")).toBeNull();
  });
});
