import { ALL_ATG_PARTS, toAtgParts, type AtgPart } from "./atg";

// Which parts of an ATG file the user last chose to import, kept between
// visits.
const PARTS_KEY = "tableforge:atgParts";

/** The parts last chosen in the dialog; all of them the first time. */
export function readAtgParts(): AtgPart[] {
  try {
    return toAtgParts(JSON.parse(localStorage.getItem(PARTS_KEY) ?? "null")) ?? ALL_ATG_PARTS;
  } catch {
    return ALL_ATG_PARTS;
  }
}

export function saveAtgParts(parts: AtgPart[]) {
  try {
    localStorage.setItem(PARTS_KEY, JSON.stringify(parts));
  } catch {
    /* only a convenience */
  }
}
