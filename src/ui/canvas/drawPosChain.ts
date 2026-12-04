/**
 * Layered renderer for the PoS slot timeline, built on the PoW chain's
 * three-layer stack (2D background · three.js bodies · 2D text):
 *
 *   bg  — epoch bands, slot ruler, parent links, validator card bodies,
 *         dashed lottery pointers into the next slot.
 *   gl  — ChainScene: tilting block drop-ins, the spinning wireframe cube of
 *         the next slot, one spinning cube per validator, vote squares.
 *   fg  — block text, JUSTIFIED / FINAL chips, checkpoint flags, card text.
 *
 * Without WebGL the same scene is painted in 2D (bodies, square cubes, votes).
 * Visual vocabulary matches drawChain.ts: ink rules, light FINAL bodies with a
 * green border, dashed forks, red for slashed validators.
 */
import { drawMark, type Theme } from "../colors";
import { blockLook, drawBody2D, DISPLAY, MONO, type Ghost, type SceneBlock } from "./drawChain";
import type { MinerCube, Packet } from "./drawMiners";
import { epochLabel, type PosFrame, type PosSceneBlock, type PosValidatorView } from "./posFrame";
import type { PosFx } from "../sim/posController";

export const POS_COL_W = 108;
export const POS_CARD = { w: 88, h: 78 };
export const POS_H = 470;
const PAD_X = 14;
const BAND_H = 26;
const SLOT_ROW_Y = 40;
const LANE_Y: Record<0 | 1, number> = { 0: 112, 1: 224 };
export const POS_STRIP_TOP = 324;
const CARD_H = 106;
/** Fork caption, just under the lane-1 cards and above the lottery pointer runs. */
const CAPTION_Y = LANE_Y[1] + POS_CARD.h / 2 + 13;

/** Votes leave validator cards this long after a proposal, and take this long to land. */
const VOTE_DELAY_MS = 260;
const VOTE_FLIGHT_MS = 620;
const FLASH_MS = 1400;

export interface PosHit {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PosCamera {
  /** First visible slot (float, smoothed). */
  first: number;
}

export interface PosLayers {
  bg: CanvasRenderingContext2D;
  fg: CanvasRenderingContext2D;
  /** True when ChainScene draws bodies, cubes and votes. */
  gl: boolean;
}

export interface CardRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Per-canvas animation memory that survives between frames. */
export interface PosAnim {
  bornAt: Map<string, number>;
  /** Smoothed vertical centre per block id so lane transitions (propagating → canonical / reorg) glide smoothly. */
  blockY: Map<string, number>;
  lastNow: number;
  /** Replays a left-to-right drop-in wave over visible blocks on the next frame. */
  wavePending: boolean;
  scene: SceneBlock[];
  ghosts: Ghost[];
  cubes: MinerCube[];
  packets: Packet[];
  cards: Map<number, CardRect>;
}

export function newPosAnim(): PosAnim {
  return {
    bornAt: new Map(),
    blockY: new Map(),
    lastNow: 0,
    wavePending: true,
    scene: [],
    ghosts: [],
    cubes: [],
    packets: [],
    cards: new Map(),
  };
}

export function visibleSlots(width: number): number {
  return Math.max(3, Math.floor((width - PAD_X * 2) / POS_COL_W));
}

/** Maximum back-scroll offset (in slots) so slot 0 (Genesis) is always reachable and wide canvases do not over-scroll. */
export function maxPosPanOffset(frame: PosFrame, width: number): number {
  return Math.max(0, frame.currentSlot + 2 - visibleSlots(width));
}

/** First slot to show so the next (pending) slot sits at the right edge, minus a user offset. */
export function targetFirstSlot(frame: PosFrame, width: number, offset: number): number {
  const n = visibleSlots(width);
  return Math.max(0, frame.currentSlot + 1 - n + 1 - offset);
}

export function validatorCardRects(n: number, W: number): CardRect[] {
  const gap = 14;
  const w = Math.min(256, (W - 28 - gap * (n - 1)) / n);
  const total = w * n + gap * (n - 1);
  const x0 = (W - total) / 2;
  return Array.from({ length: n }, (_, i) => ({ x: x0 + i * (w + gap), y: POS_STRIP_TOP + 27, w, h: CARD_H }));
}

/**
 * Draw the first option that fits `maxW` at the current alignment; if none
 * does, draw the last option compressed to `maxW` so nothing ever spills.
 */
function fitText(ctx: CanvasRenderingContext2D, options: Array<[text: string, font: string]>, x: number, y: number, maxW: number): void {
  for (const [text, font] of options) {
    ctx.font = font;
    if (ctx.measureText(text).width <= maxW) {
      ctx.fillText(text, x, y);
      return;
    }
  }
  const [text, font] = options[options.length - 1];
  ctx.font = font;
  ctx.fillText(text, x, y, Math.max(8, maxW));
}

const colX = (slot: number, first: number) => PAD_X + (slot - first) * POS_COL_W + POS_COL_W / 2;
const easeOut = (t: number, p = 3) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), p);

