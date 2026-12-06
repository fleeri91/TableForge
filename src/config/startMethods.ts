// ── Start methods ───────────────────────────────────────────────────────────
// Trotting races start either behind the start car (auto) or from a volte.

export type StartMethod = 'A' | 'V';

export const START_METHOD_INFO: Record<StartMethod, { name: string; full: string }> = {
  A: { name: 'Auto', full: 'Autostart' },
  V: { name: 'Volt', full: 'Voltstart' },
};

export function isStartMethod(m: unknown): m is StartMethod {
  return m === 'A' || m === 'V';
}

/** Full name for a start method code, or the raw code if unknown. */
export function startMethodName(m: string): string {
  return START_METHOD_INFO[m as StartMethod]?.full ?? m;
}
