/**
 * Layered renderer for the PBFT lab, on the same three-layer stack as the
 * PoW chain and the PoS timeline (2D background · three.js · 2D text):
 *
 *   bg  — full-mesh links, replica card bodies, phase-ladder boxes, chain links.
 *   gl  — ChainScene: one spinning cube per replica, flying message squares,
 *         tilting drop-in of committed blocks, the spinning "VOTING…" cube.
 *   fg  — labels, PRIMARY chips, vote cells, block text.
 *
 * Without WebGL the same scene is painted in 2D. Palette follows PoW/PoS:
 * ink for everything structural, green only for COMMIT / finality / a reached
 * quorum, red only for faulty replicas and their messages.
 *
 * Teaching focus: the page "watches" one replica. The leader's proposals and
 * the votes arriving at the watched replica fly at full strength; the rest of
 * the all-to-all traffic is drawn as faint dots, so the N² cost stays visible
 * without drowning the story.
 */
import type { Theme } from "../colors";
import type { PbftFx, PbftPacket } from "../sim/pbftController";
import { blockLook, drawBody2D, DISPLAY, MONO, type Ghost, type SceneBlock } from "./drawChain";
import type { MinerCube, Packet } from "./drawMiners";
import { quorumSentence, strategyWord, type PbftFrame } from "./pbftFrame";

export const PBFT_H = 500;
export const PBFT_CARD = { w: 76, h: 68 };
const COL_W = 96;
const PAD_X = 14;
const CHAIN_TOP = 356;
const CHAIN_Y = 438;
const RING_CY = 180;
const WIDE = 760;
const FLASH_MS = 1300;

export interface PbftHit {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PbftLayers {
  bg: CanvasRenderingContext2D;
  fg: CanvasRenderingContext2D;
  gl: boolean;
}

export interface NodeRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PbftAnim {
  bornAt: Map<string, number>;
  wavePending: boolean;
  scene: SceneBlock[];
  ghosts: Ghost[];
  cubes: MinerCube[];
  packets: Packet[];
  nodes: Map<number, NodeRect>;
}

export function newPbftAnim(): PbftAnim {
  return { bornAt: new Map(), wavePending: true, scene: [], ghosts: [], cubes: [], packets: [], nodes: new Map() };
}

/** Ring geometry: centre, radius and node size for N replicas at width W. */
export function ringLayout(n: number, W: number): { cx: number; cy: number; r: number; node: number; centers: Array<{ x: number; y: number }> } {
  const left = W >= WIDE ? W * 0.5 : W;
  const cx = left / 2 + 6;
  const r = n <= 4 ? 112 : 124;
  const node = n <= 4 ? 62 : 52;
  const centers = Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return { x: cx + r * Math.cos(a), y: RING_CY + r * Math.sin(a) };
  });
  return { cx, cy: RING_CY, r, node, centers };
}

const easeOut = (t: number, p = 3) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), p);
const BEND: Record<PbftPacket["kind"], number> = { "pre-prepare": 0, prepare: 12, commit: -12, "view-change": 22, "new-view": 22 };
const SIZE: Record<PbftPacket["kind"], number> = { "pre-prepare": 11, prepare: 8, commit: 8, "view-change": 8, "new-view": 9 };
/** Background traffic (not addressed to the watched replica). */
const FAINT_SIZE = 4;
const FAINT_ALPHA = 0.16;

export function drawPbft(
  L: PbftLayers,
  frame: PbftFrame,
  W: number,
  theme: Theme,
  anim: PbftAnim,
  opts: { hoverId: string | null; fx: PbftFx[]; packets: PbftPacket[]; simNow: number; now: number; reduced: boolean },
): PbftHit[] {
  const { bg, fg } = L;
  bg.clearRect(0, 0, W, PBFT_H);
  fg.clearRect(0, 0, W, PBFT_H);
  const ring = ringLayout(frame.n, W);

  drawRing(L, frame, ring, theme, anim, opts);
  drawPackets(L, ring.centers, frame.viewNode, theme, anim, opts);
  if (W >= WIDE) drawLadder(L, frame, W * 0.5 + 10, W - PAD_X, theme, opts);
  return drawChainStrip(L, frame, W, theme, anim, opts);
}

