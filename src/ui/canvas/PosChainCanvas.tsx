/**
 * PoS slot timeline on the PoW chain's three-layer stack: a 2D background,
 * the shared three.js ChainScene (tilting block drop-ins, spinning lottery
 * cube, validator cubes, vote squares) and a 2D text layer on top.
 * Hover a block for details, click to pin, Escape to dismiss, drag to scroll back.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { readTheme, shortHash, type Theme } from "../colors";
import { TermButton } from "../components/Term";
import type { PosSimController } from "../sim/posController";
import { ChainScene } from "../three/ChainScene";
import {
  drawPosChain,
  newPosAnim,
  POS_COL_W,
  POS_H,
  targetFirstSlot,
  type PosAnim,
  type PosCamera,
  type PosHit,
} from "./drawPosChain";
import type { ScreenRect } from "./MinerBurstLayer";
import { buildPosFrame, type PosFrame, type PosSceneBlock } from "./posFrame";

interface Pick {
  id: string;
  x: number;
  y: number;
}

export function PosChainCanvas({
  sim,
  active = true,
  getValidatorRectRef,
}: {
  sim: PosSimController;
  active?: boolean;
  getValidatorRectRef?: React.MutableRefObject<((validatorId: number) => ScreenRect | null) | null>;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null); // top: text + pointer events
  const bgRef = useRef<HTMLCanvasElement>(null); // bottom: bands, links, cards
  const glHostRef = useRef<HTMLDivElement>(null); // middle: three.js bodies and cubes
  const animRef = useRef<PosAnim>(newPosAnim());
  const glRef = useRef<ChainScene | null>(null);
  const [hover, setHover] = useState<Pick | null>(null);
  const [pinned, setPinned] = useState<Pick | null>(null);
  const [offset, setOffset] = useState(0);
  const [, setTick] = useState(0);

  const offsetRef = useRef(0);
  offsetRef.current = offset;
  const hoverIdRef = useRef<string | null>(null);
  hoverIdRef.current = (pinned ?? hover)?.id ?? null;
  const hitsRef = useRef<PosHit[]>([]);
  const camRef = useRef<PosCamera>({ first: -1 });
  const widthRef = useRef(800);
  const themeRef = useRef<Theme | null>(null);
  const frameRef = useRef<{ rev: number; gen: number; frame: PosFrame } | null>(null);
  const drag = useRef<{ x: number; startOffset: number; moved: boolean } | null>(null);
  const reduced = useMemo(() => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false, []);

  const frameOf = (): PosFrame => {
    const cached = frameRef.current;
    if (cached && cached.rev === sim.revision && cached.gen === sim.generation) return cached.frame;
    const frame = buildPosFrame(sim.engine);
    frameRef.current = { rev: sim.revision, gen: sim.generation, frame };
    return frame;
  };

  // Theme: read once and on every data-theme change.
  useEffect(() => {
    const read = () => {
      if (wrapRef.current) themeRef.current = readTheme(wrapRef.current);
    };
    read();
    const mo = new MutationObserver(read);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => mo.disconnect();
  }, []);

  // Layers: a fresh WebGL canvas per mount (a released context can't be reused).
  useEffect(() => {
    const wrap = wrapRef.current;
    const top = canvasRef.current;
    const bgc = bgRef.current;
    const host = glHostRef.current;
    if (!wrap || !top || !bgc || !host) return;
    const glCanvas = document.createElement("canvas");
    glCanvas.className = "layer";
    glCanvas.setAttribute("aria-hidden", "true");
    host.appendChild(glCanvas);
    try {
      glRef.current = new ChainScene(glCanvas);
    } catch {
      glRef.current = null; // no WebGL: the 2D painters draw bodies and cubes instead
      glCanvas.style.display = "none";
    }
    const fit = () => {
      const w = Math.max(320, wrap.clientWidth);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      widthRef.current = w;
      for (const c of [top, bgc]) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(POS_H * dpr);
        c.style.width = `${w}px`;
        c.style.height = `${POS_H}px`;
      }
      glCanvas.style.width = `${w}px`;
      glCanvas.style.height = `${POS_H}px`;
      wrap.style.height = `${POS_H}px`;
      glRef.current?.resize(w, POS_H, dpr, w, POS_H);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(wrap);
    return () => {
      ro.disconnect();
      glRef.current?.dispose();
      glRef.current = null;
      glCanvas.remove();
    };
  }, []);

  // Fullscreen burst layer asks where each validator card is on screen.
  useEffect(() => {
    if (!getValidatorRectRef) return;
    getValidatorRectRef.current = (id: number) => {
      const card = animRef.current.cards.get(id);
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!card || !rect) return null;
      return { left: rect.left + card.x, top: rect.top + card.y, width: card.w, height: card.h };
    };
    return () => {
      getValidatorRectRef.current = null;
    };
  }, [getValidatorRectRef]);

  // Replay the left-to-right drop-in wave whenever the lab becomes visible.
  useEffect(() => {
    if (active) animRef.current.wavePending = true;
  }, [active]);

  // Drop pinned/hover state when the experiment resets.
  useEffect(() => {
    setPinned(null);
    setHover(null);
    setOffset(0);
    camRef.current.first = -1;
    animRef.current = newPosAnim();
  }, [sim.generation]);

  // Draw every frame while the lab is visible (animations run even when paused).
  useEffect(() => {
    if (!active) return;
    let last = performance.now();
    const draw = () => {
      const canvas = canvasRef.current;
      const bgc = bgRef.current;
      const theme = themeRef.current;
      if (!canvas || !bgc || !theme) return;
      const ctx = canvas.getContext("2d");
      const bgCtx = bgc.getContext("2d");
      if (!ctx || !bgCtx) return;
      const now = performance.now();
      const dt = Math.min(100, now - last) / 1000;
      last = now;
      const frame = frameOf();
      const W = widthRef.current;
      const target = targetFirstSlot(frame, W, offsetRef.current);
      const cam = camRef.current;
      if (cam.first < 0 || reduced) cam.first = target;
      else cam.first += (target - cam.first) * (1 - Math.exp(-dt * 9));
      if (Math.abs(target - cam.first) < 0.002) cam.first = target;
      const dpr = canvas.width / W;
      for (const c of [ctx, bgCtx]) c.setTransform(dpr, 0, 0, dpr, 0, 0);
      const gl = glRef.current;
      const anim = animRef.current;
      hitsRef.current = drawPosChain({ bg: bgCtx, fg: ctx, gl: !!gl }, frame, cam, W, theme, anim, {
        hoverId: hoverIdRef.current,
        fx: sim.fx,
        now,
        reduced,
        split: sim.isSplit,
      });
      gl?.render(theme, anim.scene, anim.ghosts, anim.cubes, anim.packets, now);
    };
    const off = sim.onFrame(draw);
    return () => {
      off();
    };
  }, [sim, active, reduced]);

  // Escape dismisses a pinned card.
  useEffect(() => {
    if (!pinned) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPinned(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pinned]);

  const hitAt = (clientX: number, clientY: number): Pick | null => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const h = hitsRef.current.find((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
    return h ? { id: h.id, x: h.x + h.w, y: h.y } : null;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    drag.current = { x: e.clientX, startOffset: offsetRef.current, moved: false };
    (e.target as Element).setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (d) {
      const dx = e.clientX - d.x;
      if (Math.abs(dx) > 4) d.moved = true;
      if (d.moved) {
        const maxBack = Math.max(0, frameOf().currentSlot - 2);
        const next = Math.max(0, Math.min(maxBack, Math.round(d.startOffset + dx / POS_COL_W)));
        if (next !== offsetRef.current) setOffset(next);
        return;
      }
    }
    const pick = hitAt(e.clientX, e.clientY);
    if ((pick?.id ?? null) !== (hover?.id ?? null)) setHover(pick);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (d?.moved) return;
    const pick = hitAt(e.clientX, e.clientY);
    setPinned(pick && pick.id !== pinned?.id ? pick : null);
    setTick((t) => t + 1);
  };

  const shown = pinned ?? hover;
  const shownBlock = shown ? frameOf().blocks.find((b) => b.block.id === shown.id) ?? null : null;

  return (
    <div className="canvas-wrap pos-canvas-wrap" ref={wrapRef}>
      <canvas ref={bgRef} className="layer" aria-hidden />
      <div ref={glHostRef} className="layer gl-host" aria-hidden />
      <canvas
        ref={canvasRef}
        className="layer top pos-canvas"
        role="img"
        aria-label={`Proof-of-Stake slot timeline, slot ${sim.engine.slot}, finalized epoch ${sim.engine.finalizedCheckpoint(0).epoch}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={() => {
          drag.current = null;
          setHover(null);
        }}
        style={{ cursor: shown ? "pointer" : "grab", touchAction: "pan-y" }}
      />
      {offset > 0 && (
        <div className="canvas-latest-wrap">
          <TermButton className="canvas-latest-btn" onClick={() => setOffset(0)}>
            Latest →
          </TermButton>
        </div>
      )}
      {shown && shownBlock && (
        <PosBlockCard
          b={shownBlock}
          pinned={Boolean(pinned)}
          x={shown.x}
          y={shown.y}
          width={widthRef.current}
          onClose={() => setPinned(null)}
        />
      )}
    </div>
  );
}

function statusSentence(b: PosSceneBlock): string {
  switch (b.status) {
    case "genesis":
      return "The first block. Every chain starts here.";
    case "finalized":
      return "Finalized: covered by two consecutive 2/3 votes. It can never be reversed.";
    case "justified":
      return "Justified: validators holding 2/3 of stake voted for this checkpoint. One more justified epoch on top finalizes it.";
    default:
      return b.lane === 1
        ? "On a competing branch that node 0 is not following."
        : b.checkpoint
          ? "Checkpoint for its epoch, waiting for 2/3 of stake to vote."
          : "Proposed and accepted. It becomes final when a later checkpoint is finalized.";
  }
}

function PosBlockCard({
  b,
  pinned,
  x,
  y,
  width,
  onClose,
}: {
  b: PosSceneBlock;
  pinned: boolean;
  x: number;
  y: number;
  width: number;
  onClose: () => void;
}) {
  const cardW = 300;
  const left = Math.max(8, Math.min(width - cardW - 8, x + 10));
  const top = Math.max(8, Math.min(POS_H - 230, y));
  const userTxs = b.block.txs.filter((t) => t.from !== "COINBASE");
  const reward = b.block.txs.find((t) => t.from === "COINBASE");
  return (
    <div className={`block-card pos-block-card ${pinned ? "pinned" : ""}`} style={{ left, top, width: cardW }}>
      <div className="block-card-head">
        <span>#{String(b.block.height).padStart(3, "0")}</span>
        {b.status !== "genesis" && (
          <span className={`chip ${b.slashedProposer ? "bad-chip" : ""}`}>
            V{b.proposer}
            {b.slashedProposer ? " · Slashed" : ""}
          </span>
        )}
        <span className="chip">{b.status === "finalized" ? "Final" : b.status === "justified" ? "Justified" : b.lane === 1 ? "Fork" : b.status === "genesis" ? "Genesis" : "Proposed"}</span>
        {pinned && (
          <button className="link" onClick={onClose} aria-label="Close block details">
            ✕
          </button>
        )}
      </div>
      <p className="small">{statusSentence(b)}</p>
      <dl className="mono">
        {b.status !== "genesis" && (
          <>
            <dt>Slot · Epoch</dt>
            <dd>
              {b.slot} · {b.epoch}
              {b.checkpoint ? " · checkpoint" : ""}
            </dd>
          </>
        )}
        <dt>Hash</dt>
        <dd>{shortHash(b.block.id, 10, 6)}</dd>
        {b.block.parent && (
          <>
            <dt>Parent</dt>
            <dd>{shortHash(b.block.parent, 10, 6)}</dd>
          </>
        )}
        {typeof b.block.extra.merkleRoot === "string" && (
          <>
            <dt>Merkle root</dt>
            <dd>{shortHash(b.block.extra.merkleRoot, 10, 6)}</dd>
          </>
        )}
        {b.status !== "genesis" && (
          <>
            <dt>Payments</dt>
            <dd>
              {userTxs.length === 0
                ? "None"
                : userTxs
                    .slice(0, 3)
                    .map((t) => `${t.from}→${t.to} ${t.amount}`)
                    .join(", ") + (userTxs.length > 3 ? ` +${userTxs.length - 3}` : "")}
            </dd>
            {reward && (
              <>
                <dt>Reward</dt>
                <dd>
                  +{reward.amount} to V{b.proposer}
                </dd>
              </>
            )}
          </>
        )}
      </dl>
    </div>
  );
}
