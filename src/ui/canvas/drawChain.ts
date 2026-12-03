/**
 * Chain painter, split into layers:
 *   bg  (2D)  rulers, lane rules, parent→child links
 *   gl  (three.js, optional) block bodies, mining cubes — see three/ChainScene.ts
 *   fg  (2D)  all text: heights, hashes, badges, labels
 * Without WebGL the bodies are painted on bg instead (same look, flat).
 * All sizes are logical (design) px; the three.js camera uses the same space.
 */
import { drawMark, minerIdOf, type Theme } from "../colors";
import type { Frame } from "./frame";
import type { BlockKind, PlacedBlock } from "./layout";

export const COL_W = 188;
export const BIG = { w: 162, h: 116 };
export const SMALL = { w: 132, h: 74 };
export const MINER_STRIP_H = 164;
export const MAX_SIDE_LANES = 2;
export const MIN_CAM_X = -70;
export const SNAP_FOLLOW_PX = 24;
export const MONO = "'IBM Plex Mono', 'SF Mono', ui-monospace, Menlo, monospace";
export const DISPLAY = "'Geist', -apple-system, BlinkMacSystemFont, system-ui, sans-serif";

export function laneY(lane: number): number {
  if (lane < 0) return 98;
  if (lane === 0) return 238;
  return 362 + (Math.min(lane, MAX_SIDE_LANES) - 1) * 80;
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

export type TamperVisualState = "none" | "tampered" | "broken";

/** What the WebGL layer draws for one block (centre x/y, logical px). */
export interface SceneBlock {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: BlockKind;
  final: boolean;
  tamper: TamperVisualState;
  payment: boolean;
  secretTx: boolean;
  selected: boolean;
  /** ms since the block first appeared on screen. */
  age: number;
}

/** Per-canvas animation memory that survives between frames. */
export interface ViewState {
  camX: number;
  /** True while camera automatically glides to track the latest block. */
  followTip: boolean;
  /** Rightmost camera bound computed on the last frame. */
  maxCamX: number;
  /** Triggers a left-to-right staggered block reveal on the next draw frame. */
  wavePending: boolean;
  yById: Map<string, number>;
  bornAt: Map<string, number>;
  hits: Hit[];
  ghosts: Map<number, Ghost>;
  blocks: SceneBlock[];
}

export function newViewState(): ViewState {
  return {
    camX: MIN_CAM_X,
    followTip: true,
    maxCamX: MIN_CAM_X,
    wavePending: true,
    yById: new Map(),
    bornAt: new Map(),
    hits: [],
    ghosts: new Map(),
    blocks: [],
  };
}

/** Seed staggered left-to-right `bornAt` timestamps for visible blocks on page entry. */
export function seedEntranceWave(
  view: ViewState,
  visible: readonly Pick<PlacedBlock, "block" | "col">[],
  realNow: number,
  reduced = false,
): void {
  view.wavePending = false;
  view.bornAt.clear();
  if (visible.length === 0) return;
  if (reduced) {
    for (const p of visible) view.bornAt.set(p.block.id, realNow - 1000);
    return;
  }
  const firstCol = visible.reduce((m, p) => Math.min(m, p.col), Infinity);
  const baseStart = realNow + 300;
  for (const p of visible) {
    const colRank = Math.max(0, Math.min(8, p.col - firstCol));
    view.bornAt.set(p.block.id, baseStart + colRank * 85);
  }
}

/** Valid horizontal camera scroll bounds in logical px for the current chain width. */
export function camBounds(focusCol: number, W: number): { min: number; max: number } {
  const max = Math.max(MIN_CAM_X, (focusCol + 1) * COL_W - (W - BIG.w - 40));
  return { min: MIN_CAM_X, max };
}

/** Pan camera horizontally by `deltaLogicalX` (positive moves right toward newer blocks). */
export function panCamera(view: ViewState, deltaLogicalX: number, focusCol: number, W: number): number {
  const { min, max } = camBounds(focusCol, W);
  view.maxCamX = max;
  const prev = view.camX;
  const next = Math.max(min, Math.min(max, prev + deltaLogicalX));
  view.camX = next;
  view.followTip = max <= min || max - next <= SNAP_FOLLOW_PX;
  return next - prev;
}

export interface Layers {
  bg: CanvasRenderingContext2D;
  fg: CanvasRenderingContext2D;
  /** true when three.js draws the bodies. */
  gl: boolean;
}

export function drawChain(
  L: Layers,
  f: Frame,
  view: ViewState,
  theme: Theme,
  W: number,
  realNow: number,
  dt: number,
  selectedId: string | null,
): void {
  const { bg, fg } = L;
  // ---- camera: smoothly tracks newest block unless user panned back into history
  const { min: minCam, max: maxCam } = camBounds(f.focusCol, W);
  view.maxCamX = maxCam;
  const reduced = typeof window !== "undefined" && (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
  if (view.wavePending && view.followTip && !reduced && maxCam > minCam) {
    view.camX = Math.max(minCam, maxCam - 56);
  }
  if (view.followTip) {
    view.camX += (maxCam - view.camX) * (1 - Math.exp(-dt * 0.0045));
  } else {
    view.camX = Math.max(minCam, Math.min(maxCam, view.camX));
  }
  const sx = (col: number) => col * COL_W - view.camX + 30;

  const minCol = Math.floor((view.camX - 200) / COL_W);
  const maxCol = Math.ceil((view.camX + W + 200) / COL_W);

  drawRuler(bg, fg, theme, W, minCol, maxCol, sx, f.mainHeadHeight);
  drawLanes(bg, fg, f, theme, W);

  const visible = f.placed.filter((p) => p.col >= minCol && p.col <= maxCol && p.lane <= MAX_SIDE_LANES);
  if (view.wavePending) {
    seedEntranceWave(view, visible, realNow, reduced);
  }
  // Retain animation state only for blocks near the viewport, not the full history.
  const visibleIds = new Set(visible.map((p) => p.block.id));
  for (const id of view.yById.keys()) {
    if (visibleIds.has(id)) continue;
    view.yById.delete(id);
    view.bornAt.delete(id);
  }

  // ---- animated y (blocks glide smoothly between lanes on a reorg)
  const pos = new Map<string, { x: number; y: number }>();
  for (const p of visible) {
    const target = laneY(p.lane);
    const prev = view.yById.get(p.block.id);
    const y = prev === undefined ? target : prev + (target - prev) * (1 - Math.exp(-dt * 0.0065));
    view.yById.set(p.block.id, y);
    if (!view.bornAt.has(p.block.id)) view.bornAt.set(p.block.id, realNow);
    pos.set(p.block.id, { x: sx(p.col), y });
  }

  // ---- links parent → child (square elbows, terminal-diagram style)
  for (const p of visible) {
    if (!p.block.parent) continue;
    const childAge = realNow - (view.bornAt.get(p.block.id) ?? realNow);
    if (!reduced && childAge < 0) continue;
    const linkAlpha = reduced ? 1 : Math.min(1, childAge / 220);
    const parent = f.byId.get(p.block.parent);
    if (!parent) continue;
    const a = pos.get(p.block.parent) ?? { x: sx(parent.col), y: laneY(parent.lane) };
    const b = pos.get(p.block.id)!;
    const x1 = a.x + cardSize(parent.lane).w / 2;
    const x2 = b.x - cardSize(p.lane).w / 2;
    const linkBroken = f.tampered.has(p.block.parent) || f.brokenBy.has(p.block.parent);
    bg.save();
    bg.globalAlpha = linkAlpha;
    bg.strokeStyle = linkBroken
      ? theme.red
      : p.kind === "private"
        ? theme.red
        : p.kind === "orphan"
          ? theme.ink3
          : theme.ink;
    bg.lineWidth = linkBroken || p.kind === "main" || p.kind === "genesis" ? 2 : 1.5;
    bg.setLineDash(linkBroken ? [4, 4] : p.kind === "private" || p.kind === "orphan" ? [5, 4] : []);
    bg.beginPath();
    bg.moveTo(x1, a.y);
    const sameRow = Math.abs(a.y - b.y) < 1;
    const mx = x1 + 12;
    if (sameRow) {
      bg.lineTo(x2, b.y);
    } else {
      bg.lineTo(mx, a.y);
      bg.lineTo(mx, b.y);
      bg.lineTo(x2, b.y);
    }
    bg.stroke();
    bg.setLineDash([]);
    // square arrow head
    bg.fillStyle = bg.strokeStyle as string;
    bg.fillRect(x2 - 5, b.y - 2.5, 5, 5);
    // crisp break marker on invalidated hash links
    if (linkBroken) {
      const bx = sameRow ? (x1 + x2) / 2 : (mx + x2) / 2;
      const by = b.y;
      bg.fillStyle = theme.paper;
      bg.fillRect(bx - 5.5, by - 5.5, 11, 11);
      bg.strokeStyle = theme.red;
      bg.lineWidth = 1.8;
      bg.beginPath();
      bg.moveTo(bx - 3.5, by - 3.5);
      bg.lineTo(bx + 3.5, by + 3.5);
      bg.moveTo(bx + 3.5, by - 3.5);
      bg.lineTo(bx - 3.5, by + 3.5);
      bg.stroke();
    }
    bg.restore();
  }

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
  for (const g of groups.values()) drawGhost(L, g, theme, realNow);

  // ---- blocks
  view.hits = [];
  view.blocks = [];
  const st = f.status;
  for (const p of visible) {
    const { x, y } = pos.get(p.block.id)!;
    const age = realNow - (view.bornAt.get(p.block.id) ?? realNow);
    const size = cardSize(p.lane);
    const tamper: TamperVisualState = f.tampered.has(p.block.id)
      ? "tampered"
      : f.brokenBy.has(p.block.id)
        ? "broken"
        : "none";
    const sb: SceneBlock = {
      id: p.block.id,
      x,
      y,
      w: size.w,
      h: size.h,
      kind: p.kind,
      final: p.kind === "main" && f.isFinal(p.block.id),
      tamper,
      payment: st.stage !== "idle" && p.block.txs.some((t) => t.id === st.paymentTxId),
      secretTx: st.stage !== "idle" && p.block.txs.some((t) => t.id === st.secretTxId),
      selected: selectedId === p.block.id,
      age,
    };
    view.blocks.push(sb);
    if (!L.gl) drawBody2D(bg, sb, theme);
    drawBlockText(fg, p, sb, f, theme);
    view.hits.push({ id: p.block.id, x: x - size.w / 2, y: y - size.h / 2, w: size.w, h: size.h });
  }

  const hiddenLanes = f.placed.some((p) => p.lane > MAX_SIDE_LANES && p.col >= minCol && p.col <= maxCol);
  if (hiddenLanes) {
    fg.fillStyle = theme.ink2;
    fg.font = `13.5px ${MONO}`;
    fg.textAlign = "right";
    fg.fillText("+ more forks off-canvas", W - 12, laneY(MAX_SIDE_LANES) + 42);
  }
}

// ------------------------------------------------------------- frame

function drawRuler(
  bg: CanvasRenderingContext2D,
  fg: CanvasRenderingContext2D,
  theme: Theme,
  W: number,
  minCol: number,
  maxCol: number,
  sx: (c: number) => number,
  head: number,
) {
  bg.strokeStyle = theme.ink;
  bg.lineWidth = 1;
  bg.beginPath();
  bg.moveTo(0, 22.5);
  bg.lineTo(W, 22.5);
  bg.stroke();
  fg.font = `13px ${MONO}`;
  fg.textAlign = "center";
  for (let c = Math.max(0, minCol); c <= maxCol; c++) {
    const x = Math.round(sx(c)) + 0.5;
    bg.beginPath();
    bg.moveTo(x, 22);
    bg.lineTo(x, c % 5 === 0 ? 30 : 27);
    bg.stroke();
    // minor ticks
    for (let k = 1; k < 5; k++) {
      const mx = Math.round(x + (k * COL_W) / 5) + 0.5;
      bg.beginPath();
      bg.moveTo(mx, 22);
      bg.lineTo(mx, 25);
      bg.stroke();
    }
    fg.fillStyle = c === head ? theme.ink : theme.ink2;
    fg.fillText(String(c).padStart(3, "0"), x, 15);
  }
}

function drawLanes(bg: CanvasRenderingContext2D, fg: CanvasRenderingContext2D, f: Frame, theme: Theme, W: number) {
  const secretTop = laneY(-1) - BIG.h / 2 - 16;
  const secretBot = laneY(-1) + BIG.h / 2 + 12;
  const pubTop = laneY(0) - BIG.h / 2 - 16;
  const pubBot = laneY(0) + BIG.h / 2 + 14;

  // secret lane: red diagonal hatch while active
  if (f.hasSecretLane) {
    bg.save();
    bg.beginPath();
    bg.rect(0, secretTop, W, secretBot - secretTop);
    bg.clip();
    bg.strokeStyle = theme.red;
    bg.globalAlpha = 0.14;
    bg.lineWidth = 1;
    for (let x = -200; x < W + 200; x += 12) {
      bg.beginPath();
      bg.moveTo(x, secretBot);
      bg.lineTo(x + (secretBot - secretTop), secretTop);
      bg.stroke();
    }
    bg.restore();
  }
  // public lane: translucent paper-2 band so background bursts stay visible through the glass panel
  bg.save();
  bg.globalAlpha = 0.42;
  bg.fillStyle = theme.paper2;
  bg.fillRect(0, pubTop, W, pubBot - pubTop);
  bg.restore();

  const rule = (y: number, dashed: boolean, color: string) => {
    bg.strokeStyle = color;
    bg.lineWidth = 1;
    bg.setLineDash(dashed ? [2, 4] : []);
    bg.beginPath();
    bg.moveTo(0, Math.round(y) + 0.5);
    bg.lineTo(W, Math.round(y) + 0.5);
    bg.stroke();
    bg.setLineDash([]);
  };
  rule(pubTop, false, theme.ink);
  rule(pubBot, false, theme.ink);
  rule(laneY(1) - SMALL.h / 2 - 14, true, theme.ink3);

  const label = (mark: string, text: string, y: number, color: string) => {
    fg.font = `600 13px ${MONO}`;
    fg.textAlign = "left";
    fg.textBaseline = "middle";
    const t = `${mark} ${text}`;
    const w = fg.measureText(t).width + 14;
    fg.fillStyle = theme.paper;
    fg.fillRect(8, y - 10, w, 20);
    fg.fillStyle = color;
    fg.fillText(t, 14, y);
    fg.textBaseline = "alphabetic";
  };
  label(
    f.hasSecretLane ? "◆" : "◇",
    f.hasSecretLane ? "Secret chain — invisible to the network" : "Secret lane — empty",
    secretTop + 8,
    f.hasSecretLane ? theme.red : theme.ink2,
  );
  label("■", "Public chain — agreed history", pubTop, theme.ink);
  label("□", "Forks & orphans — lost the race", laneY(1) - SMALL.h / 2 - 14, theme.ink2);
}

// ------------------------------------------------------------- ghosts

function drawGhost(L: Layers, g: Ghost, theme: Theme, realNow: number) {
  const { bg, fg } = L;
  const color = g.secret ? theme.red : theme.ink;
  if (!L.gl) {
    // flat fallback: a hollow square with a slowly turning inner square
    bg.save();
    bg.strokeStyle = color;
    bg.lineWidth = 1.5;
    bg.setLineDash([4, 4]);
    bg.lineDashOffset = -realNow / 60;
    bg.strokeRect(g.x - g.w / 2, g.y - g.h / 2, g.w, g.h);
    bg.setLineDash([]);
    bg.translate(g.x, g.y - 8);
    bg.rotate(realNow / 900);
    bg.strokeRect(-12, -12, 24, 24);
    bg.restore();
  } else {
    // the cube itself is WebGL; keep the slot outline here
    bg.save();
    bg.strokeStyle = color;
    bg.globalAlpha = 0.6;
    bg.lineWidth = 1;
    bg.setLineDash([3, 5]);
    bg.lineDashOffset = -realNow / 60;
    bg.strokeRect(g.x - g.w / 2 + 0.5, g.y - g.h / 2 + 0.5, g.w - 1, g.h - 1);
    bg.restore();
  }
  fg.fillStyle = color;
  fg.textAlign = "center";
  fg.font = `600 13.5px ${MONO}`;
  fg.fillText(`Mining #${String(g.height).padStart(3, "0")}`, g.x, g.y + g.h / 2 - 22);
  const n = g.miners.length;
  g.miners.forEach((id, i) => drawMark(fg, id, g.x + (i - (n - 1) / 2) * 14, g.y + g.h / 2 - 9, 8, theme));
}

// -------------------------------------------------------------- blocks

/** Flat 2D body: the same look the WebGL layer gives, used as fallback. */
export function drawBody2D(ctx: CanvasRenderingContext2D, b: SceneBlock, theme: Theme) {
  if (b.age < 0) return;
  const x = b.x - b.w / 2;
  const y = b.y - b.h / 2;
  const look = blockLook(b, theme);
  const fade = Math.min(1, b.age / 240);
  ctx.save();
  ctx.globalAlpha = look.alpha * fade;
  if (look.shadow) {
    ctx.fillStyle = theme.shadow;
    ctx.fillRect(x + 4, y + 4, b.w, b.h);
  }
  if (look.fill) {
    ctx.fillStyle = look.fill;
    ctx.fillRect(x, y, b.w, b.h);
  }
  ctx.strokeStyle = look.stroke;
  ctx.lineWidth = look.lineWidth;
  ctx.setLineDash(look.dashed ? [5, 4] : []);
  ctx.strokeRect(x + look.lineWidth / 2, y + look.lineWidth / 2, b.w - look.lineWidth, b.h - look.lineWidth);
  ctx.setLineDash([]);
  if (look.topBar) {
    const barH = b.h >= BIG.h ? 5 : 4;
    ctx.fillStyle = look.topBar;
    ctx.fillRect(x, y, b.w, barH);
  }
  if (b.payment || b.secretTx) drawBrackets(ctx, x - 7, y - 7, b.w + 14, b.h + 14, b.secretTx ? theme.red : theme.ink);
  ctx.restore();
}

export interface BlockLook {
  fill: string | null;
  stroke: string;
  lineWidth: number;
  dashed: boolean;
  shadow: boolean;
  alpha: number;
  text: string;
  topBar: string | null;
}

/** Shared style table for 2D and WebGL bodies (Sharp Modern Tech light & dark). */
export function blockLook(b: Pick<SceneBlock, "kind" | "final" | "selected" | "tamper">, theme: Theme): BlockLook {
  const lw = b.selected ? 3 : theme.dark ? 2.5 : 2;
  const finalText = theme.dark ? theme.ink : theme.paper;
  const darkBorder = "#a6a29a";
  if (b.tamper === "tampered") {
    return {
      fill: theme.card,
      stroke: theme.red,
      lineWidth: b.selected ? 3.5 : 3,
      dashed: false,
      shadow: true,
      alpha: 1,
      text: theme.ink,
      topBar: theme.red,
    };
  }
  if (b.tamper === "broken") {
    const keepDashed = b.kind === "private" || b.kind === "orphan" || b.kind === "competing";
    return {
      fill: b.kind === "orphan" ? null : theme.card,
      stroke: theme.red,
      lineWidth: b.selected ? 3 : 2,
      dashed: keepDashed,
      shadow: b.kind === "main",
      alpha: b.kind === "orphan" ? 0.85 : 1,
      text: theme.ink,
      topBar: null,
    };
  }
  switch (b.kind) {
    case "genesis":
      return { fill: theme.cardFinal, stroke: theme.dark ? darkBorder : theme.ink, lineWidth: lw, dashed: false, shadow: false, alpha: 1, text: finalText, topBar: null };
    case "main":
      return b.final
        ? { fill: theme.card, stroke: theme.green, lineWidth: b.selected ? 3 : 2.5, dashed: false, shadow: true, alpha: 1, text: theme.ink, topBar: null }
        : { fill: theme.card, stroke: theme.dark ? darkBorder : theme.ink, lineWidth: lw, dashed: false, shadow: true, alpha: 1, text: theme.ink, topBar: null };
    case "private":
      return { fill: theme.card, stroke: theme.red, lineWidth: lw, dashed: true, shadow: false, alpha: 1, text: theme.red, topBar: null };
    case "competing":
      return { fill: theme.card, stroke: theme.ink2, lineWidth: 1.5, dashed: true, shadow: false, alpha: 1, text: theme.ink, topBar: null };
    case "orphan":
      return { fill: null, stroke: theme.ink3, lineWidth: 1, dashed: true, shadow: false, alpha: 1, text: theme.ink3, topBar: null };
  }
}

export function drawBrackets(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  const k = 10;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, y + k);
  ctx.lineTo(x, y);
  ctx.lineTo(x + k, y);
  ctx.moveTo(x + w - k, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + k);
  ctx.moveTo(x + w, y + h - k);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w - k, y + h);
  ctx.moveTo(x + k, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + h - k);
  ctx.stroke();
  ctx.restore();
}

