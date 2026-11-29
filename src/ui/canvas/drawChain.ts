/**
 * Draws the block tree: lane bands, parent→child links, "being mined"
 * ghost blocks, and block cards. All sizes are in logical (design) px.
 */
import { minerColor, minerIdOf, type Theme } from "../colors";
import type { Frame } from "./frame";
import type { PlacedBlock } from "./layout";

export const COL_W = 150;
export const BIG = { w: 124, h: 96 };
export const SMALL = { w: 108, h: 64 };
export const MINER_STRIP_H = 190;
export const MAX_SIDE_LANES = 2;

export function laneY(lane: number): number {
  if (lane < 0) return 78;
  if (lane === 0) return 206;
  return 316 + (Math.min(lane, MAX_SIDE_LANES) - 1) * 70;
}

export function cardSize(lane: number) {
  return lane > 0 ? SMALL : BIG;
}

export interface Hit {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Ghost {
  key: string;
  x: number;
  y: number;
  w: number;
  h: number;
  height: number;
  secret: boolean;
  miners: number[];
}

/** Per-canvas animation memory that survives between frames. */
export interface ViewState {
  camX: number;
  yById: Map<string, number>;
  bornAt: Map<string, number>;
  hits: Hit[];
  ghosts: Map<number, Ghost>;
}

export function newViewState(): ViewState {
  return { camX: -40, yById: new Map(), bornAt: new Map(), hits: [], ghosts: new Map() };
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

export function drawChain(
  ctx: CanvasRenderingContext2D,
  f: Frame,
  view: ViewState,
  theme: Theme,
  W: number,
  realNow: number,
  dt: number,
  selectedId: string | null,
): void {
  // ---- camera: keep the newest block (and the block being mined) in view
  const targetCam = Math.max(-40, (f.focusCol + 1) * COL_W - (W - BIG.w - 40));
  view.camX += (targetCam - view.camX) * Math.min(1, dt * 0.004);
  const sx = (col: number) => col * COL_W - view.camX + 30;

  drawLaneBands(ctx, f, theme, W);

  const minCol = Math.floor((view.camX - 200) / COL_W);
  const maxCol = Math.ceil((view.camX + W + 200) / COL_W);
  const visible = f.placed.filter(
    (p) => p.col >= minCol && p.col <= maxCol && p.lane <= MAX_SIDE_LANES,
  );

  // ---- animated y (blocks slide between lanes on a reorg)
  const posOf = (p: PlacedBlock) => {
    const target = laneY(p.lane);
    const prev = view.yById.get(p.block.id);
    const y = prev === undefined ? target : prev + (target - prev) * Math.min(1, dt * 0.006);
    view.yById.set(p.block.id, y);
    if (!view.bornAt.has(p.block.id)) view.bornAt.set(p.block.id, realNow);
    return { x: sx(p.col), y };
  };
  const pos = new Map<string, { x: number; y: number }>();
  for (const p of visible) pos.set(p.block.id, posOf(p));

  // ---- links parent → child
  ctx.lineWidth = 2;
  for (const p of visible) {
    if (!p.block.parent) continue;
    const parent = f.byId.get(p.block.parent);
    const a = pos.get(p.block.parent) ?? (parent ? { x: sx(parent.col), y: laneY(parent.lane) } : null);
    const b = pos.get(p.block.id)!;
    if (!a || !parent) continue;
    const ca = cardSize(parent.lane);
    const cb = cardSize(p.lane);
    const x1 = a.x + ca.w / 2;
    const x2 = b.x - cb.w / 2;
    ctx.strokeStyle =
      p.kind === "private" ? theme.secret : p.kind === "orphan" ? theme.border : theme.muted;
    ctx.globalAlpha = p.kind === "orphan" ? 0.5 : 0.9;
    ctx.setLineDash(p.kind === "private" ? [6, 5] : []);
    ctx.beginPath();
    ctx.moveTo(x1, a.y);
    const mid = (x1 + x2) / 2;
    ctx.bezierCurveTo(mid, a.y, mid, b.y, x2, b.y);
    ctx.stroke();
    // arrow head
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(x2, b.y);
    ctx.lineTo(x2 - 7, b.y - 4);
    ctx.lineTo(x2 - 7, b.y + 4);
    ctx.closePath();
    ctx.fillStyle = ctx.strokeStyle;
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);

  // ---- ghosts: the block each miner is currently trying to mine
  view.ghosts = new Map();
  const groups = new Map<string, Ghost>();
  for (const m of f.miners) {
    if (m.strategy === "crash" || m.strategy === "silent") continue;
    const base = f.byId.get(m.buildingOn);
    const secret = m.strategy === "withhold";
    const lane = secret ? -1 : (base?.lane ?? 0);
    const col = m.buildingOnHeight + 1;
    const key = `${lane}:${col}:${m.buildingOn}`;
    let g = groups.get(key);
    if (!g) {
      const size = cardSize(lane);
      g = { key, x: sx(col), y: laneY(lane), w: size.w, h: size.h, height: col, secret, miners: [] };
      groups.set(key, g);
    }
    g.miners.push(m.id);
    view.ghosts.set(m.id, g);
  }
  for (const g of groups.values()) drawGhost(ctx, g, theme, realNow);

  // ---- block cards
  view.hits = [];
  for (const p of visible) {
    const { x, y } = pos.get(p.block.id)!;
    const born = view.bornAt.get(p.block.id) ?? realNow;
    const age = realNow - born;
    const pop = age < 350 ? 0.6 + 0.4 * easeOutBack(age / 350) : 1;
    const size = cardSize(p.lane);
    const w = size.w * pop;
    const h = size.h * pop;
    drawBlock(ctx, p, f, theme, x - w / 2, y - h / 2, w, h, selectedId === p.block.id, age);
    view.hits.push({ id: p.block.id, x: x - size.w / 2, y: y - size.h / 2, w: size.w, h: size.h });
  }

  const hiddenLanes = f.placed.some((p) => p.lane > MAX_SIDE_LANES && p.col >= minCol && p.col <= maxCol);
  if (hiddenLanes) {
    ctx.fillStyle = theme.muted;
    ctx.font = "11px system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText("+ more forks not shown", W - 12, laneY(MAX_SIDE_LANES) + 40);
  }
}

function drawLaneBands(ctx: CanvasRenderingContext2D, f: Frame, theme: Theme, W: number) {
  const band = (y: number, h: number, fill: string, alpha: number) => {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = fill;
    ctx.fillRect(0, y, W, h);
    ctx.globalAlpha = 1;
  };
  const label = (text: string, y: number, color: string) => {
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    const w = ctx.measureText(text).width + 14;
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = theme.bg;
    roundRect(ctx, 8, y - 10, w, 20, 10);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = color;
    ctx.fillText(text, 15, y);
  };

  const secretTop = laneY(-1) - BIG.h / 2 - 22;
  band(secretTop, BIG.h + 34, theme.secret, f.hasSecretLane ? 0.1 : 0.03);
  band(laneY(0) - BIG.h / 2 - 22, BIG.h + 34, theme.surface2, 0.45);

  label(
    f.hasSecretLane
      ? "🤫 SECRET CHAIN — mined privately, the network can't see it"
      : "SECRET LANE — empty (nobody is hiding blocks)",
    secretTop + 11,
    f.hasSecretLane ? theme.secret : theme.muted,
  );
  label("⛓ PUBLIC CHAIN — the history every honest node agrees on", laneY(0) - BIG.h / 2 - 11, theme.text);
  label("🍴 FORKS & ORPHANS — blocks that lost the race", laneY(1) - SMALL.h / 2 - 12, theme.muted);
  ctx.textBaseline = "alphabetic";
}

function drawGhost(ctx: CanvasRenderingContext2D, g: Ghost, theme: Theme, realNow: number) {
  const pulse = 0.55 + 0.25 * Math.sin(realNow / 260);
  ctx.globalAlpha = pulse;
  ctx.setLineDash([5, 5]);
  ctx.lineDashOffset = -realNow / 40;
  ctx.strokeStyle = g.secret ? theme.secret : theme.muted;
  ctx.lineWidth = 1.5;
  roundRect(ctx, g.x - g.w / 2, g.y - g.h / 2, g.w, g.h, 10);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineDashOffset = 0;
  ctx.globalAlpha = 1;

  ctx.fillStyle = g.secret ? theme.secret : theme.muted;
  ctx.textAlign = "center";
  ctx.font = "600 12px system-ui, sans-serif";
  ctx.fillText(`⛏ mining #${g.height}…`, g.x, g.y - (g.h > 60 ? 8 : 2));
  // one dot per miner racing for this slot
  const n = g.miners.length;
  g.miners.forEach((id, i) => {
    ctx.fillStyle = minerColor(id);
    ctx.beginPath();
    ctx.arc(g.x + (i - (n - 1) / 2) * 14, g.y + (g.h > 60 ? 16 : 14), 5, 0, Math.PI * 2);
    ctx.fill();
  });
}

function drawBlock(
  ctx: CanvasRenderingContext2D,
  p: PlacedBlock,
  f: Frame,
  theme: Theme,
  x: number,
  y: number,
  w: number,
  h: number,
  selected: boolean,
  age: number,
) {
  const b = p.block;
  const minerId = minerIdOf(b.creator);
  const color = minerId === null ? theme.muted : minerColor(minerId);
  const st = f.status;
  const isPayment = st.stage !== "idle" && b.txs.some((t) => t.id === st.paymentTxId);
  const isSecretTx = st.stage !== "idle" && b.txs.some((t) => t.id === st.secretTxId);
  const userTxs = b.txs.filter((t) => t.from !== "COINBASE").length;
  const small = p.lane > 0;

  ctx.globalAlpha = p.kind === "orphan" ? 0.42 : 1;

  // card body
  ctx.fillStyle = p.kind === "private" ? mix(theme.surface, theme.secret, 0.12) : theme.surface;
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();

  // border
  ctx.lineWidth = selected ? 3 : isPayment || isSecretTx ? 2.5 : 1.2;
  ctx.strokeStyle = selected
    ? theme.text
    : isPayment
      ? theme.gold
      : isSecretTx
        ? theme.secret
        : p.kind === "private"
          ? theme.secret
          : p.kind === "competing"
            ? theme.gold
            : theme.border;
  ctx.setLineDash(p.kind === "private" || p.kind === "competing" ? [6, 4] : []);
  roundRect(ctx, x, y, w, h, 10);
  ctx.stroke();
  ctx.setLineDash([]);

  // miner colour strip
  ctx.save();
  roundRect(ctx, x, y, w, h, 10);
  ctx.clip();
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, small ? 5 : 7);
  ctx.restore();

  // new-block glow
  if (age < 900 && p.kind !== "orphan") {
    ctx.globalAlpha = (1 - age / 900) * 0.6;
    ctx.strokeStyle = color;
    ctx.lineWidth = 6;
    roundRect(ctx, x - 3, y - 3, w + 6, h + 6, 12);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  const left = x + 9;
  ctx.textAlign = "left";
  ctx.fillStyle = theme.text;

  if (b.parent === null) {
    ctx.font = "700 13px system-ui, sans-serif";
    ctx.fillText("Genesis", left, y + 28);
    ctx.font = "11px system-ui, sans-serif";
    ctx.fillStyle = theme.muted;
    ctx.fillText("block #0", left, y + 46);
    ctx.fillText("starting balances", left, y + 62);
    ctx.globalAlpha = 1;
    return;
  }

  // title
  ctx.font = `700 ${small ? 12 : 13}px system-ui, sans-serif`;
  ctx.fillText(`#${b.height}`, left, y + (small ? 21 : 26));

  // status badge (top-right)
  const conf = f.mainHeadHeight - b.height + 1;
  let badge = "";
  let badgeColor = theme.muted;
  if (p.kind === "main") {
    if (f.isFinal(b.id)) {
      badge = "🔒 final";
      badgeColor = theme.good;
    } else {
      badge = `✓${conf}`;
      badgeColor = conf >= 3 ? theme.good : theme.muted;
    }
  } else if (p.kind === "private") {
    badge = "hidden";
    badgeColor = theme.secret;
  } else if (p.kind === "orphan") {
    badge = "✖ orphaned";
  } else if (p.kind === "competing") {
    badge = "fork";
    badgeColor = theme.gold;
  }
  ctx.font = "600 10px system-ui, sans-serif";
  ctx.textAlign = "right";
  ctx.fillStyle = badgeColor;
  ctx.fillText(badge, x + w - 8, y + (small ? 21 : 26));
  ctx.textAlign = "left";

  // hash, with the "proof" zeros highlighted
  const zeros = Math.max(1, Math.floor(f.difficultyBits / 4));
  ctx.font = `${small ? 10 : 11}px ui-monospace, Consolas, monospace`;
  ctx.fillStyle = theme.good;
  const head = b.id.slice(0, zeros);
  ctx.fillText(head, left, y + (small ? 38 : 44));
  const hw = ctx.measureText(head).width;
  ctx.fillStyle = theme.muted;
  ctx.fillText(`${b.id.slice(zeros, 7)}…${b.id.slice(-3)}`, left + hw, y + (small ? 38 : 44));

  if (small) {
    if (isPayment) {
      ctx.globalAlpha = 1; // keep the victim's lost payment readable
      ctx.font = "600 10px system-ui, sans-serif";
      ctx.fillStyle = theme.gold;
      ctx.fillText(`💸 ${st.victim} +${st.amount}${p.kind === "orphan" ? " ✖" : ""}`, left, y + 54);
    }
    ctx.globalAlpha = 1;
    return;
  }

  ctx.font = "11px system-ui, sans-serif";
  ctx.fillStyle = theme.muted;
  ctx.fillText(`${b.creator} · ${userTxs} tx`, left, y + 61);

  ctx.font = "600 11px system-ui, sans-serif";
  if (isPayment) {
    ctx.fillStyle = theme.gold;
    ctx.fillText(`💸 ${st.victim} +${st.amount}`, left, y + 80);
  } else if (isSecretTx) {
    ctx.fillStyle = theme.secret;
    ctx.fillText(`↩ ${st.amount} back to attacker`, left, y + 80);
  } else {
    ctx.fillStyle = color;
    ctx.fillText(`+${f.reward} coins reward`, left, y + 80);
  }
  ctx.globalAlpha = 1;
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

/** Blend two #rrggbb colours (falls back to `a` for other formats). */
function mix(a: string, b: string, t: number): string {
  const pa = /^#([0-9a-f]{6})$/i.exec(a);
  const pb = /^#([0-9a-f]{6})$/i.exec(b);
  if (!pa || !pb) return a;
  const na = parseInt(pa[1], 16);
  const nb = parseInt(pb[1], 16);
  const ch = (n: number, s: number) => (n >> s) & 255;
  const c = (s: number) => Math.round(ch(na, s) * (1 - t) + ch(nb, s) * t);
  return `rgb(${c(16)}, ${c(8)}, ${c(0)})`;
}