// ------------------------------------------------------------------ ring

function drawRing(
  L: PbftLayers,
  frame: PbftFrame,
  ring: ReturnType<typeof ringLayout>,
  theme: Theme,
  anim: PbftAnim,
  opts: { fx: PbftFx[]; now: number; reduced: boolean },
): void {
  const { bg, fg } = L;
  const now = opts.now;
  fg.font = `600 13.5px ${MONO}`;
  fg.textAlign = "left";
  fg.textBaseline = "middle";
  fg.fillStyle = theme.ink;
  fg.fillText(`■ Watching R${frame.viewNode}`, 12, 18);
  fg.font = `500 13px ${MONO}`;
  fg.fillStyle = theme.ink2;
  fg.fillText("click one to switch", 12, 36);

  // Full mesh: every pair of replicas has a link.
  bg.strokeStyle = theme.ink3;
  bg.lineWidth = 1;
  bg.globalAlpha = 0.45;
  for (let i = 0; i < ring.centers.length; i++) {
    for (let j = i + 1; j < ring.centers.length; j++) {
      const a = ring.centers[i];
      const b = ring.centers[j];
      bg.beginPath();
      bg.moveTo(a.x, a.y);
      bg.lineTo(b.x, b.y);
      bg.stroke();
    }
  }
  bg.globalAlpha = 1;

  const lastFinal = [...opts.fx].reverse().find((f) => f.kind === "finalized" && now - f.realT < FLASH_MS);
  const flashAll = !opts.reduced && lastFinal ? 1 - (now - lastFinal.realT) / FLASH_MS : 0;
  const vc = [...opts.fx].reverse().find((f): f is Extract<PbftFx, { kind: "view-change" }> => f.kind === "view-change" && now - f.realT < 1400);

  anim.cubes = [];
  anim.nodes = new Map();
  frame.nodes.forEach((n, i) => {
    const c = ring.centers[i];
    const s = ring.node;
    const r = { x: c.x - s / 2, y: c.y - s / 2, w: s, h: s };
    anim.nodes.set(n.id, r);
    const lit = flashAll > 0.01 && !n.faulty;

    bg.fillStyle = theme.shadow;
    bg.fillRect(r.x + 4, r.y + 4, r.w, r.h);
    bg.save();
    if (lit) {
      bg.shadowColor = theme.green;
      bg.shadowBlur = 12 * flashAll;
    }
    bg.fillStyle = lit ? theme.cardFinal : theme.card;
    bg.fillRect(r.x, r.y, r.w, r.h);
    bg.restore();
    if (n.faulty) {
      bg.save();
      bg.fillStyle = theme.red;
      bg.globalAlpha = theme.dark ? 0.16 : 0.08;
      bg.fillRect(r.x, r.y, r.w, r.h);
      bg.restore();
    }
    bg.strokeStyle = n.faulty ? theme.red : lit ? theme.green : theme.dark ? "#a6a29a" : theme.ink;
    bg.lineWidth = n.isPrimary ? 3.5 : 2;
    if (!n.online) bg.setLineDash([5, 4]);
    bg.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
    bg.setLineDash([]);

    // Watched replica: a dashed ink frame a few px outside the card.
    if (n.id === frame.viewNode) {
      bg.save();
      bg.strokeStyle = theme.ink;
      bg.lineWidth = 1.5;
      bg.setLineDash([4, 3]);
      bg.lineDashOffset = opts.reduced ? 0 : -now / 60;
      bg.strokeRect(r.x - 7.5, r.y - 7.5, r.w + 15, r.h + 15);
      bg.restore();
    }

    // New leader pulse after a view change.
    if (vc && vc.primary === n.id && !opts.reduced) {
      const k = 1 - (now - vc.realT) / 1400;
      const grow = (1 - k) * 18;
      bg.save();
      bg.strokeStyle = theme.ink;
      bg.globalAlpha = k;
      bg.lineWidth = 2;
      bg.strokeRect(r.x - 4 - grow, r.y - 4 - grow, r.w + 8 + grow * 2, r.h + 8 + grow * 2);
      bg.restore();
    }

    anim.cubes.push({
      id: n.id,
      x: c.x,
      y: c.y,
      size: s * 0.5,
      share: n.isPrimary ? 0.32 : 0.12,
      secret: n.faulty,
      offline: !n.online,
      flash: lit ? flashAll : 0,
      flashTone: "green",
    });
    if (!L.gl) {
      bg.save();
      bg.translate(c.x, c.y);
      bg.rotate(!n.online || opts.reduced ? 0.4 : (now / 1000) * (n.isPrimary ? 2 : 1.2));
      bg.strokeStyle = n.faulty ? theme.red : lit && !theme.dark ? theme.paper : theme.ink;
      bg.lineWidth = 1.5;
      bg.strokeRect(-s / 6, -s / 6, s / 3, s / 3);
      bg.restore();
    }

    // Name + status under the node; PRIMARY chip above it.
    fg.textAlign = "center";
    fg.font = `700 14px ${DISPLAY}`;
    fg.fillStyle = n.faulty ? theme.red : theme.ink;
    const word = strategyWord(n);
    const below = n.id === frame.viewNode ? 20 : 14;
    fg.fillText(n.faulty ? `R${n.id} · ${word}` : n.id === frame.viewNode ? `R${n.id} · watched` : `R${n.id}`, c.x, r.y + r.h + below);
    if (n.isPrimary) {
      fg.font = `600 13px ${MONO}`;
      const label = "LEADER";
      const cw = fg.measureText(label).width + 10;
      fg.fillStyle = n.faulty ? theme.red : theme.ink;
      const chipY = r.y - (n.id === frame.viewNode ? 28 : 22);
      fg.fillRect(c.x - cw / 2, chipY, cw, 17);
      fg.fillStyle = theme.dark ? theme.paper : theme.card;
      fg.fillText(label, c.x, chipY + 9);
    }
  });
}

