/**
 * Miner strip at the bottom of the canvas: one card per miner (mark,
 * hashpower cells, what it is building on, a live hash guess), a pointer
 * to the block it is mining, and packets flying between miners when a
 * block is broadcast. Cubes and packets go to WebGL when it is available.
 */
import { drawMark, themeMiner, type Theme } from "../colors";
import type { Fx } from "../sim/controller";
import { MINER_STRIP_H, MONO, DISPLAY, type Layers, type ViewState } from "./drawChain";
import type { Frame } from "./frame";

export interface MinerCube {
  id: number;
  x: number;
  y: number;
  size: number;
  /** Spin speed factor (share of hashpower). */
  share: number;
  secret: boolean;
  offline: boolean;
  /** 0..1 flash after finding a block. */
  flash: number;
}

export interface Packet {
  x: number;
  y: number;
  secret: boolean;
  from: number;
}

export interface MinerAnim {
  hash: Map<number, { text: string; nextAt: number }>;
  cubes: MinerCube[];
  packets: Packet[];
}

export function newMinerAnim(): MinerAnim {
  return { hash: new Map(), cubes: [], packets: [] };
}

const HEX = "0123456789abcdef";
function randomGuess(len: number): string {
  // Cosmetic only (not the engine RNG): first char never 0, so it reads as a miss.
  let s = HEX[1 + Math.floor(Math.random() * 15)];
  for (let i = 1; i < len; i++) s += HEX[Math.floor(Math.random() * 16)];
  return s;
}

export function minerCardRects(n: number, W: number, H: number) {
  const top = H - MINER_STRIP_H + 30;
  const gap = 14;
  const w = Math.min(256, (W - 28 - gap * (n - 1)) / n);
  const total = w * n + gap * (n - 1);
  const x0 = (W - total) / 2;
  return Array.from({ length: n }, (_, i) => ({ x: x0 + i * (w + gap), y: top, w, h: 124 }));
}

