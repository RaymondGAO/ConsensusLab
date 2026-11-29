/**
 * The centre of the page: a live canvas of the block tree and the miners.
 * Redraws every animation frame straight from the engine; hovering or
 * clicking a block opens an HTML detail card.
 */
import { useEffect, useRef, useState } from "react";
import type { Block } from "../../engine/kernel/types";
import { minerColor, minerIdOf, readTheme, shortHash, type Theme } from "../colors";
import type { SimController } from "../sim/controller";
import { drawChain, newViewState, type ViewState } from "./drawChain";
import { drawMiners, newMinerAnim, type MinerAnim } from "./drawMiners";
import { buildFrame, type Frame } from "./frame";
import type { BlockKind } from "./layout";

const DESIGN_H = 620;

interface Pick {
  id: string;
  x: number;
  y: number;
}

export function ChainCanvas({ sim }: { sim: SimController }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState<Pick | null>(null);
  const [pinned, setPinned] = useState<Pick | null>(null);
  const pinnedRef = useRef<string | null>(null);
  pinnedRef.current = pinned?.id ?? null;
  const lastFrame = useRef<Frame | null>(null);
  const scaleRef = useRef(1);
  const viewRef = useRef<ViewState>(newViewState());

  useEffect(() => {
    const canvas = canvasRef.current!;
    const wrap = wrapRef.current!;
    const ctx = canvas.getContext("2d")!;
    let theme: Theme = readTheme(wrap);
    let frameNo = 0;
    let generation = sim.generation;
    let anim: MinerAnim = newMinerAnim();
    let candidates = new Map<number, number>();
    let candidatesAt = 0;
    let lastReal = performance.now();
    let cssW = 0;

    const resize = () => {
      cssW = wrap.clientWidth;
      const s = Math.max(0.62, Math.min(1, cssW / 900));
      scaleRef.current = s;
      const cssH = Math.round(DESIGN_H * s);
      const dpr = window.devicePixelRatio || 1;
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    const draw = () => {
      const realNow = performance.now();
      const dt = Math.min(100, realNow - lastReal);
      lastReal = realNow;
      if (frameNo++ % 30 === 0) theme = readTheme(wrap);
      if (generation !== sim.generation) {
        generation = sim.generation;
        viewRef.current = newViewState();
        anim = newMinerAnim();
        setPinned(null);
        setHover(null);
      }

      const engine = sim.engine;
      const f = buildFrame(engine);
      lastFrame.current = f;
      if (realNow - candidatesAt > 250) {
        candidatesAt = realNow;
        candidates = new Map(
          f.miners.map((m) => [
            m.id,
            engine.candidateFor(m.id).filter((t) => t.from !== "COINBASE").length,
          ]),
        );
      }

      const s = scaleRef.current;
      const dpr = window.devicePixelRatio || 1;
      const W = cssW / s;
      ctx.setTransform(dpr * s, 0, 0, dpr * s, 0, 0);
      ctx.fillStyle = theme.bg;
      ctx.fillRect(0, 0, W, DESIGN_H);

      drawChain(ctx, f, viewRef.current, theme, W, realNow, dt, pinnedRef.current);
      drawMiners(ctx, f, viewRef.current, anim, theme, W, DESIGN_H, sim.simNow, realNow, sim.fx, candidates);
      drawBanners(ctx, sim, theme, W, realNow);
      if (!sim.running) drawPaused(ctx, theme, W);
    };
    const off = sim.onFrame(draw);
    return () => {
      off();
      ro.disconnect();
    };
  }, [sim]);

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
    <div className="canvas-wrap" ref={wrapRef}>
      <canvas
        ref={canvasRef}
        role="img"
        aria-label="Live view of the blockchain: blocks, forks, the attacker's secret chain and the miners"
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
          x={shown.x}
          y={shown.y}
          pinned={!!pinned}
          onClose={() => setPinned(null)}
        />
      )}
    </div>
  );
}

function drawBanners(ctx: CanvasRenderingContext2D, sim: SimController, theme: Theme, W: number, realNow: number) {
  let y = 34; // below the secret-lane label
  for (const e of sim.fx) {
    if (e.kind !== "reorg" && e.kind !== "reversed") continue;
    const age = realNow - e.realT;
    const life = e.kind === "reversed" ? 4000 : 2200;
    if (age > life) continue;
    if (e.kind === "reorg" && e.depth < 2) continue; // 1-block reorgs are routine
    const alpha = age < 200 ? age / 200 : age > life - 500 ? (life - age) / 500 : 1;
    const text =
      e.kind === "reversed"
        ? "💥 PAYMENT REVERSED — the attacker's longer chain replaced history"
        : `🔀 CHAIN SWITCHED — ${e.depth} blocks thrown away`;
    ctx.font = "700 14px system-ui, sans-serif";
    const w = ctx.measureText(text).width + 28;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = e.kind === "reversed" ? theme.bad : theme.gold;
    ctx.beginPath();
    ctx.roundRect(W / 2 - w / 2, y, w, 30, 15);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, W / 2, y + 15);
    ctx.textBaseline = "alphabetic";
    ctx.globalAlpha = 1;
    y += 36;
  }
}

function drawPaused(ctx: CanvasRenderingContext2D, theme: Theme, W: number) {
  ctx.font = "700 12px system-ui, sans-serif";
  ctx.textAlign = "right";
  ctx.fillStyle = theme.muted;
  ctx.fillText("⏸ PAUSED", W - 14, 22);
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
  x: number;
  y: number;
  pinned: boolean;
  onClose: () => void;
}) {
  const { block: b, kind, sim } = props;
  const valid = sim.engine.verifyBlock(b);
  const nonce = b.extra.nonce as number | undefined;
  const root = b.extra.merkleRoot as string | undefined;
  const bits = (b.extra.difficultyBits as number) ?? sim.engine.difficulty;
  const zeros = Math.max(1, Math.floor(bits / 4));
  const creatorId = minerIdOf(b.creator);
  const cardW = Math.min(320, props.wrapW - 16);
  const preferred = props.x > 360 ? props.x - cardW - 10 : props.x + 16;
  const left = Math.max(8, Math.min(preferred, props.wrapW - cardW - 8));

  return (
    <div
      className={`block-card ${props.pinned ? "pinned" : ""}`}
      style={{ left, width: cardW, top: Math.max(8, props.y - 40) }}
    >
      <div className="block-card-head">
        <strong>{b.parent === null ? "Genesis block" : `Block #${b.height}`}</strong>
        {creatorId !== null && (
          <span className="chip" style={{ background: minerColor(creatorId) }}>
            {b.creator}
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
          <span className="good">{b.id.slice(0, zeros)}</span>
          {b.id.slice(zeros)}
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
      <p className={`small ${valid.valid ? "good" : "bad"}`}>
        {valid.valid
          ? `✓ Valid: the hash starts with ${"0".repeat(zeros)} and matches the contents. Change one coin and it breaks.`
          : `✗ ${valid.error}`}
      </p>
      <div className="tx-list">
        {b.txs.length === 0 && <span className="muted small">no transactions</span>}
        {b.txs.map((t) => (
          <div key={t.id} className="tx-row">
            {t.from === "COINBASE" ? (
              <>
                <span>🪙 new coins</span>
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
