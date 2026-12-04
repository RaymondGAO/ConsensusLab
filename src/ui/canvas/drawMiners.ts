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
  /** Flash colour; defaults to green (red for PoW's attacker, miner 3). */
  flashTone?: "green" | "red" | "cyan";
}

export interface Packet {
  x: number;
  y: number;
  size: number;
  alpha: number;
  rot: number;
  color: "ink" | "green" | "red" | "cyan";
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

// Decorative guesses never consume the seeded simulation RNG.
function animationHash(): string {
  return Array.from({ length: 6 }, () => Math.floor(Math.random() * 16).toString(16)).join("");
}

export function minerCardRects(n: number, W: number, H: number) {
  const top = H - MINER_STRIP_H + 23;
  const gap = 14;
  const w = Math.min(256, (W - 28 - gap * (n - 1)) / n);
  const total = w * n + gap * (n - 1);
  const x0 = (W - total) / 2;
  return Array.from({ length: n }, (_, i) => ({ x: x0 + i * (w + gap), y: top, w, h: 98 }));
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
  fg.fillText(W > 520 ? "■ Miners — SHA-256" : "■ Miners", 12, stripTop + 15);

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
    const midY = stripTop - 5 - (m.id % 4) * 3;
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
    bg.fillStyle = theme.card;
    bg.fillRect(r.x, r.y, r.w, r.h);
    bg.restore();

    // Translucent semantic inner highlight tint on block-found flash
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
    } else if (foundHonest && flash > 0.01) {
      bg.save();
      bg.fillStyle = theme.green;
      bg.globalAlpha = (theme.dark ? 0.22 : 0.11) * pulse;
      bg.fillRect(r.x, r.y, r.w, r.h);
      bg.restore();
    }

    bg.strokeStyle = foundAttacker || secret ? theme.red : foundHonest ? theme.green : theme.dark ? "#a6a29a" : theme.ink;
    bg.lineWidth = foundAttacker ? 3 : foundHonest || secret ? 2.5 : 2;
    bg.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
    const ink = theme.ink;
    const sub = theme.ink2;

    const Lx = r.x + 12;
    const R = r.x + r.w - 12;
    // header
    drawMark(fg, m.id, Lx + 5, r.y + 15, 10, theme);
    fg.fillStyle = ink;
    fg.font = `700 16px ${DISPLAY}`;
    fg.textAlign = "left";
    fg.fillText(`Miner ${m.id}`, Lx + 18, r.y + 20);

    const cubeSize = 16;
    anim.cubes.push({
      id: m.id,
      x: R - cubeSize / 2,
      y: r.y + 15,
      size: cubeSize,
      share: m.share,
      secret,
      offline,
      flash,
    });
    if (!L.gl) {
      bg.save();
      bg.translate(R - cubeSize / 2, r.y + 15);
      bg.rotate(offline ? 0 : (realNow / 1000) * (0.6 + m.share * 6));
      bg.strokeStyle = secret ? theme.red : ink;
      bg.lineWidth = 1.5;
      bg.strokeRect(-6, -6, 12, 12);
      bg.restore();
    }

    // role & hashpower percentage
    fg.font = `600 14px ${MONO}`;
    fg.fillStyle = secret ? theme.red : ink;
    const role = secret ? "◆ Hiding" : m.share > 0.5 ? "▲ Majority" : "Honest";
    fg.fillText(role, Lx, r.y + 38);

    // hashpower bar (20 cells = 100%): unified ink across honest miners 0-2, red for attacker/secret
    const cells = 20;
    const filled = Math.max(1, Math.round(m.share * cells));
    const cw = (R - Lx - (cells - 1) * 2) / cells;
    for (let i = 0; i < cells; i++) {
      const cx = Lx + i * (cw + 2);
      if (i < filled) {
        fg.fillStyle = secret || m.id === 3 ? theme.red : foundHonest ? theme.green : ink;
        fg.fillRect(cx, r.y + 46, cw, 7);
      } else {
        fg.strokeStyle = sub;
        fg.lineWidth = 1;
        fg.strokeRect(cx + 0.5, r.y + 46.5, cw - 1, 6);
      }
    }
    fg.font = `600 14px ${MONO}`;
    fg.fillStyle = sub;
    fg.textAlign = "right";
    fg.fillText(`${Math.round(m.share * 100)}%`, R, r.y + 38);
    fg.textAlign = "left";

    // target block height
    fg.font = `600 14px ${MONO}`;
    fg.fillStyle = secret ? theme.red : ink;
    fg.fillText(`Mining #${String(m.buildingOnHeight + 1).padStart(3, "0")}${secret ? " · Secret" : ""}`, Lx, r.y + 70);

    // Keep the visual mining rhythm separate from the latest real engine attempt.
    let guess = anim.hash.get(m.id);
    if (!guess || realNow >= guess.nextAt) {
      guess = { text: animationHash(), nextAt: realNow + 22 / Math.max(0.03, m.share) };
      anim.hash.set(m.id, guess);
    }
    fg.font = `600 13.5px ${MONO}`;
    if (found) {
      fg.fillStyle = foundAttacker ? theme.red : theme.green;
      fg.fillText(`Found ${found.blockId.slice(0, 6)} ✓`, Lx, r.y + 88);
      fg.font = `500 12.5px ${MONO}`;
      fg.fillStyle = sub;
      fg.textAlign = "right";
      fg.fillText(found.secret ? "Secret" : "Sent", R, r.y + 88);
      fg.textAlign = "left";
    } else if (offline) {
      fg.fillStyle = sub;
      fg.fillText("Offline", Lx, r.y + 88);
    } else {
      const guessText = `${guess.text}…`;
      fg.fillStyle = ink;
      fg.fillText(guessText, Lx, r.y + 88);
      if (m.id === 0) {
        const gw = fg.measureText(guessText).width;
        fg.save();
        fg.strokeStyle = sub;
        fg.lineWidth = 1;
        fg.setLineDash([3, 2]);
        fg.beginPath();
        fg.moveTo(Lx, r.y + 91.5);
        fg.lineTo(Lx + gw, r.y + 91.5);
        fg.stroke();
        fg.restore();
        anim.hashTips.push({ id: m.id, x: Lx - 2, y: r.y + 74, w: gw + 6, h: 20 });
      }

      fg.font = `500 12.5px ${MONO}`;
      fg.fillStyle = sub;
      fg.textAlign = "right";
      fg.fillText(m.lastHash ? `${m.lastHash.slice(0, 6)}…` : "—", R, r.y + 88);
      fg.textAlign = "left";
    }
  }

  // Fullscreen edge-origin block bursts render in MinerBurstLayer behind the glass panels.
  void simNow;
  void fx;
  anim.packets = [];
}