export function drawPosChain(
  L: PosLayers,
  frame: PosFrame,
  cam: PosCamera,
  W: number,
  theme: Theme,
  anim: PosAnim,
  opts: { hoverId: string | null; fx: PosFx[]; now: number; reduced: boolean; split: boolean },
): PosHit[] {
  const { bg, fg } = L;
  const now = opts.now;
  bg.clearRect(0, 0, W, POS_H);
  fg.clearRect(0, 0, W, POS_H);
  const first = cam.first;
  const n = visibleSlots(W) + 2;
  const lo = Math.floor(first) - 1;
  const hi = Math.ceil(first) + n;

  // ---------------------------------------------------------------- bands
  for (const band of frame.epochs) {
    if (band.lastSlot < lo || band.firstSlot > hi) continue;
    const x0 = colX(band.firstSlot, first) - POS_COL_W / 2;
    const x1 = colX(band.lastSlot, first) + POS_COL_W / 2;
    if (band.epoch % 2 === 0) {
      bg.fillStyle = theme.paper2;
      bg.globalAlpha = 0.42;
      bg.fillRect(x0, 0, x1 - x0, POS_STRIP_TOP);
      bg.globalAlpha = 1;
    }
    bg.strokeStyle = theme.ink3;
    bg.lineWidth = 1;
    bg.beginPath();
    bg.moveTo(Math.round(x0) + 0.5, 0);
    bg.lineTo(Math.round(x0) + 0.5, POS_STRIP_TOP);
    bg.stroke();

    const final = band.cp?.finalized;
    fg.font = `600 13px ${MONO}`;
    fg.textBaseline = "middle";
    fg.textAlign = "left";
    fg.fillStyle = theme.ink;
    const head = `EPOCH ${band.epoch}`;
    fg.fillText(head, x0 + 8, BAND_H / 2 + 2);
    const hw = fg.measureText(head).width;
    fg.font = `500 13px ${MONO}`;
    fg.fillStyle = final ? theme.green : theme.ink2;
    fg.fillText(`· ${epochLabel(band.cp)}`, x0 + 14 + hw, BAND_H / 2 + 2);
  }
  bg.strokeStyle = theme.ink3;
  bg.lineWidth = 1;
  bg.beginPath();
  bg.moveTo(0, BAND_H + 0.5);
  bg.lineTo(W, BAND_H + 0.5);
  bg.stroke();

  // ---------------------------------------------------------- slot ruler
  fg.font = `500 13px ${MONO}`;
  fg.textAlign = "center";
  fg.textBaseline = "middle";
  for (let s = Math.max(1, lo); s <= Math.min(frame.currentSlot + 1, hi); s++) {
    const isNow = s === frame.currentSlot;
    fg.fillStyle = isNow ? theme.ink : theme.ink2;
    fg.fillText(isNow ? `SLOT ${s} ◂` : `SLOT ${s}`, colX(s, first), SLOT_ROW_Y);
  }

  // --------------------------------------------------------- missed slots
  for (const s of frame.missed) {
    if (s < lo || s > hi) continue;
    const x = colX(s, first) - POS_CARD.w / 2;
    const y = LANE_Y[0] - POS_CARD.h / 2;
    bg.setLineDash([4, 4]);
    bg.strokeStyle = theme.ink3;
    bg.lineWidth = 1.5;
    bg.strokeRect(x + 0.5, y + 0.5, POS_CARD.w - 1, POS_CARD.h - 1);
    bg.setLineDash([]);
    fg.fillStyle = theme.ink2;
    fg.font = `500 13px ${MONO}`;
    fg.textAlign = "center";
    fg.fillText("MISSED", x + POS_CARD.w / 2, y + POS_CARD.h / 2);
  }

  const visible = frame.blocks.filter((b) => b.slot >= lo && b.slot <= hi);

  // -------------------------------------------------- drop-in timing (age)
  const dt = anim.lastNow > 0 ? Math.min(0.1, Math.max(0, (now - anim.lastNow) / 1000)) : 0;
  anim.lastNow = now;
  const laneEase = 1 - Math.exp(-dt * 8.5);

  if (anim.wavePending) {
    anim.wavePending = false;
    const ordered = [...visible].sort((a, b) => a.slot - b.slot || a.lane - b.lane);
    ordered.forEach((b, i) => anim.bornAt.set(b.block.id, now + 120 + i * 55));
  }
  for (const b of frame.blocks) {
    if (!anim.bornAt.has(b.block.id)) anim.bornAt.set(b.block.id, now);
    const ty = LANE_Y[b.lane];
    const curY = anim.blockY.get(b.block.id);
    if (curY === undefined || opts.reduced) {
      anim.blockY.set(b.block.id, ty);
    } else if (curY !== ty) {
      const nextY = Math.abs(ty - curY) < 0.4 ? ty : curY + (ty - curY) * laneEase;
      anim.blockY.set(b.block.id, nextY);
    }
  }
  if (anim.bornAt.size > 160) {
    const keep = new Set(visible.map((b) => b.block.id));
    for (const id of anim.bornAt.keys()) if (!keep.has(id)) anim.bornAt.delete(id);
    for (const id of anim.blockY.keys()) if (!keep.has(id)) anim.blockY.delete(id);
  }

  // ------------------------------------------------------------ parent links
  bg.lineWidth = 1.5;
  for (const b of visible) {
    if (b.parentSlot === null) continue;
    const age = now - (anim.bornAt.get(b.block.id) ?? now);
    if (!opts.reduced && age < 0) continue;
    const x1 = colX(b.slot, first) - POS_CARD.w / 2;
    const y1 = anim.blockY.get(b.block.id) ?? LANE_Y[b.lane];
    const x0 = colX(b.parentSlot, first) + POS_CARD.w / 2;
    const y0 = (b.block.parent ? anim.blockY.get(b.block.parent) : undefined) ?? LANE_Y[b.parentLane];
    bg.strokeStyle = b.lane === 1 ? theme.ink3 : theme.ink2;
    bg.beginPath();
    bg.moveTo(x0, y0);
    if (Math.abs(y0 - y1) < 0.5) bg.lineTo(x1, y1);
    else bg.bezierCurveTo((x0 + x1) / 2, y0, (x0 + x1) / 2, y1, x1, y1);
    bg.stroke();
  }

  // --------------------------------------------------------------- blocks
  const hits: PosHit[] = [];
  const centers = new Map<string, { x: number; y: number }>();
  anim.scene = [];
  for (const b of visible) {
    const cx = colX(b.slot, first);
    const cy = anim.blockY.get(b.block.id) ?? LANE_Y[b.lane];
    centers.set(b.block.id, { x: cx, y: cy });
    const age = now - (anim.bornAt.get(b.block.id) ?? now);
    const midLaneY = (LANE_Y[0] + LANE_Y[1]) / 2;
    const sb: SceneBlock = {
      id: b.block.id,
      x: cx,
      y: cy,
      w: POS_CARD.w,
      h: POS_CARD.h,
      kind:
        b.status === "genesis"
          ? "genesis"
          : b.lane === 1 || cy > midLaneY
            ? "competing"
            : b.slashedProposer && b.status !== "finalized"
              ? "private"
              : "main",
      final: b.status === "finalized",
      tamper: "none",
      payment: false,
      secretTx: false,
      selected: b.block.id === opts.hoverId,
      age: opts.reduced ? 10_000 : age,
    };
    anim.scene.push(sb);
    hits.push({ id: b.block.id, x: cx - POS_CARD.w / 2, y: cy - POS_CARD.h / 2, w: POS_CARD.w, h: POS_CARD.h });
    if (!opts.reduced && age < 0) continue;

    // Text rides the same downward drop-in as the WebGL body (screen +y is down).
    const t = opts.reduced ? 1 : easeOut(age / 520, 4);
    const dy = -(1 - t) * 24;
    fg.save();
    fg.globalAlpha = Math.min(1, 0.15 + t);
    if (!L.gl) {
      bg.save();
      bg.translate(0, dy);
      drawBody2D(bg, sb, theme);
      bg.restore();
    }
    drawPosBlockText(fg, b, cx - POS_CARD.w / 2, cy - POS_CARD.h / 2 + dy, theme, sb);
    fg.restore();

    // Justified / finalized ring pulse.
    if (!opts.reduced) {
      for (const f of opts.fx) {
        if ((f.kind !== "justified" && f.kind !== "finalized") || f.blockId !== b.block.id) continue;
        const ring = 1 - (now - f.realT) / 900;
        if (ring <= 0) continue;
        const grow = (1 - ring) * 12;
        fg.strokeStyle = f.kind === "finalized" ? theme.green : theme.ink;
        fg.globalAlpha = ring;
        fg.lineWidth = 2;
        fg.strokeRect(cx - POS_CARD.w / 2 - 5 - grow, cy - POS_CARD.h / 2 - 5 - grow, POS_CARD.w + 10 + grow * 2, POS_CARD.h + 10 + grow * 2);
        fg.globalAlpha = 1;
      }
    }
  }

  // -------------------------------------------- next slot: lottery ghost
  const nextSlot = frame.currentSlot + 1;
  const gx = colX(nextSlot, first);
  const gy = LANE_Y[0];
  const active = frame.validators.filter((v) => !v.slashed && v.online);
  const ghostVisible = nextSlot >= lo && nextSlot <= hi && gx < W + POS_CARD.w;
  anim.ghosts = [];
  if (ghostVisible) {
    bg.setLineDash([4, 4]);
    bg.strokeStyle = theme.ink2;
    bg.lineWidth = 1;
    bg.strokeRect(gx - POS_CARD.w / 2 + 0.5, gy - POS_CARD.h / 2 + 0.5, POS_CARD.w - 1, POS_CARD.h - 1);
    bg.setLineDash([]);
    anim.ghosts.push({
      key: "next",
      x: gx,
      y: gy - 6,
      w: POS_CARD.w,
      h: POS_CARD.h,
      height: nextSlot,
      secret: false,
      miners: active.map((v) => v.id),
    });
    if (!L.gl) {
      bg.save();
      bg.translate(gx, gy - 16);
      bg.rotate(opts.reduced ? 0.5 : now / 900);
      bg.strokeStyle = theme.ink;
      bg.lineWidth = 1.5;
      bg.strokeRect(-11, -11, 22, 22);
      bg.restore();
    }
    fg.font = `600 13px ${MONO}`;
    fg.textAlign = "center";
    fg.fillStyle = theme.ink;
    fg.fillText("LOTTERY…", gx, gy + POS_CARD.h / 2 - 12);
  }

  // -------------------------------------------------------- fork caption
  const lane1 = visible.filter((b) => b.lane === 1);
  const isRealFork =
    !opts.split &&
    lane1.some(
      (b) =>
        b.slot < frame.currentSlot ||
        visible.some((o) => o.block.id !== b.block.id && o.block.height === b.block.height),
    );
  const isPropagating =
    !opts.split &&
    !isRealFork &&
    (lane1.length > 0 ||
      visible.some((b) => b.lane === 0 && Math.abs((anim.blockY.get(b.block.id) ?? LANE_Y[0]) - LANE_Y[0]) > 4));
  const hasFork = opts.split || isRealFork || isPropagating;
  const caption = opts.split
    ? "SPLIT · OTHER GROUP'S BRANCH"
    : isRealFork
      ? "COMPETING BRANCH"
      : isPropagating
        ? "PROPAGATING TO V0…"
        : "PROPAGATING / COMPETING BRANCHES";
  fg.font = `500 13px ${MONO}`;
  fg.textAlign = "right";
  fg.textBaseline = "middle";
  const capW = fg.measureText(caption).width;
  bg.save();
  bg.fillStyle = theme.paper;
  bg.globalAlpha = 0.88;
  bg.fillRect(W - PAD_X - capW - 6, CAPTION_Y - 9, capW + 10, 18);
  bg.restore();
  fg.fillStyle = hasFork ? theme.ink2 : theme.ink3;
  fg.fillText(caption, W - PAD_X, CAPTION_Y);

  // ------------------------------------------------------ validator strip
  // The lottery pointers break around the caption instead of crossing it.
  drawValidatorStrip(L, frame, anim, theme, W, gx, gy, ghostVisible, opts, [W - PAD_X - capW - 6, W - PAD_X + 6]);

  // ------------------------------------------------------- vote squares
  anim.packets = [];
  if (!opts.reduced) {
    for (const f of opts.fx) {
      if (f.kind !== "proposed") continue;
      const target = centers.get(f.blockId);
      if (!target) continue;
      const proposer = frame.validators.find((v) => v.id === f.proposer);
      const group = proposer?.group ?? 0;
      frame.validators.forEach((v, i) => {
        if (v.slashed || !v.online || v.group !== group) return;
        const card = anim.cards.get(v.id);
        if (!card) return;
        const u = (now - f.realT - VOTE_DELAY_MS - i * 45) / VOTE_FLIGHT_MS;
        if (u <= 0 || u >= 1) return;
        const e = easeOut(u, 2.4);
        const sx = card.x + card.w / 2;
        const sy = card.y;
        const tx = target.x + (i - 1.5) * 9;
        const ty = target.y + POS_CARD.h / 2 + 4;
        const x = sx + (tx - sx) * e;
        const y = sy + (ty - sy) * e - Math.sin(Math.PI * e) * 26;
        const alpha = u < 0.12 ? u / 0.12 : u > 0.82 ? (1 - u) / 0.18 : 1;
        anim.packets.push({ x, y, size: 7, alpha, rot: e * Math.PI, color: "ink" });
      });
    }
    if (!L.gl) {
      for (const p of anim.packets) {
        fg.save();
        fg.globalAlpha = p.alpha;
        fg.translate(p.x, p.y);
        fg.rotate(p.rot);
        fg.fillStyle = theme.ink;
        fg.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
        fg.restore();
      }
    }
  }

  return hits;
}

