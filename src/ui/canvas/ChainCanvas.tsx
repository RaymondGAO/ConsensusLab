/**
 * The centre of the page: a live canvas of the block tree and the miners.
 * Redraws every animation frame straight from the engine; hovering or
 * clicking a block opens an HTML detail card.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Block } from "../../engine/kernel/types";
import { minerIdOf, minerMark, readTheme, shortHash, type Theme } from "../colors";
import type { SimController } from "../sim/controller";
import { ChainScene } from "../three/ChainScene";
import { MONO, drawChain, newViewState, type Layers, type ViewState } from "./drawChain";
import { drawMiners, newMinerAnim, type MinerAnim } from "./drawMiners";
import { buildFrame, type Frame } from "./frame";
import type { BlockKind } from "./layout";

const DESIGN_H = 640;

interface Pick {
  id: string;
  x: number;
  y: number;
}

export function ChainCanvas({ sim }: { sim: SimController }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null); // top: text + pointer events
  const bgRef = useRef<HTMLCanvasElement>(null); // bottom: rulers, lanes, links
  const glHostRef = useRef<HTMLDivElement>(null); // middle: three.js bodies and cubes
  const [hover, setHover] = useState<Pick | null>(null);
  const [pinned, setPinned] = useState<Pick | null>(null);
  const pinnedRef = useRef<string | null>(null);
  pinnedRef.current = pinned?.id ?? null;
  const lastFrame = useRef<Frame | null>(null);
  const scaleRef = useRef(1);
  const viewRef = useRef<ViewState>(newViewState());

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
    let anim: MinerAnim = newMinerAnim();
    let lastReal = performance.now();
    let cssW = 0;
    let frameRevision = -1;

    const resize = () => {
      cssW = wrap.clientWidth;
      if (!cssW) return;
      // Fit 02 Chain + Legend + 04 Wallets cleanly from top edge to bottom edge in one viewport.
      const maxH = Math.max(390, Math.min(560, window.innerHeight - 282));
      const s = window.innerWidth <= 720 ? 1 : Math.max(0.9, Math.min(1.06, cssW / 920, maxH / DESIGN_H));
      scaleRef.current = s;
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
        anim = newMinerAnim();
        setPinned(null);
        setHover(null);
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
      for (const c of [ctx, bgCtx]) c.setTransform(dpr * s, 0, 0, dpr * s, 0, 0);
      bgCtx.clearRect(0, 0, W, DESIGN_H);
      ctx.clearRect(0, 0, W, DESIGN_H);

      const layers: Layers = { bg: bgCtx, fg: ctx, gl: !!gl };
      const view = viewRef.current;
      drawChain(layers, f, view, theme, W, realNow, dt, pinnedRef.current);
      drawMiners(layers, f, view, anim, theme, W, DESIGN_H, sim.simNow, realNow, sim.fx);
      drawBanners(ctx, sim, theme, W, realNow);
      if (!sim.running) drawPaused(ctx, theme, W);
      gl?.render(theme, view.blocks, [...new Set(view.ghosts.values())], anim.cubes, anim.packets, realNow);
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

  const shown = pinned ?? hover;
  const block = shown ? sim.engine.tree.get(shown.id)?.block : undefined;
  const kind = shown ? lastFrame.current?.byId.get(shown.id)?.kind : undefined;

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
        aria-label="Live blockchain and miners. Rolling hashes are animation only; Real shows the latest engine hash."
        onMouseMove={(e) => {
          const p = pickAt(e);
          setHover((h) => (p?.id === h?.id && p ? h : p));
          e.currentTarget.style.cursor = p ? "pointer" : "default";
        }}
        onMouseLeave={() => setHover(null)}
        onClick={(e) => setPinned(pickAt(e))}
      />
      {block && shown && (
        <BlockCard
          block={block}
          kind={kind}
          sim={sim}
          wrapW={wrapRef.current?.clientWidth ?? 800}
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
  const [cardH, setCardH] = useState(260);

  useLayoutEffect(() => {
    const h = cardRef.current?.offsetHeight;
    if (h && Math.abs(h - cardH) > 2) setCardH(h);
  }, [b.id, b.txs.length, props.pinned, cardH]);

  const valid = useMemo(() => sim.engine.verifyBlock(b), [sim.engine, b]);
  const nonce = b.extra.nonce as number | undefined;
  const root = b.extra.merkleRoot as string | undefined;
  const bits = (b.extra.difficultyBits as number) ?? sim.engine.difficulty;
  const zeros = Math.max(1, Math.floor(bits / 4));
  const creatorId = minerIdOf(b.creator);
  const cardW = Math.min(320, props.wrapW - 16);
  const preferred = props.x > 360 ? props.x - cardW - 10 : props.x + 16;
  const left = Math.max(8, Math.min(preferred, props.wrapW - cardW - 8));
  const maxTop = Math.max(8, props.wrapH - cardH - 8);
  const top = Math.max(8, Math.min(props.y - 40, maxTop));

  return (
    <div
      ref={cardRef}
      className={`block-card ${props.pinned ? "pinned" : ""}`}
      style={{ left, width: cardW, top }}
    >
      <div className="block-card-head">
        <strong>{b.parent === null ? "Genesis" : `Block #${String(b.height).padStart(3, "0")}`}</strong>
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
      <p className={`small ${b.parent === null || valid.valid ? "good" : "bad"}`}>
        {b.parent === null ? "Genesis defines the initial ledger; it is not mined." : valid.valid
          ? `✓ Valid: the hash starts with ${"0".repeat(zeros)} and matches the contents. Change one coin and it breaks.`
          : `✗ ${valid.error}`}
      </p>
      <div className="tx-list">
        {b.txs.length === 0 && <span className="muted small">no transactions</span>}
        {b.txs.map((t) => (
          <div key={t.id} className="tx-row">
            {t.from === "COINBASE" ? (
              <>
                <span>New coins</span>
                <span>→ {t.to}</span>
                <strong>+{t.amount}</strong>
              </>
            ) : (
              <>
                <span>{t.from}</span>
                <span>→ {t.to}</span>
                <strong>{t.amount}</strong>
              </>
            )}
          </div>
        ))}
      </div>
      {!props.pinned && <p className="muted small">Click to pin</p>}
    </div>
  );
}
