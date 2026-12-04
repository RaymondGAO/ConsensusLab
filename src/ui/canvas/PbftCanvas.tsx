/**
 * PBFT canvas on the three-layer stack (2D bg · three.js ChainScene · 2D fg):
 * a ring of replicas with flying message squares, a phase ladder for the
 * watched replica, and a pannable committed-chain strip below.
 * Click an honest replica to watch it, drag or scroll the chain strip to
 * browse history, click any committed block to inspect or tamper.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { TamperBlockFooter, TamperHashRows, type TamperCardActions } from "../components/TamperPanel";
import { TermButton } from "../components/Term";
import type { PbftSimController } from "../sim/pbftController";
import {
  drawPbft,
  maxPbftPanOffset,
  newPbftAnim,
  PBFT_CHAIN_TOP,
  PBFT_COL_W,
  PBFT_H,
  targetFirstPbftIndex,
  type PbftAnim,
  type PbftCamera,
  type PbftHit,
} from "./drawPbft";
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
  onMutate,
  getReplicaRectRef,
}: {
  sim: PbftSimController;
  active?: boolean;
  onMutate: () => void;
  getReplicaRectRef?: React.MutableRefObject<((id: number) => ScreenRect | null) | null>;
}) {
  const { wrapRef, canvasRef, glHostRef, bgRef, glRef, widthRef, themeRef, contexts } = useLayeredCanvas(PBFT_H);
  const animRef = useRef<PbftAnim>(newPbftAnim());
  const [hover, setHover] = useState<Pick | null>(null);
  const [pinned, setPinned] = useState<Pick | null>(null);
  const [offset, setOffset] = useState(0);
  const [overNode, setOverNode] = useState(false);
  const [overChain, setOverChain] = useState(false);

  const offsetRef = useRef(0);
  offsetRef.current = offset;
  const wheelAccRef = useRef(0);
  const hoverIdRef = useRef<string | null>(null);
  hoverIdRef.current = (pinned ?? hover)?.id ?? null;
  const pinnedRef = useRef<Pick | null>(null);
  pinnedRef.current = pinned;
  const hitsRef = useRef<PbftHit[]>([]);
  const camRef = useRef<PbftCamera>({ first: -1 });
  const frameRef = useRef<{ rev: number; gen: number; frame: PbftFrame } | null>(null);
  const drag = useRef<{ x: number; startOffset: number; moved: boolean } | null>(null);
  const reduced = useMemo(() => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false, []);

  const frameOf = (): PbftFrame => {
    const cached = frameRef.current;
    if (cached && cached.rev === sim.revision && cached.gen === sim.generation) return cached.frame;
    const frame = buildPbftFrame(sim.engine, sim.viewNode(), sim.tamper);
    frameRef.current = { rev: sim.revision, gen: sim.generation, frame };
    return frame;
  };

  useEffect(() => {
    if (!getReplicaRectRef) return;
    getReplicaRectRef.current = (id: number) => {
      const node = animRef.current.nodes.get(id);
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!node || !rect) return null;
      return { left: rect.left + node.x, top: rect.top + node.y, width: node.w, height: node.h };
    };
    return () => {
      getReplicaRectRef.current = null;
    };
  }, [getReplicaRectRef]);

  useEffect(() => {
    if (active) animRef.current.wavePending = true;
  }, [active]);

  useEffect(() => {
    setPinned(null);
    setHover(null);
    setOffset(0);
    wheelAccRef.current = 0;
    camRef.current.first = -1;
    animRef.current = newPbftAnim();
  }, [sim.generation]);

  // Horizontal trackpad/wheel pan on the committed chain + macOS browser back-swipe guard.
  useEffect(() => {
    const wrap = wrapRef.current;
    const target = (wrap?.closest(".col-chain") as HTMLElement | null) ?? wrap;
    if (!target) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) return;
      const absX = Math.abs(e.deltaX);
      const absY = Math.abs(e.deltaY);
      const isHoriz = absX > 0 && absX >= absY * 0.65;
      const isShift = e.shiftKey && absY > 0;
      if (!isHoriz && !isShift) return;
      e.preventDefault();
      const rawDelta = isHoriz ? e.deltaX : e.deltaY;
      wheelAccRef.current -= rawDelta;
      const stepCols = Math.trunc(wheelAccRef.current / (PBFT_COL_W * 0.72));
      if (stepCols === 0) return;
      wheelAccRef.current -= stepCols * (PBFT_COL_W * 0.72);
      const maxBack = maxPbftPanOffset(frameOf(), widthRef.current);
      const next = Math.max(0, Math.min(maxBack, offsetRef.current + stepCols));
      if (next !== offsetRef.current) setOffset(next);
    };
    target.addEventListener("wheel", onWheel, { passive: false });
    return () => target.removeEventListener("wheel", onWheel);
  }, [sim]);

  useEffect(() => {
    if (!active) return;
    let last = performance.now();
    const draw = () => {
      const theme = themeRef.current;
      const layers = contexts();
      if (!theme || !layers) return;
      const { fg: ctx, bg: bgCtx } = layers;
      const now = performance.now();
      const dt = Math.min(100, now - last) / 1000;
      last = now;
      const frame = frameOf();
      const W = widthRef.current;
      const maxBack = maxPbftPanOffset(frame, W);
      if (offsetRef.current > maxBack) {
        offsetRef.current = maxBack;
        setOffset(maxBack);
      }
      const target = targetFirstPbftIndex(frame, W, offsetRef.current);
      const cam = camRef.current;
      if (cam.first < 0 || reduced) cam.first = target;
      else cam.first += (target - cam.first) * (1 - Math.exp(-dt * 9));
      if (Math.abs(target - cam.first) < 0.002) cam.first = target;
      const gl = glRef.current;
      const anim = animRef.current;
      const hits = drawPbft({ bg: bgCtx, fg: ctx, gl: !!gl }, frame, cam, W, theme, anim, {
        hoverId: hoverIdRef.current,
        fx: sim.fx,
        packets: sim.packets,
        simNow: sim.simNow,
        now,
        reduced,
      });
      hitsRef.current = hits;

      // Keep pinned block card anchored to its block; dismiss if scrolled off-screen.
      const p = pinnedRef.current;
      if (p) {
        const hit = hits.find((h) => h.id === p.id);
        if (!hit || hit.x + hit.w < 0 || hit.x > W) {
          setPinned(null);
        } else if (Math.abs(hit.x + hit.w - p.x) > 1.5 || Math.abs(hit.y - p.y) > 1.5) {
          setPinned({ id: p.id, x: hit.x + hit.w, y: hit.y });
        }
      }

      gl?.render(theme, anim.scene, anim.ghosts, anim.cubes, anim.packets, now);
    };
    const off = sim.onFrame(draw);
    return () => {
      off();
    };
  }, [sim, active, reduced]);

  useEffect(() => {
    if (!active || !pinned) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPinned(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, pinned]);

  const hitAt = (clientX: number, clientY: number): Pick | null => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const h = hitsRef.current.find((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
    return h ? { id: h.id, x: h.x + h.w, y: h.y } : null;
  };

  /** Honest replica under the pointer, if any (faulty replicas cannot be watched). */
  const honestNodeAt = (clientX: number, clientY: number): number | null => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const frame = frameOf();
    for (const [id, r] of animRef.current.nodes) {
      if (x >= r.x - 8 && x <= r.x + r.w + 8 && y >= r.y - 8 && y <= r.y + r.h + 8) {
        const node = frame.nodes.find((n) => n.id === id);
        return node && !node.faulty ? id : null;
      }
    }
    return null;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const rect = canvasRef.current?.getBoundingClientRect();
    if (rect && e.clientY - rect.top >= PBFT_CHAIN_TOP) {
      drag.current = { x: e.clientX, startOffset: offsetRef.current, moved: false };
      (e.target as Element).setPointerCapture?.(e.pointerId);
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (d) {
      const dx = e.clientX - d.x;
      if (Math.abs(dx) > 4) d.moved = true;
      if (d.moved) {
        const maxBack = maxPbftPanOffset(frameOf(), widthRef.current);
        const next = Math.max(0, Math.min(maxBack, Math.round(d.startOffset + dx / PBFT_COL_W)));
        if (next !== offsetRef.current) setOffset(next);
        return;
      }
    }
    const rect = canvasRef.current?.getBoundingClientRect();
    const inChain = Boolean(rect && e.clientY - rect.top >= PBFT_CHAIN_TOP);
    if (inChain !== overChain) setOverChain(inChain);
    const pick = hitAt(e.clientX, e.clientY);
    if ((pick?.id ?? null) !== (hover?.id ?? null)) setHover(pick);
    const over = honestNodeAt(e.clientX, e.clientY) !== null;
    if (over !== overNode) setOverNode(over);
  };

  const endDrag = (e: React.PointerEvent, allowClick: boolean) => {
    const d = drag.current;
    drag.current = null;
    try {
      if ((e.target as Element).hasPointerCapture?.(e.pointerId)) {
        (e.target as Element).releasePointerCapture?.(e.pointerId);
      }
    } catch {
      // ignore release errors
    }
    if (!allowClick || d?.moved) return;
    const node = honestNodeAt(e.clientX, e.clientY);
    if (node !== null) {
      sim.watch(node);
      onMutate();
      return;
    }
    const pick = hitAt(e.clientX, e.clientY);
    setPinned(pick && pick.id !== pinned?.id ? pick : null);
  };

  const shown = pinned ?? hover;
  const frame = frameOf();
  const shownBlock = shown ? (frame.chain.find((b) => b.id === shown.id) ?? null) : null;
  const canPan = maxPbftPanOffset(frame, widthRef.current) > 0;
  const tamperActions: TamperCardActions = {
    pauseForEdit: () => {
      if (sim.running) {
        sim.running = false;
        onMutate();
      }
    },
    applyTamper: (blockId, txIndex, amount) => {
      sim.applyTamper(blockId, txIndex, amount);
      onMutate();
    },
    restoreBlock: (blockId) => {
      sim.restoreBlock(blockId);
      onMutate();
    },
    restoreAllTampers: () => {
      sim.restoreAllTampers();
      onMutate();
    },
  };

  return (
    <div className="canvas-scroll">
      <div className="canvas-wrap pbft-canvas-wrap" ref={wrapRef}>
        <canvas ref={bgRef} className="layer" aria-hidden />
        <div ref={glHostRef} className="layer gl-host" aria-hidden />
        <canvas
          ref={canvasRef}
          className="layer top pbft-canvas"
          role="img"
          aria-label={`PBFT: ${frame.n} replicas, leader replica ${frame.primary}, watching replica ${frame.viewNode}, view ${frame.view}, ${frame.chain.length - 1} blocks final. Click an honest replica to watch, drag or scroll the chain strip to browse history, click any block to inspect or tamper.`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={(e) => endDrag(e, e.button === 0)}
          onPointerCancel={(e) => endDrag(e, false)}
          onPointerLeave={() => {
            if (!drag.current) {
              setHover(null);
              setOverNode(false);
              setOverChain(false);
            }
          }}
          style={{
            cursor: shown || overNode ? "pointer" : overChain && canPan ? "grab" : "default",
            touchAction: "pan-y",
          }}
        />
        {sim.tamper.hasTampers && (
          <div className="pbft-tamper-bar">
            <TermButton
              variant="danger"
              className="canvas-latest-btn"
              onClick={() => {
                sim.restoreAllTampers();
                onMutate();
              }}
            >
              ✕ Tampered · ↺ Restore
            </TermButton>
          </div>
        )}
        {offset > 0 && (
          <div className="pbft-latest-wrap">
            <TermButton className="canvas-latest-btn" onClick={() => setOffset(0)}>
              → Latest
            </TermButton>
          </div>
        )}
        {shown && shownBlock && (
          <PbftBlockCard
            block={shownBlock}
            frame={frame}
            sim={sim}
            pinned={Boolean(pinned)}
            x={shown.x}
            y={shown.y}
            width={widthRef.current}
            actions={tamperActions}
            onClose={() => setPinned(null)}
          />
        )}
      </div>
    </div>
  );
}

