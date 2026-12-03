/**
 * PBFT replica ring, message flow, phase ladder and committed chain on the
 * shared three-layer stack (2D background · three.js · 2D text).
 * Click a replica to watch it (its incoming votes are highlighted).
 * Hover a committed block for details, click to pin, Escape to dismiss.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { shortHash } from "../colors";
import type { PbftSimController } from "../sim/pbftController";
import { drawPbft, newPbftAnim, PBFT_H, type PbftAnim, type PbftHit } from "./drawPbft";
import type { ScreenRect } from "./MinerBurstLayer";
import { buildPbftFrame, type PbftFrame } from "./pbftFrame";
import { useLayeredCanvas } from "./useLayeredCanvas";

interface Pick {
  id: string;
  x: number;
  y: number;
}

export function PbftCanvas({
  sim,
  active = true,
  getReplicaRectRef,
}: {
  sim: PbftSimController;
  active?: boolean;
  getReplicaRectRef?: React.MutableRefObject<((replicaId: number) => ScreenRect | null) | null>;
}) {
  const { wrapRef, canvasRef, glHostRef, bgRef, glRef, widthRef, themeRef, contexts } = useLayeredCanvas(PBFT_H);
  const animRef = useRef<PbftAnim>(newPbftAnim());
  const [hover, setHover] = useState<Pick | null>(null);
  const [pinned, setPinned] = useState<Pick | null>(null);
  const hoverIdRef = useRef<string | null>(null);
  hoverIdRef.current = (pinned ?? hover)?.id ?? null;
  const hitsRef = useRef<PbftHit[]>([]);
  const frameRef = useRef<{ rev: number; gen: number; frame: PbftFrame } | null>(null);
  const reduced = useMemo(() => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false, []);

  const frameOf = (): PbftFrame => {
    const cached = frameRef.current;
    if (cached && cached.rev === sim.revision && cached.gen === sim.generation) return cached.frame;
    const frame = buildPbftFrame(sim.engine, sim.viewNode());
    frameRef.current = { rev: sim.revision, gen: sim.generation, frame };
    return frame;
  };

  // Fullscreen burst layer asks where each replica is on screen.
  useEffect(() => {
    if (!getReplicaRectRef) return;
    getReplicaRectRef.current = (id: number) => {
      const r = animRef.current.nodes.get(id);
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!r || !rect) return null;
      return { left: rect.left + r.x, top: rect.top + r.y, width: r.w, height: r.h };
    };
    return () => {
      getReplicaRectRef.current = null;
    };
  }, [getReplicaRectRef, canvasRef]);

  // Replay the drop-in wave whenever the lab becomes visible.
  useEffect(() => {
    if (active) animRef.current.wavePending = true;
  }, [active]);

  // New experiment (reset or replica count change): fresh animation memory.
  useEffect(() => {
    setPinned(null);
    setHover(null);
    animRef.current = newPbftAnim();
  }, [sim.generation]);

  // Draw every frame while the lab is visible (animations run even when paused).
  useEffect(() => {
    if (!active) return;
    const draw = () => {
      const theme = themeRef.current;
      const layers = contexts();
      if (!theme || !layers) return;
      const now = performance.now();
      const anim = animRef.current;
      const gl = glRef.current;
      hitsRef.current = drawPbft({ ...layers, gl: !!gl }, frameOf(), widthRef.current, theme, anim, {
        hoverId: hoverIdRef.current,
        fx: sim.fx,
        packets: sim.packets,
        simNow: sim.simNow,
        now,
        reduced,
      });
      gl?.render(theme, anim.scene, anim.ghosts, anim.cubes, anim.packets, now);
    };
    return sim.onFrame(draw);
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  /** Replica under the pointer, if any. */
  const nodeAt = (clientX: number, clientY: number): number | null => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    for (const [id, r] of animRef.current.nodes) {
      if (x >= r.x - 8 && x <= r.x + r.w + 8 && y >= r.y - 8 && y <= r.y + r.h + 8) return id;
    }
    return null;
  };
  const [overNode, setOverNode] = useState(false);

  const shown = pinned ?? hover;
  const shownBlock = shown ? (frameOf().chain.find((b) => b.id === shown.id) ?? null) : null;
  const frame = frameOf();

  return (
    <div className="canvas-wrap pbft-canvas-wrap" ref={wrapRef}>
      <canvas ref={bgRef} className="layer" aria-hidden />
      <div ref={glHostRef} className="layer gl-host" aria-hidden />
      <canvas
        ref={canvasRef}
        className="layer top pbft-canvas"
        role="img"
        aria-label={`PBFT: ${frame.n} replicas, leader replica ${frame.primary}, watching replica ${frame.viewNode}, view ${frame.view}, ${frame.chain.length - 1} blocks final`}
        onPointerMove={(e) => {
          const pick = hitAt(e.clientX, e.clientY);
          if ((pick?.id ?? null) !== (hover?.id ?? null)) setHover(pick);
          const over = nodeAt(e.clientX, e.clientY) !== null;
          if (over !== overNode) setOverNode(over);
        }}
        onPointerUp={(e) => {
          const node = nodeAt(e.clientX, e.clientY);
          if (node !== null) {
            sim.watch(node);
            return;
          }
          const pick = hitAt(e.clientX, e.clientY);
          setPinned(pick && pick.id !== pinned?.id ? pick : null);
        }}
        onPointerLeave={() => {
          setHover(null);
          setOverNode(false);
        }}
        style={{ cursor: shown || overNode ? "pointer" : "default" }}
      />
      {shown && shownBlock && (
        <div
          className={`block-card pos-block-card ${pinned ? "pinned" : ""}`}
          style={{ left: Math.max(8, Math.min(widthRef.current - 308, shown.x + 10)), top: Math.max(8, Math.min(PBFT_H - 250, shown.y - 150)), width: 300 }}
        >
          <div className="block-card-head">
            <span>#{String(shownBlock.height).padStart(3, "0")}</span>
            {shownBlock.parent && <span className="chip">Leader R{Number(shownBlock.extra.primaryId ?? 0)}</span>}
            <span className="chip">{shownBlock.parent ? "Final" : "Genesis"}</span>
            {pinned && (
              <button className="link" onClick={() => setPinned(null)} aria-label="Close block details">
                ✕
              </button>
            )}
          </div>
          <p className="small">
            {shownBlock.parent
              ? `Final the moment ${frame.quorum} of ${frame.n} replicas sent matching COMMIT votes. PBFT never forks, so it can never be undone.`
              : "The first block. Every replica starts from it."}
          </p>
          <dl className="mono">
            {shownBlock.parent && (
              <>
                <dt>View · Seq</dt>
                <dd>
                  {Number(shownBlock.extra.view ?? 0)} · {Number(shownBlock.extra.seq ?? 0)}
                </dd>
              </>
            )}
            <dt>Hash</dt>
            <dd>{shortHash(shownBlock.id, 10, 6)}</dd>
            {shownBlock.parent && (
              <>
                <dt>Parent</dt>
                <dd>{shortHash(shownBlock.parent, 10, 6)}</dd>
              </>
            )}
            {typeof shownBlock.extra.merkleRoot === "string" && (
              <>
                <dt>Merkle root</dt>
                <dd>{shortHash(shownBlock.extra.merkleRoot, 10, 6)}</dd>
              </>
            )}
            {shownBlock.parent && (
              <>
                <dt>Payments</dt>
                <dd>
                  {shownBlock.txs.length === 0
                    ? "None"
                    : shownBlock.txs
                        .slice(0, 3)
                        .map((t) => `${t.from}→${t.to} ${t.amount}`)
                        .join(", ") + (shownBlock.txs.length > 3 ? ` +${shownBlock.txs.length - 3}` : "")}
                </dd>
              </>
            )}
          </dl>
        </div>
      )}
    </div>
  );
}