function drawValidatorStrip(
  L: PosLayers,
  frame: PosFrame,
  anim: PosAnim,
  theme: Theme,
  W: number,
  ghostX: number,
  ghostY: number,
  ghostVisible: boolean,
  opts: { fx: PosFx[]; now: number; reduced: boolean; split: boolean },
  captionSpan: [number, number],
): void {
  const { bg, fg } = L;
  const now = opts.now;
  bg.strokeStyle = theme.ink;
  bg.lineWidth = 2;
  bg.beginPath();
  bg.moveTo(0, POS_STRIP_TOP + 1);
  bg.lineTo(W, POS_STRIP_TOP + 1);
  bg.stroke();

  const rects = validatorCardRects(frame.validators.length, W);
  anim.cards = new Map(frame.validators.map((v, i) => [v.id, rects[i]]));
  anim.cubes = [];

  fg.textBaseline = "middle";
  const showSplit = opts.split && rects.length >= 4 && new Set(frame.validators.map((v) => v.group)).size > 1;
  if (showSplit) {
    const pctA = Math.round(
      frame.validators.filter((v) => !v.slashed && v.group === 0).reduce((s, v) => s + v.share, 0) * 100,
    );
    const pctB = Math.round(
      frame.validators.filter((v) => !v.slashed && v.group === 1).reduce((s, v) => s + v.share, 0) * 100,
    );
    const midX = (rects[1].x + rects[1].w + rects[2].x) / 2;
    const lineX = Math.round(midX + 2) + 0.5;

    // Vertical dashed red partition divider between Group A (V0+V1) and Group B (V2+V3).
    bg.save();
    bg.strokeStyle = theme.red;
    bg.lineWidth = 2;
    bg.setLineDash([4, 4]);
    bg.beginPath();
    bg.moveTo(lineX, POS_STRIP_TOP + 24);
    bg.lineTo(lineX, POS_H - 6);
    bg.stroke();
    bg.restore();

    // Centered ✂ SPLIT pill in the strip header band.
    const pill = "✂ SPLIT";
    fg.font = `700 12.5px ${MONO}`;
    const pillW = fg.measureText(pill).width + 14;
    const pillH = 18;
    const pillX = midX - pillW / 2;
    const pillY = POS_STRIP_TOP + 15 - pillH / 2;
    fg.fillStyle = theme.paper;
    fg.fillRect(pillX, pillY, pillW, pillH);
    fg.strokeStyle = theme.red;
    fg.lineWidth = 1.5;
    fg.strokeRect(pillX + 0.5, pillY + 0.5, pillW - 1, pillH - 1);
    fg.fillStyle = theme.red;
    fg.textAlign = "center";
    fg.fillText(pill, midX, POS_STRIP_TOP + 15);

    const sideMax = Math.max(60, pillX - rects[0].x - 10);
    fg.fillStyle = theme.ink;
    fg.textAlign = "left";
    fitText(
      fg,
      [
        [`■ Group A (V0+V1) · ${pctA}%`, `600 13.5px ${MONO}`],
        [`■ Group A · ${pctA}%`, `600 13px ${MONO}`],
      ],
      rects[0].x,
      POS_STRIP_TOP + 15,
      sideMax,
    );
    fg.fillStyle = theme.ink2;
    fg.textAlign = "right";
    fitText(
      fg,
      [
        [`■ Group B (V2+V3) · ${pctB}%`, `600 13.5px ${MONO}`],
        [`■ Group B · ${pctB}%`, `600 13px ${MONO}`],
      ],
      rects[3].x + rects[3].w,
      POS_STRIP_TOP + 15,
      sideMax,
    );
  } else {
    fg.font = `600 13.5px ${MONO}`;
    fg.textAlign = "left";
    fg.fillStyle = theme.ink;
    fg.fillText(W > 560 ? "■ Validators — stake decides the lottery" : "■ Validators", 12, POS_STRIP_TOP + 15);
  }

  // Dashed lottery pointers: every active validator is a candidate for the next slot.
  if (ghostVisible) {
    bg.lineWidth = 1;
    bg.setLineDash([2, 4]);
    bg.lineDashOffset = opts.reduced ? 0 : -now / 50;
    frame.validators.forEach((v, i) => {
      if (v.slashed || !v.online) return;
      const r = rects[i];
      const sx = r.x + r.w / 2;
      const midY = POS_STRIP_TOP - 13 + i * 3;
      bg.strokeStyle = theme.ink;
      bg.globalAlpha = 0.18 + v.share * 0.6;
      bg.beginPath();
      bg.moveTo(sx, r.y);
      bg.lineTo(sx, midY);
      bg.lineTo(ghostX, midY);
      if (ghostX >= captionSpan[0] && ghostX <= captionSpan[1]) {
        bg.lineTo(ghostX, CAPTION_Y + 10);
        bg.moveTo(ghostX, CAPTION_Y - 10);
      }
      bg.lineTo(ghostX, ghostY + POS_CARD.h / 2 + 2);
      bg.stroke();
    });
    bg.setLineDash([]);
    bg.lineDashOffset = 0;
    bg.globalAlpha = 1;
  }

  frame.validators.forEach((v, i) => drawValidatorCard(L, v, rects[i], frame, anim, theme, opts));
}