function PbftBlockCard({
  block,
  frame,
  sim,
  pinned,
  x,
  y,
  width,
  actions,
  onClose,
}: {
  block: PbftFrame["chain"][number];
  frame: PbftFrame;
  sim: PbftSimController;
  pinned: boolean;
  x: number;
  y: number;
  width: number;
  actions: TamperCardActions;
  onClose: () => void;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardH, setCardH] = useState(260);
  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const measure = () => {
      const h = el.getBoundingClientRect().height;
      if (h > 0) setCardH(h);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [block.id, pinned, sim.revision]);

  const cardW = Math.min(340, Math.max(260, width - 16));
  const blockLeft = x - 76;
  const preferred = x + 10 + cardW <= width - 8 ? x + 10 : blockLeft - cardW - 10;
  const left = Math.max(8, Math.min(width - cardW - 8, preferred));
  const top = Math.max(8, Math.min(PBFT_H - cardH - 8, y - cardH + 68));

  const tamperReport = sim.tamper.reportOf(block.id);
  const brokenAncestor = sim.tamper.brokenOf(block.id);
  const valid = sim.engine.verifyBlock(block);
  const isTampered = tamperReport !== null;
  const isBroken = !isTampered && brokenAncestor !== null;

  return (
    <div
      ref={cardRef}
      className={`block-card pos-block-card ${pinned ? "pinned" : ""} ${isTampered ? "is-tampered" : isBroken ? "is-broken" : ""}`.trim()}
      style={{ left, top, width: cardW }}
    >
      <div className="block-card-head">
        <span>#{String(block.height).padStart(3, "0")}</span>
        {block.parent && <span className="chip">Leader R{Number(block.extra.primaryId ?? 0)}</span>}
        <span className="chip">{block.parent ? "Final" : "Genesis"}</span>
        {isTampered && <span className="chip bad-chip">✕ Tampered</span>}
        {isBroken && <span className="chip bad-chip">⊘ Broken</span>}
        {pinned && (
          <button type="button" className="link" onClick={onClose} aria-label="Close block details">
            ✕
          </button>
        )}
      </div>
      <p className="small">
        {block.parent
          ? `Final the moment ${frame.quorum} of ${frame.n} replicas sent matching COMMIT votes. PBFT never forks, so it can never be undone.`
          : "The first block. Every replica starts from it."}
      </p>
      <dl className="mono">
        {block.parent && (
          <>
            <dt>View · Seq</dt>
            <dd>
              {Number(block.extra.view ?? 0)} · {Number(block.extra.seq ?? 0)}
            </dd>
          </>
        )}
        <TamperHashRows block={block} tamperReport={tamperReport} brokenAncestor={brokenAncestor} />
      </dl>
      <TamperBlockFooter
        block={block}
        pinned={pinned}
        valid={valid}
        tamperReport={tamperReport}
        brokenAncestor={brokenAncestor}
        hasAnyTamper={sim.tamper.hasTampers}
        emptyLabel="None"
        actions={actions}
      />
    </div>
  );
}
