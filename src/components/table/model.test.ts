import { describe, expect, it } from "vitest";
import { hasNoHorse } from "./model";

describe("hasNoHorse", () => {
  it("is true for a start number missing from an ATG race", () => {
    expect(hasNoHorse({ starters: [1, 2, 3] }, 4)).toBe(true);
  });

  it("is false for a start number in the race", () => {
    expect(hasNoHorse({ starters: [1, 2, 3] }, 3)).toBe(false);
  });

  it("is false for races set up by hand", () => {
    expect(hasNoHorse({}, 12)).toBe(false);
  });
});
