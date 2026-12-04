/**
 * The centre of the page: a live canvas of the block tree and the miners.
 * Redraws every animation frame straight from the engine; hovering or
 * clicking a block opens an HTML detail card.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Block } from "../../engine/kernel/types";
import { minerIdOf, minerMark, readTheme, shortHash, type Theme } from "../colors";
import { TermButton, TermTip } from "../components/Term";
import type { SimController } from "../sim/controller";
import { ChainScene } from "../three/ChainScene";
import {
  COL_W,
  MIN_CAM_X,
  MINER_STRIP_H,
  MONO,
  SNAP_FOLLOW_PX,
  drawChain,
  newViewState,
  panCamera,
  type Layers,
  type ViewState,
} from "./drawChain";
import { drawMiners, minerCardRects, newMinerAnim, type MinerAnim } from "./drawMiners";
import { buildFrame, type Frame } from "./frame";
import type { BlockKind } from "./layout";
import type { ScreenRect } from "./MinerBurstLayer";

const DESIGN_H = 598;

interface Pick {
  id: string;
  x: number;
  y: number;
}

interface HashTip {
  id: number;
  x: number;
  y: number;
}

export function ChainCanvas({
  sim,
  active = true,
  getMinerRectRef,
}: {
  sim: SimController;
  active?: boolean;
  getMinerRectRef?: React.MutableRefObject<((minerId: number) => ScreenRect | null) | null>;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null); // top: text + pointer events
  const bgRef = useRef<HTMLCanvasElement>(null); // bottom: rulers, lanes, links
  const glHostRef = useRef<HTMLDivElement>(null); // middle: three.js bodies and cubes
  const [hover, setHover] = useState<Pick | null>(null);
  const [pinned, setPinned] = useState<Pick | null>(null);
  const [hashTip, setHashTip] = useState<HashTip | null>(null);
  const [detached, setDetached] = useState(false);
  const pinnedRef = useRef<string | null>(null);
  pinnedRef.current = pinned?.id ?? null;
  const detachedRef = useRef(false);
  const lastFrame = useRef<Frame | null>(null);
  const scaleRef = useRef(1);
  const logicalWRef = useRef(800);
  const viewRef = useRef<ViewState>(newViewState());
  const animRef = useRef<MinerAnim>(newMinerAnim());
  const dragRef = useRef<{ startX: number; lastX: number; moved: boolean } | null>(null);
  const suppressClickRef = useRef(false);

  useEffect(() => {
    if (active) {
      viewRef.current.wavePending = true;
    }
  }, [active]);

  useEffect(() => {
    if (!getMinerRectRef) return;
    getMinerRectRef.current = (minerId: number): ScreenRect | null => {
      const wrap = wrapRef.current;
      const frame = lastFrame.current;
      if (!wrap || !frame) return null;
      const idx = frame.miners.findIndex((m) => m.id === minerId);
      if (idx < 0) return null;
      const wrapRect = wrap.getBoundingClientRect();
      if (wrapRect.width <= 0 || wrapRect.height <= 0) return null;
      const s = scaleRef.current;
      const W = logicalWRef.current;
      const r = minerCardRects(frame.miners.length, W, DESIGN_H)[idx];
      if (!r) return null;
      return {
        left: wrapRect.left + r.x * s,
        top: wrapRect.top + r.y * s,
        width: r.w * s,
        height: r.h * s,
      };
    };
    return () => {
      getMinerRectRef.current = null;
    };
  }, [getMinerRectRef]);

  const panBy = useCallback((deltaLogicalX: number) => {
    const view = viewRef.current;
    const focusCol = lastFrame.current?.focusCol ?? 0;
    const W = logicalWRef.current;
    const moved = panCamera(view, deltaLogicalX, focusCol, W);
    const nextDetached = !view.followTip && view.maxCamX - view.camX > SNAP_FOLLOW_PX;
    if (nextDetached !== detachedRef.current) {
      detachedRef.current = nextDetached;
      setDetached(nextDetached);
    }
    if (moved !== 0) {
      setHover(null);
      setHashTip(null);
      const wrapW = wrapRef.current?.clientWidth ?? 800;
      const s = scaleRef.current;
      setPinned((prev) => {
        if (!prev) return null;
        const placed = lastFrame.current?.byId.get(prev.id);
        const nextX = placed ? (placed.col * COL_W - view.camX + 30) * s : prev.x - moved * s;
        if (nextX < -40 || nextX > wrapW + 40) return null;
        return { ...prev, x: nextX };
      });
    }
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const bgCanvas = bgRef.current!;
    // A new canvas each mount: a canvas whose context was released can't be reused.
    const glCanvas = document.createElement("canvas");
    glCanvas.className = "layer";
    glCanvas.setAttribute("aria-hidden", "true");
    glHostRef.current!.appendChild(glCanvas);
    const wrap = wrapRef.current!;
    const ctx = canvas.getContext("2d")!;
    const bgCtx = bgCanvas.getContext("2d")!;
    let gl: ChainScene | null = null;
    try {
      gl = new ChainScene(glCanvas);
    } catch {
      gl = null; // no WebGL: the 2D painters draw the bodies instead
      glCanvas.style.display = "none";
    }
    let theme: Theme = readTheme(wrap);
    const mo = new MutationObserver(() => {
      theme = readTheme(wrap);
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    let generation = sim.generation;
    let lastReal = performance.now();
    let cssW = 0;
    let frameRevision = -1;

    const resize = () => {
      cssW = wrap.clientWidth;
      if (!cssW) return;
      // Fit 02 Chain + Legend + 04 Wallets cleanly from top edge to bottom edge in one viewport.
      const maxH = Math.max(390, Math.min(560, window.innerHeight - 282));
      const s = window.innerWidth <= 720 ? 1 : Math.max(0.82, Math.min(1.06, cssW / 920, maxH / DESIGN_H));
      scaleRef.current = s;
      logicalWRef.current = cssW / s;
      const cssH = Math.round(DESIGN_H * s);
      const dpr = window.devicePixelRatio || 1;
      for (const c of [canvas, bgCanvas]) {
        c.style.width = `${cssW}px`;
        c.style.height = `${cssH}px`;
        c.width = Math.round(cssW * dpr);
        c.height = Math.round(cssH * dpr);
      }
      glCanvas.style.width = `${cssW}px`;
      glCanvas.style.height = `${cssH}px`;
      wrap.style.height = `${cssH}px`;
      gl?.resize(cssW, cssH, dpr, cssW / s, DESIGN_H);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    const draw = () => {
      const realNow = performance.now();
      const dt = Math.min(100, realNow - lastReal);
      lastReal = realNow;

      if (generation !== sim.generation) {
        generation = sim.generation;
        viewRef.current = newViewState();
        animRef.current = newMinerAnim();
        detachedRef.current = false;
        setDetached(false);
        setPinned(null);
        setHover(null);
        setHashTip(null);
      }

      const engine = sim.engine;
      if (frameRevision !== sim.revision || !lastFrame.current) {
        lastFrame.current = buildFrame(engine);
        frameRevision = sim.revision;
      }
      const f = lastFrame.current;

      const s = scaleRef.current;
      const dpr = window.devicePixelRatio || 1;
      const W = cssW / s;
      logicalWRef.current = W;
      for (const c of [ctx, bgCtx]) c.setTransform(dpr * s, 0, 0, dpr * s, 0, 0);
      bgCtx.clearRect(0, 0, W, DESIGN_H);
      ctx.clearRect(0, 0, W, DESIGN_H);

      const layers: Layers = { bg: bgCtx, fg: ctx, gl: !!gl };
      const view = viewRef.current;
      const anim = animRef.current;
      drawChain(layers, f, view, theme, W, realNow, dt, pinnedRef.current);
      drawMiners(layers, f, view, anim, theme, W, DESIGN_H, sim.simNow, realNow, sim.fx);
      drawBanners(ctx, sim, theme, W, realNow);
      if (!sim.running) drawPaused(ctx, theme, W);
      gl?.render(theme, view.blocks, [...new Set(view.ghosts.values())], anim.cubes, anim.packets, realNow);

      const nextDetached = !view.followTip && view.maxCamX - view.camX > SNAP_FOLLOW_PX;
      if (nextDetached !== detachedRef.current) {
        detachedRef.current = nextDetached;
        setDetached(nextDetached);
      }
    };
    const off = sim.onFrame(draw);
    return () => {
      off();
      mo.disconnect();
      ro.disconnect();
      gl?.dispose();
      glCanvas.remove();
    };
  }, [sim]);

  // Two-finger horizontal trackpad scroll (or Shift+wheel) pans the chain horizontally;
  // listening on the full 02 Chain panel with diagonal tolerance + preventDefault absorbs
  // edge momentum so macOS browsers never trigger accidental back/forward history swipes.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const host = wrap.closest(".col-chain") ?? wrap;
    const onWheel = (e: Event) => {
      const we = e as WheelEvent;
      const mult = we.deltaMode === 1 ? 28 : we.deltaMode === 2 ? wrap.clientWidth : 1;
      const dx = we.deltaX * mult;
      const dy = we.deltaY * mult;
      const horizontal = Math.abs(dx) > 0.5 && Math.abs(dx) >= Math.abs(dy) * 0.65;
      const shiftWheel = we.shiftKey && Math.abs(dy) > 0.5 && Math.abs(dx) <= 0.5;
      if (!horizontal && !shiftWheel) return;
      we.preventDefault();
      panBy((horizontal ? dx : dy) / scaleRef.current);
    };
    host.addEventListener("wheel", onWheel, { passive: false });
    return () => host.removeEventListener("wheel", onWheel);
  }, [panBy]);

  useEffect(() => {
    const closeDetail = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !wrapRef.current?.getClientRects().length) return;
      setPinned(null);
      setHover(null);
    };
    window.addEventListener("keydown", closeDetail);
    return () => window.removeEventListener("keydown", closeDetail);
  }, []);

  const pickAt = (e: React.MouseEvent): Pick | null => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const s = scaleRef.current;
    const lx = (e.clientX - rect.left) / s;
    const ly = (e.clientY - rect.top) / s;
    const hit = viewRef.current.hits.find((h) => lx >= h.x && lx <= h.x + h.w && ly >= h.y && ly <= h.y + h.h);
    return hit ? { id: hit.id, x: e.clientX - rect.left, y: e.clientY - rect.top } : null;
  };

  const pickHashTip = (e: React.MouseEvent): HashTip | null => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const s = scaleRef.current;
    const lx = (e.clientX - rect.left) / s;
    const ly = (e.clientY - rect.top) / s;
    const hit = animRef.current.hashTips.find((h) => lx >= h.x && lx <= h.x + h.w && ly >= h.y && ly <= h.y + h.h);
    return hit ? { id: hit.id, x: hit.x * s, y: hit.y * s } : null;
  };

  const shown = pinned ?? hover;
  const block = shown ? sim.engine.tree.get(shown.id)?.block : undefined;
  const kind = shown ? lastFrame.current?.byId.get(shown.id)?.kind : undefined;
  const wrapW = wrapRef.current?.clientWidth ?? 800;

  return (
    <>
    <div className="canvas-scroll">
    <div className="canvas-wrap" ref={wrapRef}>
      <canvas ref={bgRef} className="layer" aria-hidden />
      <div ref={glHostRef} className="layer gl-host" aria-hidden />
      <canvas
        ref={canvasRef}
        className="layer top"
        role="img"
        aria-label="Live blockchain and miners. Swipe horizontally or drag to pan the chain. Rolling hashes are animation previews; Hash shows the latest engine hash."
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          const rect = canvasRef.current!.getBoundingClientRect();
          const ly = (e.clientY - rect.top) / scaleRef.current;
          if (ly >= DESIGN_H - MINER_STRIP_H) return;
          dragRef.current = { startX: e.clientX, lastX: e.clientX, moved: false };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const drag = dragRef.current;
          if (drag) {
            if (!drag.moved && Math.abs(e.clientX - drag.startX) > 5) {
              drag.moved = true;
              setHover(null);
              setHashTip(null);
            }
            if (drag.moved) {
              const dx = e.clientX - drag.lastX;
              drag.lastX = e.clientX;
              e.currentTarget.style.cursor = "grabbing";
              panBy(-dx / scaleRef.current);
              return;
            }
          }
          const p = pickAt(e);
          setHover((h) => (p?.id === h?.id && p ? h : p));
          if (p) {
            setHashTip(null);
            e.currentTarget.style.cursor = "pointer";
            return;
          }
          const tip = pickHashTip(e);
          setHashTip((prev) => (tip?.id === prev?.id && tip ? prev : tip));
          if (tip) {
            e.currentTarget.style.cursor = "help";
            return;
          }
          const rect = canvasRef.current!.getBoundingClientRect();
          const ly = (e.clientY - rect.top) / scaleRef.current;
          const pannable = ly < DESIGN_H - MINER_STRIP_H && viewRef.current.maxCamX > MIN_CAM_X + 1;
          e.currentTarget.style.cursor = pannable ? "grab" : "default";
        }}
        onPointerUp={(e) => {
          if (dragRef.current?.moved) suppressClickRef.current = true;
          dragRef.current = null;
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }}
        onPointerCancel={() => {
          dragRef.current = null;
        }}
        onMouseLeave={() => {
          setHover(null);
          setHashTip(null);
        }}
        onClick={(e) => {
          if (suppressClickRef.current) {
            suppressClickRef.current = false;
            return;
          }
          setPinned(pickAt(e));
        }}
      />
      {detached && (
        <div className="canvas-latest-wrap">
          <TermButton
            variant="default"
            className="canvas-latest-btn"
            onClick={() => {
              viewRef.current.followTip = true;
              detachedRef.current = false;
              setDetached(false);
            }}
          >
            → Latest
          </TermButton>
        </div>
      )}
      {hashTip && (
        <div
          className="canvas-tip"
          role="tooltip"
          style={{
            left: Math.max(8, Math.min(hashTip.x, wrapW - 268)),
            top: Math.max(8, hashTip.y - 36),
          }}
        >
          Rolling hash preview (animation only)
        </div>
      )}
      {block && shown && (
        <BlockCard
          block={block}
          kind={kind}
          sim={sim}
          wrapW={wrapW}
          wrapH={wrapRef.current?.clientHeight ?? 520}
          x={shown.x}
          y={shown.y}
          pinned={!!pinned}
          onClose={() => setPinned(null)}
        />
      )}
    </div>
    </div>
    </>
  );
}

function drawBanners(ctx: CanvasRenderingContext2D, sim: SimController, theme: Theme, W: number, realNow: number) {
  let y = 40; // under the ruler
  for (const e of sim.fx) {
    // Full-screen ReversalOverlay handles "reversed"; canvas keeps routine 2+ block reorg notices.
    if (e.kind !== "reorg" || e.depth < 2) continue;
    const age = realNow - e.realT;
    const life = 2200;
    if (age > life) continue;
    const alpha = age < 160 ? age / 160 : age > life - 480 ? (life - age) / 480 : 1;
    const text = `□ Chain switched — ${e.depth} blocks thrown away`;
    ctx.font = `700 13.5px ${MONO}`;
    const w = ctx.measureText(text).width + 32;
    const x = W / 2 - w / 2;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = theme.ink;
    ctx.fillRect(x + 5, y + 5, w, 30);
    ctx.fillStyle = theme.paper;
    ctx.fillRect(x, y, w, 30);
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, w - 2, 28);
    ctx.fillStyle = theme.ink;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, W / 2, y + 15);
    ctx.textBaseline = "alphabetic";
    ctx.globalAlpha = 1;
    y += 40;
  }
}

function drawPaused(ctx: CanvasRenderingContext2D, theme: Theme, W: number) {
  ctx.font = `600 13.5px ${MONO}`;
  ctx.textAlign = "right";
  ctx.fillStyle = theme.ink2;
  ctx.fillText("‖ Paused", W - 14, 48);
}

const KIND_TEXT: Record<BlockKind, string> = {
  genesis: "The first block. It holds everyone's starting balance.",
  main: "On the public chain: every honest node agrees this happened.",
  private: "On the attacker's SECRET chain. Nobody else has seen it yet.",
  competing: "A live fork: some nodes follow this block, others don't. The next block decides.",
  orphan: "Orphaned: it lost the race, so its transactions no longer count.",
};

function BlockCard(props: {
  block: Block;
  kind: BlockKind | undefined;
  sim: SimController;
  wrapW: number;
  wrapH: number;
  x: number;
  y: number;
  pinned: boolean;
  onClose: () => void;
}) {
  const { block: b, kind, sim } = props;
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardH, setCardH] = useState(240);

  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const measure = () => {
      const h = el.offsetHeight;
      if (h && Math.abs(h - cardH) > 2) setCardH(h);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [b.id, b.txs.length, props.pinned, cardH]);

  const valid = useMemo(() => sim.engine.verifyBlock(b), [sim.engine, b]);
  const nonce = b.extra.nonce as number | undefined;
  const root = b.extra.merkleRoot as string | undefined;
  const bits = (b.extra.difficultyBits as number) ?? sim.engine.difficulty;
  const zeros = Math.max(1, Math.floor(bits / 4));
  const creatorId = minerIdOf(b.creator);

  const cardW = Math.min(352, props.wrapW - 16);
  const preferred = props.x > 380 ? props.x - cardW - 10 : props.x + 16;
  const left = Math.max(8, Math.min(preferred, props.wrapW - cardW - 8));
  const maxTop = Math.max(8, props.wrapH - cardH - 8);
  const top = Math.max(8, Math.min(props.y - 40, maxTop));

  const padH = (h: number) => `#${String(h).padStart(3, "0")}`;

  return (
    <div
      ref={cardRef}
      className={`block-card ${props.pinned ? "pinned" : ""}`.trim()}
      style={{ left, width: cardW, top }}
    >
      <div className="block-card-head">
        <strong>{b.parent === null ? "Genesis" : `Block ${padH(b.height)}`}</strong>
        {creatorId !== null && (
          <span className={`chip m${creatorId}`}>
            {minerMark(creatorId)} Miner {creatorId}
          </span>
        )}
        {props.pinned && (
          <button className="link" onClick={props.onClose} aria-label="Close">
            ✕
          </button>
        )}
      </div>
      {kind && <p className="muted small">{KIND_TEXT[kind]}</p>}
      <dl>
        <dt>Hash</dt>
        <dd className="mono">
          {b.parent === null ? b.id : <><span className="good">{b.id.slice(0, zeros)}</span>{b.id.slice(zeros)}</>}
        </dd>
        <dt>Previous</dt>
        <dd className="mono">{b.parent ? shortHash(b.parent, 10, 6) : "—"}</dd>
        {nonce !== undefined && (
          <>
            <dt>Nonce</dt>
            <dd className="mono">{nonce}</dd>
          </>
        )}
        {root && (
          <>
            <dt>Merkle root</dt>
            <dd className="mono">{shortHash(root, 10, 6)}</dd>
          </>
        )}
      </dl>

      {b.parent === null ? (
        <p className="small good">Genesis defines the initial ledger and is not mined.</p>
      ) : (
        <p className={`small ${valid.valid ? "good" : "bad"}`}>
          {valid.valid ? (
            <>
              ✓ Hash verified ({`${"0".repeat(zeros)}…`}) ·{" "}
              <TermTip
                tip="On-chain data cannot be edited directly. Changing any transaction invalidates this block's SHA-256 hash and breaks every later block."
                align="left"
                up
              >
                Immutable
              </TermTip>
            </>
          ) : (
            `✗ ${valid.error}`
          )}
        </p>
      )}

      <div className="tx-list">
        {b.txs.length === 0 && <span className="muted small">no transactions</span>}
        {b.txs.map((t) => {
          const isCoinbase = t.from === "COINBASE";
          return (
            <div key={t.id} className="tx-row">
              <span>{isCoinbase ? "New coins" : t.from}</span>
              <span>→ {t.to}</span>
              <strong className="mono">{isCoinbase ? `+${t.amount}` : String(t.amount)}</strong>
            </div>
          );
        })}
      </div>

      {!props.pinned && <p className="muted small">Click to pin</p>}
    </div>
  );
}