// --------------------------------------------------------------- packets

function drawPackets(
  L: PbftLayers,
  centers: Array<{ x: number; y: number }>,
  watched: number,
  theme: Theme,
  anim: PbftAnim,
  opts: { packets: PbftPacket[]; simNow: number; reduced: boolean },
): void {
  anim.packets = [];
  if (opts.reduced) return;
  for (const p of opts.packets) {
    const span = Math.max(1, p.arriveT - p.sendT);
    const u = (opts.simNow - p.sendT) / span;
    if (u <= 0 || u >= 1) continue;
    const a = centers[p.from];
    const b = centers[p.to];
    if (!a || !b) continue;
    const e = easeOut(u, 1.6);
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const bend = BEND[p.kind];
    const qx = mx + (-dy / len) * bend;
    const qy = my + (dx / len) * bend;
    const x = (1 - e) * (1 - e) * a.x + 2 * (1 - e) * e * qx + e * e * b.x;
    const y = (1 - e) * (1 - e) * a.y + 2 * (1 - e) * e * qy + e * e * b.y;
    const fade = u < 0.15 ? u / 0.15 : u > 0.85 ? (1 - u) / 0.15 : 1;
    const color: Packet["color"] = p.faulty ? "red" : p.kind === "commit" ? "green" : "ink";
    // Highlighted: the leader's proposals, a new leader's announcement, and
    // every vote arriving at the watched replica. Everything else is background.
    const key = p.kind === "pre-prepare" || p.kind === "new-view" || p.to === watched;
    const item: Packet = key
      ? { x, y, size: SIZE[p.kind], alpha: fade, rot: e * Math.PI, color }
      : { x, y, size: FAINT_SIZE, alpha: FAINT_ALPHA * fade, rot: 0, color };
    // Faint first so highlighted squares always sit on top.
    if (key) anim.packets.push(item);
    else anim.packets.unshift(item);
  }
  if (!L.gl) {
    for (const p of anim.packets) {
      L.fg.save();
      L.fg.globalAlpha = p.alpha;
      L.fg.translate(p.x, p.y);
      L.fg.rotate(p.rot);
      L.fg.fillStyle = theme[p.color];
      L.fg.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
      L.fg.restore();
    }
  }
}

// ---------------------------------------------------------- phase ladder