function drawBlockText(fg: CanvasRenderingContext2D, p: PlacedBlock, sb: SceneBlock, f: Frame, theme: Theme) {
  const b = p.block;
  const look = blockLook(sb, theme);
  const x = sb.x - sb.w / 2;
  const y = sb.y - sb.h / 2;
  // text appears once the drop-in settles
  const alpha = Math.min(1, Math.max(0, (sb.age - 180) / 220));
  if (alpha <= 0) return;
  fg.save();
  fg.globalAlpha = alpha;
  const left = x + 10;
  const small = p.lane > 0;
  const minerId = minerIdOf(b.creator);
  const st = f.status;

  if (b.parent === null) {
    fg.fillStyle = look.text;
    fg.font = `700 18px ${DISPLAY}`;
    fg.textAlign = "left";
    fg.fillText("Genesis", left, y + 34);
    fg.font = `14px ${MONO}`;
    fg.fillText("#000 · Start", left, y + 64);
    fg.fillText("Alice · Bob", left, y + 90);
    fg.restore();
    return;
  }

  // header: miner mark + block height
  if (minerId !== null) {
    if (look.text === theme.paper) {
      fg.fillStyle = theme.paper;
      fg.fillRect(left, y + (small ? 13 : 18), 11, 11);
    } else {
      drawMark(fg, minerId, left + 5.5, y + (small ? 18.5 : 23.5), 11, theme);
    }
  }
  fg.fillStyle = look.text;
  fg.textAlign = "left";
  fg.font = `700 ${small ? 14.5 : 18}px ${DISPLAY}`;
  fg.fillText(`#${String(b.height).padStart(3, "0")}`, left + 17, y + (small ? 24 : 30));

  // confirmation / state badge
  const tamperReport = f.tampered.get(b.id);
  const brokenAnc = f.brokenBy.get(b.id);
  const conf = f.mainHeadHeight - b.height + 1;
  const badge =
    sb.tamper === "tampered"
      ? small
        ? "✕ Bad"
        : "✕ Tamper"
      : sb.tamper === "broken"
        ? small
          ? "Broken"
          : "⊘ Broken"
        : p.kind === "main"
          ? sb.final
            ? "Confirmed"
            : `✓${conf}`
          : p.kind === "private"
            ? "Hidden"
            : p.kind === "orphan"
              ? "Orphan"
              : p.kind === "competing"
                ? "Fork"
                : "";
  fg.font = `700 ${small ? 13 : sb.tamper !== "none" || sb.final ? 13.5 : 14.5}px ${MONO}`;
  fg.textAlign = "right";
  if (sb.tamper !== "none") fg.fillStyle = theme.red;
  else if (sb.final && p.kind === "main") fg.fillStyle = theme.green;
  fg.fillText(badge, x + sb.w - 10, y + (small ? 24 : 30));
  fg.fillStyle = look.text;
  fg.textAlign = "left";

  // hash: bold leading PoW zeros (or broken recomputed hash in red when tampered)
  const zeros = Math.max(1, Math.floor(f.difficultyBits / 4));
  if (tamperReport) {
    const rh = tamperReport.recomputedHash;
    fg.fillStyle = theme.red;
    fg.font = `700 ${small ? 13.5 : 14.5}px ${MONO}`;
    fg.fillText(`${rh.slice(0, 6)}…${rh.slice(-3)}`, left, y + (small ? 47 : 61));
    fg.fillStyle = look.text;
  } else {
    fg.font = `700 ${small ? 13.5 : 14.5}px ${MONO}`;
    const head = b.id.slice(0, zeros);
    if (sb.tamper === "broken") fg.globalAlpha = alpha * 0.65;
    fg.fillText(head, left, y + (small ? 47 : 61));
    const hw = fg.measureText(head).width;
    fg.font = `${small ? 13.5 : 14.5}px ${MONO}`;
    fg.globalAlpha = alpha * (sb.tamper === "broken" ? 0.55 : look.text === theme.ink3 ? 1 : 0.78);
    fg.fillText(`${b.id.slice(zeros, 6)}…${b.id.slice(-3)}`, left + hw, y + (small ? 47 : 61));
    fg.globalAlpha = alpha;
  }

  const userTxs = b.txs.filter((t) => t.from !== "COINBASE").length;
  const victimName = st.stage !== "idle" ? st.victim.charAt(0).toUpperCase() + st.victim.slice(1) : "";
  if (small) {
    if (sb.tamper === "tampered") {
      fg.font = `700 13px ${MONO}`;
      fg.fillStyle = theme.red;
      fg.fillText("Hash mismatch", left, y + 66);
    } else if (sb.tamper === "broken" && brokenAnc) {
      fg.font = `600 13px ${MONO}`;
      fg.fillStyle = theme.red;
      fg.fillText(`← #${String(brokenAnc.ancestorHeight).padStart(3, "0")} bad`, left, y + 66);
    } else if (sb.payment && st.stage !== "idle") {
      fg.font = `700 13.5px ${MONO}`;
      fg.fillStyle = theme.ink;
      fg.fillText(`→ ${victimName}${p.kind === "orphan" ? " ✕" : ""}`, left, y + 66);
    }
    fg.restore();
    return;
  }

  if (sb.tamper === "tampered") {
    fg.font = `700 13.5px ${MONO}`;
    fg.fillStyle = theme.red;
    fg.fillText("Merkle mismatch", left, y + 94);
  } else if (sb.tamper === "broken" && brokenAnc) {
    fg.font = `600 13.5px ${MONO}`;
    fg.fillStyle = theme.red;
    fg.fillText(`Bad parent #${String(brokenAnc.ancestorHeight).padStart(3, "0")}`, left, y + 94);
  } else if (sb.payment && st.stage !== "idle") {
    fg.font = `700 14px ${MONO}`;
    fg.fillText(`→ ${victimName} +${st.amount}`, left, y + 94);
  } else if (sb.secretTx && st.stage !== "idle") {
    fg.font = `700 14px ${MONO}`;
    fg.fillStyle = sb.final ? theme.green : theme.red;
    fg.fillText(`↩ ${st.amount} → M${st.attacker}`, left, y + 94);
  } else {
    fg.font = `500 14px ${MONO}`;
    fg.globalAlpha = alpha * 0.82;
    fg.fillText(userTxs === 0 ? "Reward only" : `${userTxs} tx`, left, y + 94);
  }
  fg.restore();
}
