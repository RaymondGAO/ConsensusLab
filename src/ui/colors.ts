/**
 * Monochrome identity: ink, paper, greys, and one signal red that is
 * reserved for the attacker / secret chain / reversal.
 *
 * Miners are told apart by a mark (■ □ ▲ ◆) and a grey step, not by hue.
 */

/** Glyph per miner id. M3 (the attacker in this scenario) is the red ◆. */
export const MINER_MARKS = ["■", "□", "▲", "◆"];

export function minerMark(id: number): string {
  return MINER_MARKS[((id % MINER_MARKS.length) + MINER_MARKS.length) % MINER_MARKS.length];
}

/** CSS colour for DOM use (follows the theme through custom properties). */
export function minerColor(id: number): string {
  return `var(--m${((id % 4) + 4) % 4})`;
}

/** "miner-3" → 3; anything else → null. */
export function minerIdOf(address: string): number | null {
  const m = /^miner-(\d+)$/.exec(address);
  return m ? Number(m[1]) : null;
}

export function shortHash(h: string, head = 6, tail = 4): string {
  return h.length <= head + tail + 1 ? h : `${h.slice(0, head)}…${h.slice(-tail)}`;
}

/** Canvas theme, resolved from CSS custom properties (light and dark). */
export interface Theme {
  paper: string;
  paper2: string;
  card: string;
  cardFinal: string;
  shadow: string;
  ink: string;
  ink2: string;
  ink3: string;
  green: string;
  red: string;
  miners: string[];
  dark: boolean;
}

export function readTheme(el: Element): Theme {
  const s = getComputedStyle(el);
  const v = (name: string, fallback: string) => s.getPropertyValue(name).trim() || fallback;
  const dark = v("--is-dark", "0") === "1";
  const paper = v("--paper", dark ? "#1c1c1e" : "#f2f2f7");
  return {
    paper,
    paper2: v("--paper-2", dark ? "#242426" : "#e5e5ea"),
    card: v("--surface-solid", dark ? "#2c2c2e" : "#ffffff"),
    cardFinal: dark ? "#3a3a3c" : "#1d1d1f",
    shadow: dark ? "#0c0c0e" : "#d1d1d6",
    ink: v("--ink", dark ? "#f5f5f7" : "#1d1d1f"),
    ink2: v("--ink-2", dark ? "#a1a1a6" : "#6e6e73"),
    ink3: v("--ink-3", dark ? "#636366" : "#aeaeb2"),
    green: v("--green", dark ? "#30d158" : "#248a3d"),
    red: v("--red", dark ? "#ff453a" : "#ff3b30"),
    miners: [0, 1, 2, 3].map((i) => v(`--m${i}`, dark ? "#f5f5f7" : "#1d1d1f")),
    dark,
  };
}

export function themeMiner(theme: Theme, id: number): string {
  return theme.miners[((id % 4) + 4) % 4];
}

/** Draw a miner's mark (■ □ ▲ ◆) centred on (x, y). */
export function drawMark(
  ctx: CanvasRenderingContext2D,
  id: number,
  x: number,
  y: number,
  size: number,
  theme: Theme,
): void {
  const c = themeMiner(theme, id);
  const h = size / 2;
  ctx.save();
  ctx.fillStyle = c;
  ctx.strokeStyle = c;
  ctx.lineWidth = Math.max(1.5, size / 6);
  ctx.beginPath();
  switch (((id % 4) + 4) % 4) {
    case 0:
      ctx.fillRect(x - h, y - h, size, size);
      break;
    case 1:
      ctx.strokeRect(x - h + ctx.lineWidth / 2, y - h + ctx.lineWidth / 2, size - ctx.lineWidth, size - ctx.lineWidth);
      break;
    case 2:
      ctx.moveTo(x, y - h);
      ctx.lineTo(x + h, y + h);
      ctx.lineTo(x - h, y + h);
      ctx.closePath();
      ctx.fill();
      break;
    default:
      ctx.moveTo(x, y - h);
      ctx.lineTo(x + h, y);
      ctx.lineTo(x, y + h);
      ctx.lineTo(x - h, y);
      ctx.closePath();
      ctx.fill();
  }
  ctx.restore();
}
