/**
 * PoS slot timeline on the PoW chain's three-layer stack: a 2D background,
 * the shared three.js ChainScene (tilting block drop-ins, spinning lottery
 * cube, validator cubes, vote squares) and a 2D text layer on top.
 * Hover a block for details, click to pin or tamper, Escape to dismiss,
 * drag or scroll horizontally to browse history.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { TamperBlockFooter, TamperHashRows, type TamperCardActions } from "../components/TamperPanel";
import { TermButton } from "../components/Term";
import type { PosSimController } from "../sim/posController";
import {
  drawPosChain,
  maxPosPanOffset,
  newPosAnim,
  POS_COL_W,
  POS_H,
  POS_STRIP_TOP,
  targetFirstSlot,
  type PosAnim,
  type PosCamera,
  type PosHit,
} from "./drawPosChain";
import type { ScreenRect } from "./MinerBurstLayer";
import { useLayeredCanvas } from "./useLayeredCanvas";
import { buildPosFrame, type PosFrame, type PosSceneBlock } from "./posFrame";

interface Pick {
  id: string;
  x: number;
  y: number;
}

export function PosChainCanvas({
  sim,
  active = true,
  onMutate,
  getValidatorRectRef,
}: {
  sim: PosSimController;
  active?: boolean;
  onMutate: () => void;
  getValidatorRectRef?: React.MutableRefObject<((validatorId: number) => ScreenRect | null) | null>;
}) {
  const { wrapRef, canvasRef, glHostRef, bgRef, glRef, widthRef, themeRef, contexts } = useLayeredCanvas(POS_H);
  const animRef = useRef<PosAnim>(newPosAnim());
  const [hover, setHover] = useState<Pick | null>(null);
  const [pinned, setPinned] = useState<Pick | null>(null);
  const [offset, setOffset] = useState(0);

  const offsetRef = useRef(0);
  offsetRef.current = offset;
  const wheelAccRef = useRef(0);
  const hoverIdRef = useRef<string | null>(null);
  hoverIdRef.current = (pinned ?? hover)?.id ?? null;
  const pinnedRef = useRef<Pick | null>(null);
  pinnedRef.current = pinned;
  const hitsRef = useRef<PosHit[]>([]);
  const camRef = useRef<PosCamera>({ first: -1 });
  const frameRef = useRef<{ rev: number; gen: number; frame: PosFrame } | null>(null);
  const drag = useRef<{ x: number; startOffset: number; moved: boolean } | null>(null);
  const reduced = useMemo(() => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false, []);

  const frameOf = (): PosFrame => {
    const cached = frameRef.current;
    if (cached && cached.rev === sim.revision && cached.gen === sim.generation) return cached.frame;
    const frame = buildPosFrame(sim.engine, sim.tamper);
    frameRef.current = { rev: sim.revision, gen: sim.generation, frame };
    return frame;
  };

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
    wheelAccRef.current = 0;
    camRef.current.first = -1;
    animRef.current = newPosAnim();
  }, [sim.generation]);

  // Horizontal trackpad/wheel pan + macOS browser back-swipe guard across `.col-chain`.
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
      const stepSlots = Math.trunc(wheelAccRef.current / (POS_COL_W * 0.72));
      if (stepSlots === 0) return;
      wheelAccRef.current -= stepSlots * (POS_COL_W * 0.72);
      const maxBack = maxPosPanOffset(frameOf(), widthRef.current);
      const next = Math.max(0, Math.min(maxBack, offsetRef.current + stepSlots));
      if (next !== offsetRef.current) setOffset(next);
    };
    target.addEventListener("wheel", onWheel, { passive: false });
    return () => target.removeEventListener("wheel", onWheel);
  }, [sim]);

  // Draw every frame while the lab is visible (animations run even when paused).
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
      const maxBack = maxPosPanOffset(frame, W);
      if (offsetRef.current > maxBack) {
        offsetRef.current = maxBack;
        setOffset(maxBack);
      }
      const target = targetFirstSlot(frame, W, offsetRef.current);
      const cam = camRef.current;
      if (cam.first < 0 || reduced) cam.first = target;
      else cam.first += (target - cam.first) * (1 - Math.exp(-dt * 9));
      if (Math.abs(target - cam.first) < 0.002) cam.first = target;
      const gl = glRef.current;
      const anim = animRef.current;
      const hits = drawPosChain({ bg: bgCtx, fg: ctx, gl: !!gl }, frame, cam, W, theme, anim, {
        hoverId: hoverIdRef.current,
        fx: sim.fx,
        now,
        reduced,
        split: sim.isSplit,
      });
      hitsRef.current = hits;

      // Keep pinned card synced to its block position; dismiss if block scrolls off-screen.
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

  // Escape dismisses a pinned card (only while this lab is active).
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

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const rect = canvasRef.current?.getBoundingClientRect();
    if (rect && e.clientY - rect.top >= POS_STRIP_TOP) return;
    drag.current = { x: e.clientX, startOffset: offsetRef.current, moved: false };
    (e.target as Element).setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (d) {
      const dx = e.clientX - d.x;
      if (Math.abs(dx) > 4) d.moved = true;
      if (d.moved) {
        const maxBack = maxPosPanOffset(frameOf(), widthRef.current);
        const next = Math.max(0, Math.min(maxBack, Math.round(d.startOffset + dx / POS_COL_W)));
        if (next !== offsetRef.current) setOffset(next);
        return;
      }
    }
    const pick = hitAt(e.clientX, e.clientY);
    if ((pick?.id ?? null) !== (hover?.id ?? null)) setHover(pick);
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
    const pick = hitAt(e.clientX, e.clientY);
    setPinned(pick && pick.id !== pinned?.id ? pick : null);
  };

  const shown = pinned ?? hover;
  const shownBlock = shown ? (frameOf().blocks.find((b) => b.block.id === shown.id) ?? null) : null;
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
      <div className="canvas-wrap pos-canvas-wrap" ref={wrapRef}>
        <canvas ref={bgRef} className="layer" aria-hidden />
        <div ref={glHostRef} className="layer gl-host" aria-hidden />
        <canvas
          ref={canvasRef}
          className="layer top pos-canvas"
          role="img"
          aria-label={`Proof-of-Stake slot timeline, slot ${sim.engine.slot}, finalized epoch ${sim.engine.finalizedCheckpoint(0).epoch}. Drag or scroll horizontally to browse history, click any block to inspect or tamper.`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={(e) => endDrag(e, e.button === 0)}
          onPointerCancel={(e) => endDrag(e, false)}
          onPointerLeave={() => {
            if (!drag.current) setHover(null);
          }}
          style={{ cursor: shown ? "pointer" : "grab", touchAction: "pan-y" }}
        />
        {sim.tamper.hasTampers && (
          <div className="canvas-tamper-bar">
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
          <div className="canvas-latest-wrap">
            <TermButton className="canvas-latest-btn" onClick={() => setOffset(0)}>
              → Latest
            </TermButton>
          </div>
        )}
        {shown && shownBlock && (
          <PosBlockCard
            b={shownBlock}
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
  sim,
  pinned,
  x,
  y,
  width,
  actions,
  onClose,
}: {
  b: PosSceneBlock;
  sim: PosSimController;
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
  }, [b.block.id, pinned, sim.revision]);

  const cardW = Math.min(340, Math.max(260, width - 16));
  const blockLeft = x - 76;
  const preferred = x + 10 + cardW <= width - 8 ? x + 10 : blockLeft - cardW - 10;
  const left = Math.max(8, Math.min(width - cardW - 8, preferred));
  const top = Math.max(8, Math.min(POS_H - cardH - 8, y - 20));

  const tamperReport = sim.tamper.reportOf(b.block.id);
  const brokenAncestor = sim.tamper.brokenOf(b.block.id);
  const valid = sim.engine.verifyBlock(b.block);
  const isTampered = tamperReport !== null;
  const isBroken = !isTampered && brokenAncestor !== null;
  const hasUserTxs = b.block.txs.some((t) => t.from !== "COINBASE");

  return (
    <div
      ref={cardRef}
      className={`block-card pos-block-card ${pinned ? "pinned" : ""} ${isTampered ? "is-tampered" : isBroken ? "is-broken" : ""}`.trim()}
      style={{ left, top, width: cardW }}
    >
      <div className="block-card-head">
        <span>#{String(b.block.height).padStart(3, "0")}</span>
        {b.status !== "genesis" && (
          <span className={`chip ${b.slashedProposer ? "bad-chip" : ""}`}>
            V{b.proposer}
            {b.slashedProposer ? " · Slashed" : ""}
          </span>
        )}
        <span className="chip">
          {b.status === "finalized"
            ? "Final"
            : b.status === "justified"
              ? "Justified"
              : b.lane === 1
                ? "Fork"
                : b.status === "genesis"
                  ? "Genesis"
                  : "Proposed"}
        </span>
        {isTampered && <span className="chip bad-chip">✕ Tampered</span>}
        {isBroken && <span className="chip bad-chip">⊘ Broken</span>}
        {pinned && (
          <button type="button" className="link" onClick={onClose} aria-label="Close block details">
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
        <TamperHashRows block={b.block} tamperReport={tamperReport} brokenAncestor={brokenAncestor} />
      </dl>
      <TamperBlockFooter
        block={b.block}
        pinned={pinned}
        valid={valid}
        tamperReport={tamperReport}
        brokenAncestor={brokenAncestor}
        hasAnyTamper={sim.tamper.hasTampers}
        emptyLabel={hasUserTxs ? "None" : "Reward only"}
        actions={actions}
      />
    </div>
  );
}