function drawLadder(
  L: PbftLayers,
  frame: PbftFrame,
  x0: number,
  x1: number,
  theme: Theme,
  opts: { fx: PbftFx[]; now: number; reduced: boolean },
): void {
  const { bg, fg } = L;
  const round = frame.round;
  const q = frame.quorum;
  const w = x1 - x0;
  fg.textBaseline = "middle";
  fg.textAlign = "left";
  fg.font = `600 13.5px ${MONO}`;
  fg.fillStyle = theme.ink;
  fg.fillText(`ROUND #${String(round?.seq ?? 0).padStart(3, "0")} · AS R${frame.viewNode} SEES IT`, x0, 18);
  fg.textAlign = "right";
  fg.font = `500 13px ${MONO}`;
  fg.fillStyle = theme.ink2;
  fg.fillText(`View ${round?.view ?? 0}`, x1, 18);

  const lastFinal = [...opts.fx].reverse().find((f): f is Extract<PbftFx, { kind: "finalized" }> => f.kind === "finalized" && opts.now - f.realT < 1600);
  const inVc = Boolean(round?.inViewChange);
  const prepares = round?.prepares ?? 0;
  const commits = round?.commits ?? 0;
  const step = inVc ? -1 : !round?.blockId ? 0 : prepares < q ? 1 : commits < q ? 2 : 3;

  const me = `R${frame.viewNode}`;
  const rows: Array<{ title: string; sub: string; votes?: number }> = [
    { title: "1 PRE-PREPARE", sub: round?.blockId ? `Leader R${frame.primary} sent the block` : `Waiting for leader R${frame.primary}…` },
    { title: "2 PREPARE", sub: `${me} collects “I saw it too”`, votes: prepares },
    { title: "3 COMMIT", sub: `${me} collects “ready to write”`, votes: commits },
    {
      title: "FINAL",
      sub: lastFinal ? `Block #${String(lastFinal.seq).padStart(3, "0")} final ✓` : `Needs ${q} commits · no undo`,
    },
  ];
  const top = 36;
  const rh = 56;
  const gap = 8;
  rows.forEach((row, i) => {
    const y = top + i * (rh + gap);
    const activeRow = i === step || (i === 3 && Boolean(lastFinal));
    const done = step > i && !inVc;
    bg.fillStyle = i === 3 && lastFinal ? theme.cardFinal : theme.card;
    bg.globalAlpha = inVc ? 0.45 : 1;
    bg.fillRect(x0, y, w, rh);
    bg.strokeStyle = i === 3 && lastFinal ? theme.green : activeRow ? theme.ink : theme.ink3;
    bg.lineWidth = activeRow ? 2.5 : 1;
    bg.strokeRect(x0 + 0.5, y + 0.5, w - 1, rh - 1);
    bg.globalAlpha = 1;

    const ink = i === 3 && lastFinal && !theme.dark ? theme.paper : theme.ink;
    fg.globalAlpha = inVc ? 0.45 : 1;
    fg.textAlign = "left";
    fg.font = `700 14px ${DISPLAY}`;
    fg.fillStyle = ink;
    fg.fillText(done ? `${row.title} ✓` : row.title, x0 + 12, y + 18);
    fg.font = `500 13px ${MONO}`;
    fg.fillStyle = i === 3 && lastFinal ? (theme.dark ? theme.green : theme.paper) : theme.ink2;
    fg.fillText(row.sub, x0 + 12, y + 39);

    if (row.votes !== undefined) {
      // One cell per replica; the quorum line sits after cell q. Cells are ink
      // while counting and turn green once the quorum is reached.
      const reached = row.votes >= q;
      const cells = frame.n;
      const cw = 13;
      const cg = 4;
      const cx0 = x1 - 12 - cells * cw - (cells - 1) * cg;
      for (let c = 0; c < cells; c++) {
        const cx = cx0 + c * (cw + cg);
        if (c < row.votes) {
          fg.fillStyle = reached ? theme.green : theme.ink;
          fg.fillRect(cx, y + 12, cw, 13);
        } else {
          fg.strokeStyle = theme.ink3;
          fg.lineWidth = 1;
          fg.strokeRect(cx + 0.5, y + 12.5, cw - 1, 12);
        }
      }
      const qx = cx0 + q * (cw + cg) - cg / 2;
      fg.strokeStyle = theme.ink;
      fg.lineWidth = 2;
      fg.beginPath();
      fg.moveTo(qx, y + 8);
      fg.lineTo(qx, y + 29);
      fg.stroke();
      fg.textAlign = "right";
      fg.font = `600 13px ${MONO}`;
      fg.fillStyle = reached ? theme.green : theme.ink2;
      fg.fillText(`${Math.min(row.votes, frame.n)}/${q}`, x1 - 12, y + 40);
    }
    fg.globalAlpha = 1;
  });

  if (inVc && round) {
    const y = top + rh + gap - 4;
    const h = rh * 2 + gap + 8;
    bg.fillStyle = theme.card;
    bg.fillRect(x0 + 18, y, w - 36, h);
    bg.strokeStyle = theme.ink;
    bg.lineWidth = 2.5;
    bg.strokeRect(x0 + 19, y + 1, w - 38, h - 2);
    fg.textAlign = "center";
    fg.font = `700 15px ${DISPLAY}`;
    fg.fillStyle = theme.ink;
    const next = round.viewChangeTarget % frame.n;
    fg.fillText(`VIEW CHANGE → leader R${next}`, x0 + w / 2, y + h / 2 - 12);
    fg.font = `500 13px ${MONO}`;
    fg.fillStyle = theme.ink2;
    fg.fillText(`Votes to replace the leader: ${round.viewChangeVotes}/${q}`, x0 + w / 2, y + h / 2 + 12);
  }

  // Quorum rule and the current verdict.
  const fy = top + 4 * (rh + gap) + 6;
  fg.textAlign = "left";
  fg.font = `500 13px ${MONO}`;
  fg.fillStyle = theme.ink2;
  fg.fillText(`N=${frame.n} · f=${frame.f} · ${quorumSentence(frame.n, frame.f, q)}`, x0, fy, w);
  const over = frame.faultyCount > frame.f;
  fg.font = `600 13px ${MONO}`;
  fg.fillStyle = frame.faultyCount === 0 ? theme.ink2 : over ? theme.red : theme.green;
  fg.fillText(
    frame.faultyCount === 0
      ? "Faulty now: 0"
      : over
        ? `Faulty now: ${frame.faultyCount} > f → no quorum, safe stall`
        : `Faulty now: ${frame.faultyCount} ≤ f → still works`,
    x0,
    fy + 20,
    w,
  );
}

