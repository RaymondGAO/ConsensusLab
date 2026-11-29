/** One colour per miner, shared by canvas blocks, miner cards and wallets. */
const MINER_COLORS = ["#3b82f6", "#14b8a6", "#a855f7", "#ef4444", "#f59e0b", "#ec4899"];

export function minerColor(id: number): string {
  return MINER_COLORS[((id % MINER_COLORS.length) + MINER_COLORS.length) % MINER_COLORS.length];
}

/** "miner-3" → 3; anything else → null. */
export function minerIdOf(address: string): number | null {
  const m = /^miner-(\d+)$/.exec(address);
  return m ? Number(m[1]) : null;
}

export function accountColor(address: string): string | null {
  const id = minerIdOf(address);
  return id === null ? null : minerColor(id);
}

export function shortHash(h: string, head = 6, tail = 4): string {
  return h.length <= head + tail + 1 ? h : `${h.slice(0, head)}…${h.slice(-tail)}`;
}

/** Canvas theme read from CSS custom properties (so light/dark both work). */
export interface Theme {
  bg: string;
  surface: string;
  surface2: string;
  border: string;
  text: string;
  muted: string;
  gold: string;
  good: string;
  bad: string;
  secret: string;
}

export function readTheme(el: Element): Theme {
  const s = getComputedStyle(el);
  const v = (name: string, fallback: string) => s.getPropertyValue(name).trim() || fallback;
  return {
    bg: v("--canvas-bg", "#0f172a"),
    surface: v("--surface", "#1e293b"),
    surface2: v("--surface-2", "#273449"),
    border: v("--border", "#334155"),
    text: v("--text", "#e2e8f0"),
    muted: v("--muted", "#94a3b8"),
    gold: v("--gold", "#f59e0b"),
    good: v("--good", "#22c55e"),
    bad: v("--bad", "#ef4444"),
    secret: v("--secret", "#ef4444"),
  };
}
