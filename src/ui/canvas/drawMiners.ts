/**
 * Draws the miner strip at the bottom of the canvas: one card per miner
 * (hashpower, what it is building on, a live "hash guess"), a pointer to
 * the block it is mining, and packets flying between miners when a block
 * is broadcast.
 */
import { minerColor, type Theme } from "../colors";
import type { Fx } from "../sim/controller";
import { MINER_STRIP_H, type ViewState } from "./drawChain";
import type { Frame } from "./frame";

export interface MinerAnim {
  hash: Map<number, { text: string; nextAt: number }>;
}

export function newMinerAnim(): MinerAnim {
  return { hash: new Map() };
}

const HEX = "0123456789abcdef";
function randomGuess(len: number): string {
  // Cosmetic only (not the engine RNG): first char never 0, so it reads as a miss.
  let s = HEX[1 + Math.floor(Math.random() * 15)];
  for (let i = 1; i < len; i++) s += HEX[Math.floor(Math.random() * 16)];
  return s;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function minerCardRects(n: number, W: number, H: number) {
  const top = H - MINER_STRIP_H + 30;
  const gap = 12;
  const w = Math.min(240, (W - 24 - gap * (n - 1)) / n);
  const total = w * n + gap * (n - 1);
  const x0 = (W - total) / 2;
  return Array.from({ length: n }, (_, i) => ({ x: x0 + i * (w + gap), y: top, w, h: 150 }));
}

export function drawMiners(
  ctx: CanvasRenderingContext2D,
  f: Frame,
  view: ViewState,
  anim: MinerAnim,
  theme: Theme,
  W: number,
  H: number,
  simNow: number,
  realNow: number,
  fx: Fx[],
  candidates: Map<number, number>,
): void {
  const stripTop = H - MINER_STRIP_H;
  ctx.fillStyle = theme.surface2;
  ctx.globalAlpha = 0.35;
  ctx.fillRect(0, stripTop, W, MINER_STRIP_H);
  ctx.globalAlpha = 1;
  ctx.font = "600 11px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillStyle = theme.muted;
  ctx.fillText(
    W > 760
      ? "⛏ MINERS — each one keeps guessing nonces until its block's hash starts with enough zeros"
      : "⛏ MINERS — guessing hashes",
    12,
    stripTop + 18,
  );

  const rects = minerCardRects(f.miners.length, W, H);
  const rectOf = new Map(f.miners.map((m, i) => [m.id, rects[i]]));
  const zeros = "0".repeat(Math.max(1, Math.floor(f.difficultyBits / 4)));

  // ---- pointers: miner → the block it is mining
  for (const m of f.miners) {
    const r = rectOf.get(m.id)!;
    const g = view.ghosts.get(m.id);
    if (!g) continue;
    const gx = Math.max(10, Math.min(W - 10, g.x));
    const gy = g.y + g.h / 2;
    ctx.strokeStyle = minerColor(m.id);
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = m.strategy === "withhold" ? 2.5 : 1.5;
    ctx.setLineDash([4, 5]);
    ctx.lineDashOffset = realNow / 50;
    ctx.beginPath();
    const sx = r.x + r.w / 2;
    ctx.moveTo(sx, r.y);
    ctx.bezierCurveTo(sx, r.y - 60, gx, gy + 60, gx, gy + 2);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.lineDashOffset = 0;
  ctx.globalAlpha = 1;

  // ---- cards
  for (const m of f.miners) {
    const r = rectOf.get(m.id)!;
    const color = minerColor(m.id);
    const secret = m.strategy === "withhold";
    const found = fx.find(
      (e): e is Extract<Fx, { kind: "found" }> =>
        e.kind === "found" && e.miner === m.id && realNow - e.realT < 1400,
    );

    ctx.fillStyle = theme.surface;
    roundRect(ctx, r.x, r.y, r.w, r.h, 12);
    ctx.fill();
    ctx.lineWidth = secret ? 2.5 : 1.2;
    ctx.strokeStyle = secret ? theme.secret : theme.border;
    ctx.stroke();

    if (found) {
      const k = 1 - (realNow - found.realT) / 1400;
      ctx.globalAlpha = k;
      ctx.lineWidth = 6;
      ctx.strokeStyle = found.secret ? theme.secret : theme.good;
      roundRect(ctx, r.x - 3, r.y - 3, r.w + 6, r.h + 6, 14);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    const L = r.x + 12;
    const R = r.x + r.w - 12;
    // header
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(L + 8, r.y + 20, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = theme.text;
    ctx.font = "700 13px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(m.address, L + 22, r.y + 25);
    ctx.font = "700 10px system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.fillStyle = secret ? theme.secret : m.share > 0.5 ? theme.gold : theme.muted;
    const wide = r.w >= 190;
    ctx.fillText(
      secret ? (wide ? "😈 HIDING BLOCKS" : "😈") : m.share > 0.5 ? (wide ? "⚠ MAJORITY" : "⚠") : wide ? "honest" : "",
      R,
      r.y + 25,
    );

    // hashpower bar
    ctx.textAlign = "left";
    ctx.font = "11px system-ui, sans-serif";
    ctx.fillStyle = theme.muted;
    ctx.fillText(`${Math.round(m.share * 100)}% of ${wide ? "all " : ""}hashpower`, L, r.y + 46);
    ctx.fillStyle = theme.surface2;
    roundRect(ctx, L, r.y + 52, R - L, 7, 4);
    ctx.fill();
    ctx.fillStyle = color;
    roundRect(ctx, L, r.y + 52, Math.max(4, (R - L) * m.share), 7, 4);
    ctx.fill();

    // what it is building on
    ctx.font = "12px system-ui, sans-serif";
    ctx.fillStyle = secret ? theme.secret : theme.text;
    ctx.fillText(`Mining #${m.buildingOnHeight + 1}${secret ? " (secret)" : ""}`, L, r.y + 80);
    ctx.fillStyle = theme.muted;
    ctx.font = "11px system-ui, sans-serif";
    const nTx = candidates.get(m.id) ?? 0;
    const compact = r.w < 190;
    ctx.fillText(
      compact ? `${nTx} tx + ${f.reward}` : `on top of #${m.buildingOnHeight} · ${nTx} tx + ${f.reward} reward`,
      L,
      r.y + 97,
    );

    // live hash guess
    let h = anim.hash.get(m.id);
    if (!h || realNow >= h.nextAt) {
      h = { text: randomGuess(6), nextAt: realNow + 22 / Math.max(0.03, m.share) };
      anim.hash.set(m.id, h);
    }
    ctx.font = "12px ui-monospace, Consolas, monospace";
    if (found) {
      ctx.fillStyle = found.secret ? theme.secret : theme.good;
      ctx.fillText(`FOUND ${found.blockId.slice(0, 6)}… ✓`, L, r.y + 120);
    } else if (m.strategy === "crash" || m.strategy === "silent") {
      ctx.fillStyle = theme.muted;
      ctx.fillText("offline", L, r.y + 120);
    } else {
      ctx.fillStyle = theme.muted;
      ctx.fillText(`hash ${h.text}… ✗`, L, r.y + 120);
    }
    ctx.font = "10px system-ui, sans-serif";
    ctx.fillStyle = theme.muted;
    ctx.fillText(
      found
        ? found.secret
          ? "kept secret"
          : "broadcasting…"
        : `needs ${zeros} at the start`,
      L,
      r.y + 138,
    );
  }

  // ---- packets in flight (block broadcasts)
  for (const e of fx) {
    if (e.kind !== "packet") continue;
    const p = (simNow - e.t0) / Math.max(0.001, e.t1 - e.t0);
    if (p < 0 || p > 1) continue;
    const a = rectOf.get(e.from);
    const b = rectOf.get(e.to);
    if (!a || !b) continue;
    const x1 = a.x + a.w / 2;
    const x2 = b.x + b.w / 2;
    const y = a.y;
    const cx = (x1 + x2) / 2;
    const cy = y - 34 - Math.abs(x2 - x1) * 0.08;
    const t = p;
    const px = (1 - t) * (1 - t) * x1 + 2 * (1 - t) * t * cx + t * t * x2;
    const py = (1 - t) * (1 - t) * y + 2 * (1 - t) * t * cy + t * t * y;
    ctx.fillStyle = e.secret ? theme.secret : minerColor(e.from);
    ctx.shadowColor = ctx.fillStyle;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(px, py, e.secret ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }
}
