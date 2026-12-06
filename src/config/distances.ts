// ── Race distances ──────────────────────────────────────────────────────────
// The four Swedish trotting distance classes, shortest first. The order is
// what drives the step meter: S fills one bar, ST fills all four.

export type Distance = 'S' | 'M' | 'L' | 'ST';

export const DISTANCES: readonly Distance[] = ['S', 'M', 'L', 'ST'];

export const DISTANCE_INFO: Record<Distance, { name: string; meters: string }> = {
  S: { name: 'Sprint', meters: '1 640 m' },
  M: { name: 'Medel', meters: '2 140 m' },
  L: { name: 'Lång', meters: '2 640 m' },
  ST: { name: 'Stayer', meters: '3 140 m' },
};

export function isDistance(d: unknown): d is Distance {
  return DISTANCES.includes(d as Distance);
}

/** 1-based step of a distance (S = 1 … ST = 4), or 0 if unknown. */
export function distanceStep(d: string): number {
  return DISTANCES.indexOf(d as Distance) + 1;
}

/** "Medel · ca 2 140 m" — falls back to the raw value for unknown codes. */
export function describeDistance(d: string): string {
  const info = DISTANCE_INFO[d as Distance];
  return info ? `${info.name} · ${info.meters}` : d;
}