// ----------------------------------------------------------- chain strip

function drawChainStrip(
  L: PbftLayers,
  frame: PbftFrame,
  W: number,
  theme: Theme,
  anim: PbftAnim,
  opts: { hoverId: string | null; now: number; reduced: boolean },
): PbftHit[] {
  const { bg, fg } = L;
  const now = opts.now;
  bg.strokeStyle = theme.ink;
  bg.lineWidth = 2;
  bg.beginPath();
  bg.moveTo(0, CHAIN_TOP + 1);
  bg.lineTo(W, CHAIN_TOP + 1);
  bg.stroke();
  fg.textAlign = "left";
  fg.font = `600 13.5px ${MONO}`;
  fg.fillStyle = theme.ink;
  fg.fillText("■ Committed chain", 12, CHAIN_TOP + 18);
  fg.font = `500 13px ${MONO}`;
  fg.fillStyle = theme.ink2;
  fg.textAlign = "right";
  fg.fillText(W > 560 ? "final the moment it is written · no forks" : "final at once", W - PAD_X, CHAIN_TOP + 18);

  const cols = Math.max(2, Math.floor((W - PAD_X * 2) / COL_W));
  const shown = frame.chain.slice(-(cols - 1));
  const colX = (i: number) => PAD_X + i * COL_W + COL_W / 2;

  if (anim.wavePending) {
    anim.wavePending = false;
    shown.forEach((b, i) => anim.bornAt.set(b.id, now + 120 + i * 55));
  }
  for (const b of shown) if (!anim.bornAt.has(b.id)) anim.bornAt.set(b.id, now);

  const hits: PbftHit[] = [];
  anim.scene = [];
  bg.strokeStyle = theme.ink2;
  bg.lineWidth = 1.5;
  shown.forEach((b, i) => {
    if (i === 0) return;
    const age = now - (anim.bornAt.get(b.id) ?? now);
    if (!opts.reduced && age < 0) return;
    bg.beginPath();
    bg.moveTo(colX(i - 1) + PBFT_CARD.w / 2, CHAIN_Y);
    bg.lineTo(colX(i) - PBFT_CARD.w / 2, CHAIN_Y);
    bg.stroke();
  });

  shown.forEach((b, i) => {
    const cx = colX(i);
    const age = now - (anim.bornAt.get(b.id) ?? now);
    const sb: SceneBlock = {
      id: b.id,
      x: cx,
      y: CHAIN_Y,
      w: PBFT_CARD.w,
      h: PBFT_CARD.h,
      kind: b.parent === null ? "genesis" : "main",
      final: true,
      tamper: "none",
      payment: false,
      secretTx: false,
      selected: b.id === opts.hoverId,
      age: opts.reduced ? 10_000 : age,
    };
    anim.scene.push(sb);
    hits.push({ id: b.id, x: cx - PBFT_CARD.w / 2, y: CHAIN_Y - PBFT_CARD.h / 2, w: PBFT_CARD.w, h: PBFT_CARD.h });
    if (!opts.reduced && age < 0) return;
    const t = opts.reduced ? 1 : easeOut(age / 520, 4);
    const dy = (1 - t) * 24;
    if (!L.gl) {
      bg.save();
      bg.translate(0, dy);
      drawBody2D(bg, sb, theme);
      bg.restore();
    }
    fg.save();
    fg.globalAlpha = Math.min(1, 0.15 + t);
    const x = cx - PBFT_CARD.w / 2;
    const y = CHAIN_Y - PBFT_CARD.h / 2 + dy;
    const ink = blockLook(sb, theme).text;
    fg.textAlign = "left";
    fg.fillStyle = ink;
    if (b.parent === null) {
      fg.font = `600 13px ${MONO}`;
      fg.textAlign = "center";
      fg.fillText("GENESIS", cx, y + PBFT_CARD.h / 2);
    } else {
      fg.font = `500 13px ${MONO}`;
      fg.fillText(`R${Number(b.extra.primaryId ?? 0)} · v${Number(b.extra.view ?? 0)}`, x + 8, y + 15);
      fg.font = `700 16px ${DISPLAY}`;
      fg.fillText(`#${String(b.height).padStart(3, "0")}`, x + 8, y + 36);
      fg.font = `400 13px ${MONO}`;
      fg.fillText(b.id.slice(0, 7), x + 8, y + 55);
    }
    fg.restore();
  });

  // Next block: spinning wireframe "VOTING…" cube.
  const gi = shown.length;
  const gx = colX(gi);
  anim.ghosts = [];
  if (gx + PBFT_CARD.w / 2 <= W) {
    bg.setLineDash([4, 4]);
    bg.strokeStyle = theme.ink2;
    bg.lineWidth = 1;
    bg.strokeRect(gx - PBFT_CARD.w / 2 + 0.5, CHAIN_Y - PBFT_CARD.h / 2 + 0.5, PBFT_CARD.w - 1, PBFT_CARD.h - 1);
    bg.setLineDash([]);
    bg.beginPath();
    bg.moveTo(colX(gi - 1) + PBFT_CARD.w / 2, CHAIN_Y);
    bg.lineTo(gx - PBFT_CARD.w / 2, CHAIN_Y);
    bg.setLineDash([3, 4]);
    bg.stroke();
    bg.setLineDash([]);
    const stalled = frame.faultyCount > frame.f;
    anim.ghosts.push({ key: "next", x: gx, y: CHAIN_Y - 6, w: PBFT_CARD.w, h: PBFT_CARD.h, height: frame.chain.length, secret: stalled, miners: [] });
    if (!L.gl) {
      bg.save();
      bg.translate(gx, CHAIN_Y - 16);
      bg.rotate(opts.reduced ? 0.5 : now / 900);
      bg.strokeStyle = stalled ? theme.red : theme.ink;
      bg.lineWidth = 1.5;
      bg.strokeRect(-11, -11, 22, 22);
      bg.restore();
    }
    fg.font = `600 13px ${MONO}`;
    fg.textAlign = "center";
    fg.fillStyle = stalled ? theme.red : theme.ink;
    fg.fillText(stalled ? "STALLED" : "VOTING…", gx, CHAIN_Y + PBFT_CARD.h / 2 - 12);
  }
  return hits;
}
