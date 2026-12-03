/**
 * Miner strip at the bottom of the canvas: one card per miner (mark,
 * hashpower cells, what it is building on, a live hash preview and latest
 * engine hash), a pointer to the block it is mining, and radial block bursts
 * expanding outward from the winning miner card when a block is broadcast.
 * Cubes and burst blocks go to WebGL when it is available.
 */
import { drawMark, type Theme } from "../colors";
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
  size: number;
  alpha: number;
  rot: number;
  color: "ink" | "green" | "red";
}

export interface HashTipHit {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MinerAnim {
  hash: Map<number, { text: string; nextAt: number }>;
  cubes: MinerCube[];
  packets: Packet[];
  hashTips: HashTipHit[];
}

export function newMinerAnim(): MinerAnim {
  return { hash: new Map(), cubes: [], packets: [], hashTips: [] };
}

const BURST_MS = 820;

// Decorative guesses never consume the seeded simulation RNG.
function animationHash(): string {
  return Array.from({ length: 6 }, () => Math.floor(Math.random() * 16).toString(16)).join("");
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
): void {
  const { bg, fg } = L;
  const stripTop = H - MINER_STRIP_H;
  bg.strokeStyle = theme.ink;
  bg.lineWidth = 2;
  bg.beginPath();
  bg.moveTo(0, stripTop + 1);
  bg.lineTo(W, stripTop + 1);
  bg.stroke();
  fg.font = `600 13.5px ${MONO}`;
  fg.textAlign = "left";
  fg.fillStyle = theme.ink;
  fg.fillText(W > 520 ? "■ Miners — SHA-256" : "■ Miners", 12, stripTop + 20);

  const rects = minerCardRects(f.miners.length, W, H);
  const rectOf = new Map(f.miners.map((m, i) => [m.id, rects[i]]));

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
  anim.hashTips = [];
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

    bg.strokeStyle = foundAttacker || secret ? theme.red : foundHonest ? theme.green : theme.dark ? "#a6a29a" : theme.ink;
    bg.lineWidth = foundAttacker ? 3 : foundHonest || secret ? 2.5 : 2;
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
    fg.font = `700 17px ${DISPLAY}`;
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

    // role & hashpower percentage (14.5px+ for crisp readability after canvas scaling)
    fg.font = `600 14.5px ${MONO}`;
    fg.fillStyle = secret ? theme.red : ink;
    const role = secret ? "◆ Hiding" : m.share > 0.5 ? "▲ Majority" : "Honest";
    fg.fillText(role, Lx, r.y + 42);

    // hashpower bar (20 cells = 100%): unified ink across honest miners 0-2, red for attacker/secret
    const cells = 20;
    const filled = Math.max(1, Math.round(m.share * cells));
    const cw = (R - Lx - (cells - 1) * 2) / cells;
    for (let i = 0; i < cells; i++) {
      const cx = Lx + i * (cw + 2);
      if (i < filled) {
        fg.fillStyle = secret || m.id === 3 ? theme.red : foundHonest && !theme.dark ? theme.paper : ink;
        fg.fillRect(cx, r.y + 51, cw, 8);
      } else {
        fg.strokeStyle = sub;
        fg.lineWidth = 1;
        fg.strokeRect(cx + 0.5, r.y + 51.5, cw - 1, 7);
      }
    }
    fg.font = `600 14.5px ${MONO}`;
    fg.fillStyle = sub;
    fg.textAlign = "right";
    fg.fillText(`${Math.round(m.share * 100)}%`, R, r.y + 42);
    fg.textAlign = "left";

    // target block height
    fg.font = `600 14.5px ${MONO}`;
    fg.fillStyle = secret ? theme.red : ink;
    fg.fillText(`Mining #${String(m.buildingOnHeight + 1).padStart(3, "0")}${secret ? " · Secret" : ""}`, Lx, r.y + 80);

    // Keep the visual mining rhythm separate from the latest real engine attempt.
    let guess = anim.hash.get(m.id);
    if (!guess || realNow >= guess.nextAt) {
      guess = { text: animationHash(), nextAt: realNow + 22 / Math.max(0.03, m.share) };
      anim.hash.set(m.id, guess);
    }
    fg.font = `600 14.5px ${MONO}`;
    if (found) {
      fg.fillStyle = foundAttacker ? theme.red : theme.green;
      fg.fillText(`Found ${found.blockId.slice(0, 6)} ✓`, Lx, r.y + 101);
      fg.font = `500 13.5px ${MONO}`;
      fg.fillStyle = sub;
      fg.fillText(found.secret ? "Kept secret" : "Broadcasting…", Lx, r.y + 118);
    } else if (offline) {
      fg.fillStyle = sub;
      fg.fillText("Offline", Lx, r.y + 100);
    } else {
      const guessText = `${guess.text}…`;
      fg.fillStyle = ink;
      fg.fillText(guessText, Lx, r.y + 100);
      const gw = fg.measureText(guessText).width;
      fg.save();
      fg.strokeStyle = sub;
      fg.lineWidth = 1;
      fg.setLineDash([3, 2]);
      fg.beginPath();
      fg.moveTo(Lx, r.y + 103.5);
      fg.lineTo(Lx + gw, r.y + 103.5);
      fg.stroke();
      fg.restore();
      anim.hashTips.push({ id: m.id, x: Lx - 2, y: r.y + 85, w: gw + 6, h: 21 });

      fg.font = `500 13.5px ${MONO}`;
      fg.fillStyle = sub;
      fg.fillText(m.lastHash ? `Hash: ${m.lastHash.slice(0, 6)}…` : "Hash: —", Lx, r.y + 118);
    }
  }

  // ---- radial block bursts radiating outward from the winning miner card center
  void simNow;
  anim.packets = [];
  for (const e of fx) {
    if (e.kind !== "burst") continue;
    const age = realNow - e.realT;
    if (age < 0 || age > BURST_MS) continue;
    const r = rectOf.get(e.miner);
    if (!r) continue;
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    const u = age / BURST_MS;
    const ease = 1 - Math.pow(1 - u, 3);
    const alpha = u < 0.12 ? u / 0.12 : Math.max(0, 1 - Math.pow((u - 0.12) / 0.88, 1.5));
    const count = e.secret ? 10 : 8;
    const rx = r.w * 0.54 + 28;
    const ry = r.h * 0.56 + 24;
    const dist = 0.14 + 0.86 * ease;
    const size = (e.secret ? 10 : 8.5) * (1 - 0.45 * u);
    const color: Packet["color"] = e.secret || e.miner === 3 ? "red" : "green";
    const fillHex = color === "red" ? theme.red : theme.green;

    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + Math.PI / 8;
      const px = cx + Math.cos(angle) * rx * dist;
      const py = cy + Math.sin(angle) * ry * dist;
      const rot = angle + u * 2.4;
      anim.packets.push({ x: px, y: py, size, alpha, rot, color });
      if (!L.gl && alpha > 0.01) {
        fg.save();
        fg.globalAlpha = alpha;
        fg.translate(px, py);
        fg.rotate(rot);
        fg.fillStyle = fillHex;
        fg.fillRect(-size / 2, -size / 2, size, size);
        fg.restore();
      }
    }
  }
}