function drawValidatorCard(
  L: PosLayers,
  v: PosValidatorView,
  r: CardRect,
  frame: PosFrame,
  anim: PosAnim,
  theme: Theme,
  opts: { fx: PosFx[]; now: number; reduced: boolean },
): void {
  const { bg, fg } = L;
  const now = opts.now;
  const proposed = [...opts.fx]
    .reverse()
    .find((e): e is Extract<PosFx, { kind: "proposed" }> => e.kind === "proposed" && e.proposer === v.id && now - e.realT < FLASH_MS);
  const slashFx = opts.fx.find((e) => e.kind === "slashed" && e.validator === v.id && now - e.realT < FLASH_MS * 1.4);
  const flash = opts.reduced ? 0 : proposed ? 1 - (now - proposed.realT) / FLASH_MS : 0;
  const slashPulse = opts.reduced || !slashFx ? 0 : 1 - (now - slashFx.realT) / (FLASH_MS * 1.4);
  const lit = flash > 0.01 && !v.slashed;
  const pulse = Math.pow(Math.max(flash, slashPulse), 0.85);

  bg.fillStyle = theme.shadow;
  bg.fillRect(r.x + 4, r.y + 4, r.w, r.h);
  bg.save();
  if (slashPulse > 0.01) {
    bg.shadowColor = theme.red;
    bg.shadowBlur = 22 * pulse;
  } else if (lit) {
    bg.shadowColor = theme.green;
    bg.shadowBlur = 12 * pulse;
  }
  bg.fillStyle = theme.card;
  bg.fillRect(r.x, r.y, r.w, r.h);
  bg.restore();
  if (lit) {
    bg.save();
    bg.fillStyle = theme.green;
    bg.globalAlpha = (theme.dark ? 0.18 : 0.1) * pulse;
    bg.fillRect(r.x, r.y, r.w, r.h);
    bg.restore();
  }
  if (v.slashed) {
    bg.save();
    bg.fillStyle = theme.red;
    bg.globalAlpha = theme.dark ? 0.16 : 0.08;
    bg.fillRect(r.x, r.y, r.w, r.h);
    bg.restore();
  }
  if (slashPulse > 0.01) {
    const expand = (1 - slashPulse) * 16;
    bg.save();
    bg.strokeStyle = theme.red;
    bg.globalAlpha = slashPulse * 0.7;
    bg.lineWidth = 2 * slashPulse + 0.6;
    bg.strokeRect(r.x - expand, r.y - expand, r.w + expand * 2, r.h + expand * 2);
    bg.restore();
  }
  bg.strokeStyle = v.slashed ? theme.red : lit ? theme.green : theme.dark ? "#a6a29a" : theme.ink;
  bg.lineWidth = v.slashed || lit ? 2.5 : 2;
  if (!v.online) bg.setLineDash([5, 4]);
  bg.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
  bg.setLineDash([]);

  const ink = theme.ink;
  const sub = theme.ink2;
  const Lx = r.x + 12;
  const R = r.x + r.w - 12;

  // Header: mark, name, spinning cube (GL) on the right.
  drawMark(fg, v.id, Lx + 5, r.y + 18, 10, theme);
  const maxInitial = Math.max(1, ...frame.validators.map((x) => x.initialStake));
  const cubeSize = 14 + 14 * Math.sqrt(v.stake / maxInitial);
  // The spinning cube's corners sweep about 0.75 × its size from its centre (R - 12).
  const nameMax = R - 12 - cubeSize * 0.75 - 10 - (Lx + 18);
  fg.fillStyle = ink;
  fg.textAlign = "left";
  fitText(
    fg,
    [
      [`Validator ${v.id}`, `700 17px ${DISPLAY}`],
      [`Validator ${v.id}`, `700 15px ${DISPLAY}`],
      [`V${v.id}`, `700 17px ${DISPLAY}`],
    ],
    Lx + 18,
    r.y + 19,
    nameMax,
  );
  anim.cubes.push({
    id: v.id,
    x: R - 12,
    y: r.y + 19,
    size: cubeSize,
    share: v.share,
    secret: v.slashed,
    offline: !v.online || v.slashed,
    flash: Math.max(lit ? flash : 0, slashPulse),
    flashTone: v.slashed ? "red" : "green",
  });
  if (!L.gl) {
    bg.save();
    bg.translate(R - 12, r.y + 19);
    bg.rotate(!v.online || v.slashed || opts.reduced ? 0 : (now / 1000) * (0.6 + v.share * 6));
    bg.strokeStyle = v.slashed ? theme.red : lit ? theme.green : ink;
    bg.lineWidth = 1.5;
    bg.strokeRect(-cubeSize / 4, -cubeSize / 4, cubeSize / 2, cubeSize / 2);
    bg.restore();
  }

  // Stake readout + share.
  const inner = R - Lx;
  fg.font = `600 14.5px ${MONO}`;
  fg.textAlign = "right";
  fg.fillStyle = sub;
  const shareText = v.slashed ? "out" : `${Math.round(v.share * 100)}%`;
  fg.fillText(shareText, R, r.y + 42);
  const shareW = fg.measureText(shareText).width + 10;
  fg.textAlign = "left";
  fg.fillStyle = v.slashed ? theme.red : ink;
  fitText(
    fg,
    v.slashed
      ? [
          [`◆ Slashed · ${v.stake}`, `600 14.5px ${MONO}`],
          [`◆ ${v.stake} left`, `600 14.5px ${MONO}`],
        ]
      : [
          [`${v.stake} staked`, `600 14.5px ${MONO}`],
          [`${v.stake}`, `600 14.5px ${MONO}`],
        ],
    Lx,
    r.y + 42,
    inner - shareW,
  );

  // Stake cells (20 = all initial stake); burned cells struck through in red.
  const cells = 20;
  const total = Math.max(1, frame.totalInitialStake);
  const live = Math.round((v.stake / total) * cells);
  const burned = Math.max(0, Math.round((v.initialStake / total) * cells) - live);
  const cw = (R - Lx - (cells - 1) * 2) / cells;
  for (let i = 0; i < cells; i++) {
    const cx = Lx + i * (cw + 2);
    if (i < live) {
      fg.fillStyle = v.slashed ? theme.red : ink;
      fg.fillRect(cx, r.y + 52, cw, 9);
    } else if (i < live + burned) {
      fg.strokeStyle = theme.red;
      fg.lineWidth = 1.5;
      fg.beginPath();
      fg.moveTo(cx, r.y + 61);
      fg.lineTo(cx + cw, r.y + 52);
      fg.stroke();
      fg.strokeRect(cx + 0.5, r.y + 52.5, cw - 1, 8);
    } else {
      fg.strokeStyle = sub;
      fg.lineWidth = 1;
      fg.globalAlpha = 0.6;
      fg.strokeRect(cx + 0.5, r.y + 52.5, cw - 1, 8);
      fg.globalAlpha = 1;
    }
  }

  // Status lines (two at most), each fitted to the card.
  const strong = `600 14.5px ${MONO}`;
  const small = `600 13px ${MONO}`;
  const quiet = `500 13.5px ${MONO}`;
  const quietSmall = `500 12.5px ${MONO}`;
  let top: Array<[string, string]>;
  let bottom: Array<[string, string]> | null;
  let topColor = ink;
  if (proposed && lit) {
    const b = frame.blocks.find((x) => x.block.id === proposed.blockId);
    const h = `#${String(b?.block.height ?? 0).padStart(3, "0")}`;
    topColor = theme.green;
    top = [[`Proposed ${h} ✓`, strong], [`${h} ✓`, strong]];
    bottom = [["Others vote on it…", quiet], ["Others vote…", quiet], ["Voting…", quietSmall]];
  } else if (v.slashed) {
    topColor = theme.red;
    top = [["Caught double-voting", strong], ["Double-voted", strong], ["Double-voted", small]];
    bottom = [["No more turns or votes", quiet], ["No more turns", quiet], ["Ejected", quietSmall]];
  } else if (!v.online) {
    topColor = sub;
    top = [["Offline", strong]];
    bottom = null;
  } else {
    const groups = new Set(frame.validators.map((x) => x.group)).size;
    top = [["In the lottery", strong], ["In lottery", strong], ["In lottery", small]];
    bottom =
      groups > 1
        ? [[`Split · Group ${v.group === 0 ? "A" : "B"}`, quiet], [`Group ${v.group === 0 ? "A" : "B"}`, quietSmall]]
        : [["Votes every slot", quiet], ["Votes each slot", quietSmall], ["Votes", quietSmall]];
  }
  fg.textAlign = "left";
  fg.fillStyle = topColor;
  fitText(fg, top, Lx, r.y + 77, inner);
  if (bottom) {
    fg.fillStyle = sub;
    fitText(fg, bottom, Lx, r.y + 94, inner);
  }
}