export function drawMiners(
  L: Layers,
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
  const { bg, fg } = L;
  const stripTop = H - MINER_STRIP_H;
  bg.strokeStyle = theme.ink;
  bg.lineWidth = 2;
  bg.beginPath();
  bg.moveTo(0, stripTop + 1);
  bg.lineTo(W, stripTop + 1);
  bg.stroke();
  fg.font = `600 12px ${MONO}`;
  fg.textAlign = "left";
  fg.fillStyle = theme.ink;
  fg.fillText(
    W > 760 ? "■ Miners — racing to find a SHA-256 hash starting with 00…" : "■ Miners",
    12,
    stripTop + 20,
  );

  const rects = minerCardRects(f.miners.length, W, H);
  const rectOf = new Map(f.miners.map((m, i) => [m.id, rects[i]]));
  const zeros = "0".repeat(Math.max(1, Math.floor(f.difficultyBits / 4)));

  // ---- pointers: miner → the block it is mining (orthogonal, dashed)
  for (const m of f.miners) {
    const r = rectOf.get(m.id)!;
    const g = view.ghosts.get(m.id);
    if (!g) continue;
    const gx = Math.max(10, Math.min(W - 10, g.x));
    const gy = g.y + g.h / 2;
    const sx = r.x + r.w / 2;
    const midY = stripTop - 14 - (m.id % 4) * 6;
    bg.strokeStyle = m.strategy === "withhold" ? theme.red : theme.ink;
    bg.globalAlpha = m.strategy === "withhold" ? 0.9 : 0.35;
    bg.lineWidth = 1;
    bg.setLineDash([2, 4]);
    bg.lineDashOffset = realNow / 50;
    bg.beginPath();
    bg.moveTo(sx, r.y);
    bg.lineTo(sx, midY);
    bg.lineTo(gx, midY);
    bg.lineTo(gx, gy + 2);
    bg.stroke();
  }
  bg.setLineDash([]);
  bg.lineDashOffset = 0;
  bg.globalAlpha = 1;

  // ---- cards
  anim.cubes = [];
  for (const m of f.miners) {
    const r = rectOf.get(m.id)!;
    const secret = m.strategy === "withhold";
    const offline = m.strategy === "crash" || m.strategy === "silent";
    const found = fx.find(
      (e): e is Extract<Fx, { kind: "found" }> => e.kind === "found" && e.miner === m.id && realNow - e.realT < 1400,
    );
    const flash = found ? 1 - (realNow - found.realT) / 1400 : 0;

    // body: elevated macOS card; honest miners flash green, attacker M3 bursts with red glow & pulse
    const foundAttacker = Boolean(found && (m.id === 3 || found.secret));
    const foundHonest = Boolean(found && !foundAttacker);
    const pulse = Math.pow(flash, 0.85);

    bg.fillStyle = theme.shadow;
    bg.fillRect(r.x + 4, r.y + 4, r.w, r.h);

    bg.save();
    if (foundAttacker && flash > 0.01) {
      bg.shadowColor = theme.red;
      bg.shadowBlur = (found?.secret ? 24 : 18) * pulse;
    } else if (foundHonest && flash > 0.01) {
      bg.shadowColor = theme.green;
      bg.shadowBlur = 12 * pulse;
    }
    bg.fillStyle = foundHonest ? theme.cardFinal : theme.card;
    bg.fillRect(r.x, r.y, r.w, r.h);
    bg.restore();

    // Translucent red inner highlight tint for attacker block-found flash
    if (foundAttacker && flash > 0.01) {
      bg.save();
      bg.fillStyle = theme.red;
      bg.globalAlpha = (theme.dark ? 0.26 : 0.16) * pulse;
      bg.fillRect(r.x, r.y, r.w, r.h);
      bg.restore();

      // Expanding red pulse outline radiating cleanly outward from Miner 3's card
      const expand = (1 - flash) * (found?.secret ? 16 : 12);
      bg.save();
      bg.strokeStyle = theme.red;
      bg.globalAlpha = pulse * (found?.secret ? 0.7 : 0.55);
      bg.lineWidth = 2 * pulse + 0.6;
      bg.strokeRect(r.x - expand, r.y - expand, r.w + expand * 2, r.h + expand * 2);
      bg.restore();
    }

    bg.strokeStyle = foundAttacker || secret ? theme.red : foundHonest ? theme.green : theme.dark ? "#787882" : theme.ink;
    bg.lineWidth = foundAttacker ? 3 : foundHonest || secret ? 2.5 : theme.dark ? 2.2 : 1.8;
    bg.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
    const ink = foundHonest && !theme.dark ? theme.paper : theme.ink;
    const sub = foundHonest && !theme.dark ? theme.paper : theme.ink2;

    const Lx = r.x + 12;
    const R = r.x + r.w - 12;
    // header
    if (foundHonest) {
      fg.fillStyle = theme.paper;
      fg.fillRect(Lx, r.y + 12, 10, 10);
    } else {
      drawMark(fg, m.id, Lx + 5, r.y + 17, 10, theme);
    }
    fg.fillStyle = ink;
    fg.font = `700 16px ${DISPLAY}`;
    fg.textAlign = "left";
    fg.fillText(`Miner ${m.id}`, Lx + 18, r.y + 23);

    const cubeSize = 19;
    anim.cubes.push({
      id: m.id,
      x: R - cubeSize / 2,
      y: r.y + 17,
      size: cubeSize,
      share: m.share,
      secret,
      offline,
      flash,
    });
    if (!L.gl) {
      bg.save();
      bg.translate(R - cubeSize / 2, r.y + 17);
      bg.rotate(offline ? 0 : (realNow / 1000) * (0.6 + m.share * 6));
      bg.strokeStyle = secret ? theme.red : ink;
      bg.lineWidth = 1.5;
      bg.strokeRect(-7, -7, 14, 14);
      bg.restore();
    }

    // role & hashpower percentage (13.5px+)
    fg.font = `600 13.5px ${MONO}`;
    fg.fillStyle = secret ? theme.red : ink;
    const role = secret ? "◆ Hiding" : m.share > 0.5 ? "▲ Majority" : "Honest";
    fg.fillText(role, Lx, r.y + 42);

    // hashpower bar (20 cells = 100%)
    const cells = 20;
    const filled = Math.max(1, Math.round(m.share * cells));
    const cw = (R - Lx - (cells - 1) * 2) / cells;
    for (let i = 0; i < cells; i++) {
      const cx = Lx + i * (cw + 2);
      if (i < filled) {
        fg.fillStyle = secret ? theme.red : themeMiner(theme, m.id) === theme.ink ? ink : themeMiner(theme, m.id);
        if (foundHonest && !theme.dark) fg.fillStyle = theme.paper;
        fg.fillRect(cx, r.y + 51, cw, 8);
      } else {
        fg.strokeStyle = sub;
        fg.lineWidth = 1;
        fg.strokeRect(cx + 0.5, r.y + 51.5, cw - 1, 7);
      }
    }
    fg.font = `600 13.5px ${MONO}`;
    fg.fillStyle = sub;
    fg.textAlign = "right";
    fg.fillText(`${Math.round(m.share * 100)}%`, R, r.y + 42);
    fg.textAlign = "left";

    // target block height
    void candidates;
    void zeros;
    fg.font = `600 13.5px ${MONO}`;
    fg.fillStyle = secret ? theme.red : ink;
    fg.fillText(`Mining #${String(m.buildingOnHeight + 1).padStart(3, "0")}${secret ? " · Secret" : ""}`, Lx, r.y + 79);

    // live hash guess
    let h = anim.hash.get(m.id);
    if (!h || realNow >= h.nextAt) {
      h = { text: randomGuess(6), nextAt: realNow + 22 / Math.max(0.03, m.share) };
      anim.hash.set(m.id, h);
    }
    fg.font = `600 13.5px ${MONO}`;
    if (found) {
      fg.fillStyle = foundAttacker ? theme.red : theme.green;
      fg.fillText(`Found ${found.blockId.slice(0, 6)} ✓`, Lx, r.y + 100);
      fg.font = `500 12.5px ${MONO}`;
      fg.fillStyle = sub;
      fg.fillText(found.secret ? "Kept secret" : "Broadcasting…", Lx, r.y + 117);
    } else if (offline) {
      fg.fillStyle = sub;
      fg.fillText("Offline", Lx, r.y + 100);
    } else {
      fg.fillStyle = ink;
      fg.fillText(`${h.text}… ✕`, Lx, r.y + 100);
    }
  }

  // ---- packets in flight (block broadcasts)
  anim.packets = [];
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
    const cy = y - 30 - Math.abs(x2 - x1) * 0.08;
    const t = p;
    const px = (1 - t) * (1 - t) * x1 + 2 * (1 - t) * t * cx + t * t * x2;
    const py = (1 - t) * (1 - t) * y + 2 * (1 - t) * t * cy + t * t * y;
    anim.packets.push({ x: px, y: py, secret: e.secret, from: e.from });
    if (!L.gl) {
      fg.fillStyle = e.secret ? theme.red : theme.ink;
      fg.fillRect(px - 4, py - 4, 8, 8);
    }
  }
}
