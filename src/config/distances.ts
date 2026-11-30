// ── Race distances ──────────────────────────────────────────────────────────
// The four Swedish trotting distance classes, shortest first. The order is
// what drives the step meter: S fills one bar, ST fills all four.

export type Distance = 'S' | 'M' | 'L' | 'ST';

export const DISTANCES: readonly Distance[] = ['S', 'M', 'L', 'ST'];

export const DISTANCE_INFO: Record<Distance, { name: string; meters: string }> = {
  S: { name: 'Sprint', meters: 'ca 1 640 m' },
  M: { name: 'Medel', meters: 'ca 2 140 m' },
  L: { name: 'Lång', meters: 'ca 2 640 m' },
  ST: { name: 'Stayer', meters: '3 140 m+' },
};

/** 1-based step of a distance (S = 1 … ST = 4), or 0 if unknown. */
export function distanceStep(d: string): number {
  return DISTANCES.indexOf(d as Distance) + 1;
}

/** "Medel · ca 2 140 m" — falls back to the raw value for unknown codes. */
export function describeDistance(d: string): string {
  const info = DISTANCE_INFO[d as Distance];
  return info ? `${info.name} · ${info.meters}` : d;
}

// Strength (in %) of the game-accent wash down a column. Sprint stays clean
// and each longer class gets visibly heavier. Uses the table's own theme
// color, so it never competes with the game type or the cell markings.
const TINT: Record<Distance, number> = { S: 0, M: 6, L: 12, ST: 20 };

export function distanceTint(d: string): number {
  return TINT[d as Distance] ?? 0;
}