function drawPosBlockText(
  ctx: CanvasRenderingContext2D,
  b: PosSceneBlock,
  x: number,
  y: number,
  theme: Theme,
  sb: SceneBlock,
): void {
  const w = POS_CARD.w;
  const h = POS_CARD.h;
  const look = blockLook(sb, theme);
  const fg = look.text;
  const final = b.status === "finalized" || b.status === "genesis";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";

  if (b.status === "justified") {
    // Thick justified rule on top of the WebGL body.
    ctx.strokeStyle = theme.dark ? "#a6a29a" : theme.ink;
    ctx.lineWidth = 3.5;
    ctx.strokeRect(x + 1.75, y + 1.75, w - 3.5, h - 3.5);
  }

  if (b.status === "genesis") {
    ctx.fillStyle = fg;
    ctx.font = `600 13px ${MONO}`;
    ctx.textAlign = "center";
    ctx.fillText("GENESIS", x + w / 2, y + h / 2);
    return;
  }

  drawMark(ctx, b.proposer, x + 14, y + 16, 11, final && b.proposer !== 3 ? { ...theme, miners: theme.miners.map(() => fg) } : theme);
  ctx.fillStyle = fg;
  ctx.font = `500 13.5px ${MONO}`;
  ctx.fillText(`V${b.proposer}`, x + 25, y + 17);

  ctx.font = `700 18px ${DISPLAY}`;
  ctx.fillText(`#${String(b.block.height).padStart(3, "0")}`, x + 9, y + 41);

  ctx.font = `400 13.5px ${MONO}`;
  ctx.fillStyle = final ? fg : theme.ink2;
  ctx.fillText(b.block.id.slice(0, 7), x + 9, y + 63);

  if (b.checkpoint) {
    ctx.fillStyle = theme.ink;
    ctx.font = `600 12.5px ${MONO}`;
    ctx.textAlign = "center";
    ctx.fillText("⚑ CHECKPOINT", x + w / 2, y - 12);
  }
  const chip =
    b.status === "finalized"
      ? "FINAL"
      : b.status === "justified"
        ? "JUSTIFIED"
        : null;
  if (chip) {
    ctx.font = `600 12.5px ${MONO}`;
    const cw = ctx.measureText(chip).width + 10;
    const chx = x + w / 2 - cw / 2;
    const chy = y + h + 5;
    ctx.fillStyle = b.status === "finalized" ? theme.green : theme.ink;
    ctx.fillRect(chx, chy, cw, 17);
    ctx.fillStyle = theme.dark ? theme.paper : theme.card;
    ctx.textAlign = "center";
    ctx.fillText(chip, x + w / 2, chy + 9);
  }
  if (b.slashedProposer) {
    ctx.font = `600 13.5px ${MONO}`;
    ctx.fillStyle = theme.red;
    ctx.textAlign = "right";
    ctx.fillText("◆", x + w - 7, y + 17);
  }
}
