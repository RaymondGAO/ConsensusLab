/**
 * Interactive onboarding tour with persistent morphing card & spotlight:
 *
 * - The SVG spotlight cutout, highlight ring, floating card, and progress dots
 *   stay mounted across every step and glide smoothly in lockstep (0.88s) into
 *   the next target's position and shape — zero abrupt snapping.
 * - Document-space positioning guarantees physically 0ms lag when scrolling,
 *   paired with smart bottom-right viewport docking whenever a full-width tall
 *   target and the explanation card cannot both fit vertically on one screen.
 * - All in-place text/number switches (section badge, step counter, footer hint)
 *   use <NumberPopIn /> for smooth transitions.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import AnimatedContent from "./AnimatedContent";
import { NumberPopIn } from "./NumberPopIn";
import { StreamingText } from "./StreamingText";

export interface TourStep {
  id: string;
  target?: string;
  section: string;
  title: string;
  body: string;
  accent?: "red" | "green" | "cyan";
  checklist?: string[];
}

export const TOUR_STEPS: TourStep[] = [
  {
    id: "welcome",
    section: "Welcome",
    title: "Proof-of-Work Lab",
    body: "Four miners race on real SHA-256 hashes. Watch forks resolve by the longest chain, then run a 51% double-spend to see a confirmed payment disappear.",
  },
  {
    id: "controls",
    target: "controls",
    section: "01 · Controls",
    title: "Simulation Controls",
    body: "Start, pause, step block by block, tune mining speed, toggle background traffic, or change the attacker's share of hashpower. Hover any control or option for quick hints.",
  },
  {
    id: "playback",
    target: "ctrl-playback",
    section: "01 · Controls",
    title: "Play, Next, and Reset",
    body: "Play (or press Space) runs and pauses mining. Next advances by one mined block at a time; Reset clears the chain back to genesis.",
  },
  {
    id: "speed",
    target: "ctrl-speed",
    section: "01 · Controls",
    title: "Block Speed",
    body: "Snap between 0.5, 1.0, and 1.5 blocks/sec. Slow down to inspect forks or speed up to finish an attack race.",
  },
  {
    id: "trading",
    target: "ctrl-trading",
    section: "01 · Controls",
    title: "Background Trading",
    body: "Generates random payments among Alice, Bob, and Carol. Switch it off to stop new arrivals; payments already waiting may still be mined.",
  },
  {
    id: "hashpower",
    target: "ctrl-hashpower",
    section: "01 · Controls",
    title: "Attacker Hashpower",
    accent: "red",
    body: "Miner 3's share of total hashpower. Under 50% the secret branch falls behind; at 51% or 67%, Miner 3 outpaces the three honest miners combined.",
  },
  {
    id: "chain",
    target: "chain",
    section: "02 · Chain",
    title: "Live Blockchain & Miners",
    body: "Three lanes: public chain in the center, forks and orphans below, attacker's hidden branch in red above. Swipe or drag horizontally to browse earlier blocks, and click any block to inspect its SHA-256 hash or click Tamper to test integrity.",
  },
  {
    id: "attack",
    target: "attack",
    section: "03 · 51% Attack",
    title: "51% Double-Spend",
    accent: "red",
    body: "Three steps: pay Bob publicly, mine a hidden fork from before that payment, then reveal the longer branch to reverse Bob's coins.",
  },
  {
    id: "wallets",
    target: "wallets",
    section: "04 · Wallets",
    title: "Live Balances",
    body: "Updates on every block. Watch Bob (Victim) and Miner 3 (Attacker) when the secret branch overtakes the main chain.",
  },
  {
    id: "waiting-room",
    target: "waiting-room",
    section: "05 · Waiting Room",
    title: "Transaction Waiting Room",
    body: "Unconfirmed transactions queue here until mined. During an attack, Miner 3's conflicting self-transfer appears in dashed red.",
  },
  {
    id: "event-log",
    target: "event-log",
    section: "06 · Event Log",
    title: "Event Log",
    body: "Logs every block, fork, reorg, and reversal in plain English. Expand Developer View at the bottom for raw counters and JSON.",
  },
  {
    id: "ready",
    section: "Ready",
    title: "Run Your First 51% Attack",
    body: "Mining starts paused. Quick sequence:",
    checklist: [
      "Optional: turn Background Trading off for a clean balance view.",
      "Click Play in 01 Controls.",
      "In 03 51% Attack, click Send to pay Bob 100 coins and wait for 1 confirmation.",
      "Click Start to mine in secret — the red branch auto-reveals 2 blocks ahead.",
    ],
  },
];

interface DocRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface Props {
  open: boolean;
  onFinish: () => void;
  steps?: readonly TourStep[];
}

const WORD_MS = 52;
const PAD = 10;
const GAP = 24;
const GLIDE_MS = 880;

export function OnboardingTour({ open, onFinish, steps }: Props) {
  const activeSteps = steps && steps.length > 0 ? steps : TOUR_STEPS;
  const maskId = useId();
  const innerRef = useRef<HTMLDivElement>(null);
  const [idx, setIdx] = useState(0);
  const [closing, setClosing] = useState(false);
  const [bodyComplete, setBodyComplete] = useState(false);
  const [instantReveal, setInstantReveal] = useState(false);
  const [docRect, setDocRect] = useState<DocRect | null>(null);
  const [animRect, setAnimRect] = useState<DocRect | null>(null);
  const animRectRef = useRef<DocRect | null>(null);
  const [docSize, setDocSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  const [vp, setVp] = useState({ w: window.innerWidth, h: window.innerHeight, scrollY: window.scrollY });
  const [cardH, setCardH] = useState(220);
  const cardHRef = useRef(220);
  cardHRef.current = cardH;

  const reduced = useMemo(
    () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false,
    [],
  );

  const step = activeSteps[Math.min(idx, activeSteps.length - 1)];
  const isComplete = bodyComplete || instantReveal || reduced;

  // Reset when reopened.
  useEffect(() => {
    if (open) {
      setIdx(0);
      setClosing(false);
      setInstantReveal(reduced);
      setBodyComplete(reduced);
      animRectRef.current = null;
      setAnimRect(null);
    }
  }, [open, reduced]);

  // Smoothly interpolate the SVG spotlight cutout & highlight ring in lockstep (0.88s).
  useEffect(() => {
    if (!open) return;
    if (!docRect) {
      animRectRef.current = null;
      setAnimRect(null);
      return;
    }
    const from = animRectRef.current;
    if (!from || reduced) {
      animRectRef.current = docRect;
      setAnimRect(docRect);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / GLIDE_MS);
      const e = 1 - Math.pow(1 - p, 4.2);
      const next: DocRect = {
        left: from.left + (docRect.left - from.left) * e,
        top: from.top + (docRect.top - from.top) * e,
        width: from.width + (docRect.width - from.width) * e,
        height: from.height + (docRect.height - from.height) * e,
      };
      animRectRef.current = next;
      setAnimRect(next);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [open, docRect, reduced]);

  useEffect(() => {
    if (!open) return;
    setBodyComplete(reduced || instantReveal);
  }, [open, idx, reduced, instantReveal]);

  const measureDoc = useCallback(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const scrollY = window.scrollY;
    const fullW = Math.max(vw, document.documentElement.scrollWidth);
    const fullH = Math.max(vh, document.documentElement.scrollHeight);
    setDocSize({ w: fullW, h: fullH });
    setVp({ w: vw, h: vh, scrollY });

    if (!step.target) {
      setDocRect(null);
      return null;
    }
    const matches = document.querySelectorAll<HTMLElement>(`[data-tour="${step.target}"]`);
    const el = Array.from(matches).find((node) => {
      if (node.closest("[hidden]")) return false;
      const box = node.getBoundingClientRect();
      return box.width > 0 && box.height > 0;
    });
    if (!el) {
      setDocRect(null);
      return null;
    }
    const r = el.getBoundingClientRect();
    const next: DocRect = {
      left: r.left + window.scrollX - PAD,
      top: r.top + scrollY - PAD,
      width: r.width + PAD * 2,
      height: r.height + PAD * 2,
    };
    setDocRect(next);
    return next;
  }, [step.target]);

  // Measure target & smoothly scroll to frame [target + card] inside one viewport.
  useLayoutEffect(() => {
    if (!open) return;
    setInstantReveal(reduced);
    const r = measureDoc();
    if (!r) return;

    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const maxScroll = Math.max(0, document.documentElement.scrollHeight - vh);
    const fitsSide =
      r.height > vh * 0.45 && (vw - (r.left + r.width) >= 310 || r.left >= 310);
    const tallFullWidth = !fitsSide && r.height + GAP + Math.max(cardHRef.current, 230) > vh - 32;

    const idealScrollY = tallFullWidth
      ? Math.max(0, Math.min(maxScroll, r.top - 22))
      : Math.max(
          0,
          Math.min(maxScroll, r.top - Math.max(20, (vh - (fitsSide ? r.height : r.height + GAP + 250)) / 2)),
        );

    if (Math.abs(idealScrollY - window.scrollY) > 12) {
      window.scrollTo({ top: idealScrollY, behavior: reduced ? "auto" : "smooth" });
    }
  }, [open, idx, measureDoc, reduced]);

  // Keep vp.scrollY synced during smooth scrolls so docked/centered cards stay pinned cleanly.
  useEffect(() => {
    if (!open) return;
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        setVp((prev) =>
          Math.abs(prev.scrollY - window.scrollY) > 0.5
            ? { ...prev, scrollY: window.scrollY }
            : prev,
        );
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [open]);

  // Compute exact card placement in document coordinates.
  const placement = useMemo(() => {
    const estH = cardH;
    if (!docRect) {
      const cardW = Math.min(540, vp.w - 32);
      const cardLeft = Math.max(16, (vp.w - cardW) / 2);
      const cardTop = vp.scrollY + Math.max(24, (vp.h - estH) / 2);
      return {
        cardW,
        cardLeft,
        cardTop,
        docked: false,
        leader: null as { x1: number; y1: number; x2: number; y2: number } | null,
        groupTop: cardTop,
        groupBottom: cardTop + estH,
      };
    }

    const spaceRight = vp.w - (docRect.left + docRect.width);
    const spaceLeft = docRect.left;
    const cx = docRect.left + docRect.width / 2;
    const cy = docRect.top + docRect.height / 2;

    if (docRect.height > vp.h * 0.45 && spaceRight >= 310) {
      const cardW = Math.min(440, spaceRight - GAP - 18);
      const cardLeft = docRect.left + docRect.width + GAP;
      const cardTop = Math.max(16, Math.min(docSize.h - estH - 16, cy - estH / 2));
      const ly = Math.max(
        Math.max(docRect.top + 20, cardTop + 28),
        Math.min(Math.min(docRect.top + docRect.height - 20, cardTop + estH - 28), cy),
      );
      return {
        cardW,
        cardLeft,
        cardTop,
        docked: false,
        leader: { x1: docRect.left + docRect.width, y1: ly, x2: cardLeft, y2: ly },
        groupTop: Math.min(docRect.top, cardTop),
        groupBottom: Math.max(docRect.top + docRect.height, cardTop + estH),
      };
    }

    if (docRect.height > vp.h * 0.45 && spaceLeft >= 310) {
      const cardW = Math.min(440, spaceLeft - GAP - 18);
      const cardLeft = Math.max(16, docRect.left - cardW - GAP);
      const cardTop = Math.max(16, Math.min(docSize.h - estH - 16, cy - estH / 2));
      const ly = Math.max(
        Math.max(docRect.top + 20, cardTop + 28),
        Math.min(Math.min(docRect.top + docRect.height - 20, cardTop + estH - 28), cy),
      );
      return {
        cardW,
        cardLeft,
        cardTop,
        docked: false,
        leader: { x1: docRect.left, y1: ly, x2: cardLeft + cardW, y2: ly },
        groupTop: Math.min(docRect.top, cardTop),
        groupBottom: Math.max(docRect.top + docRect.height, cardTop + estH),
      };
    }

    // Smart docked mode: when a full-width target + card exceed one viewport height,
    // float the card neatly at bottom-right so both the target and card stay visible together.
    if (docRect.height + GAP + estH > vp.h - 32) {
      const cardW = Math.min(440, vp.w - 32);
      const cardLeft = Math.max(16, vp.w - cardW - 24);
      const cardTop = Math.max(
        16,
        Math.min(docSize.h - estH - 16, vp.scrollY + Math.max(20, vp.h - estH - 22)),
      );
      return {
        cardW,
        cardLeft,
        cardTop,
        docked: true,
        leader: null,
        groupTop: docRect.top,
        groupBottom: docRect.top + docRect.height,
      };
    }

    const cardW = Math.min(460, vp.w - 32);
    const spaceBelowDoc = docSize.h - (docRect.top + docRect.height);
    const placeBelow = spaceBelowDoc >= estH + GAP + 16 || docRect.top < estH + GAP + 16;

    const cardLeft = Math.max(16, Math.min(vp.w - cardW - 16, cx - cardW / 2));
    const cardTop = placeBelow
      ? Math.min(docSize.h - estH - 16, docRect.top + docRect.height + GAP)
      : Math.max(16, docRect.top - estH - GAP);

    const lx = Math.max(
      Math.max(docRect.left + 16, cardLeft + 24),
      Math.min(Math.min(docRect.left + docRect.width - 16, cardLeft + cardW - 24), cx),
    );
    const leader = placeBelow
      ? { x1: lx, y1: docRect.top + docRect.height, x2: lx, y2: cardTop }
      : { x1: lx, y1: docRect.top, x2: lx, y2: cardTop + estH };

    return {
      cardW,
      cardLeft,
      cardTop,
      docked: false,
      leader,
      groupTop: Math.min(docRect.top, cardTop),
      groupBottom: Math.max(docRect.top + docRect.height, cardTop + estH),
    };
  }, [docRect, docSize.h, vp.w, vp.h, vp.scrollY, cardH]);

  useLayoutEffect(() => {
    const el = innerRef.current;
    if (!open || !el) return;
    const sync = () => {
      const h = Math.ceil(el.offsetHeight);
      if (h > 0) setCardH((prev) => (Math.abs(h - prev) > 1 ? h : prev));
    };
    sync();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, idx, step.checklist, placement.cardW]);

  // Scroll clamping: keep the combined [target + card] inside the viewport.
  useEffect(() => {
    if (!open || closing) return;
    const margin = 16;
    const clampBounds = () => {
      if (!docRect) return { minY: vp.scrollY, maxY: vp.scrollY };
      const vh = window.innerHeight;
      const maxDocScroll = Math.max(0, document.documentElement.scrollHeight - vh);
      const groupH = placement.groupBottom - placement.groupTop;
      if (groupH + margin * 2 <= vh) {
        const minY = Math.max(0, placement.groupBottom + margin - vh);
        const maxY = Math.min(maxDocScroll, Math.max(0, placement.groupTop - margin));
        return { minY: Math.min(minY, maxY), maxY: Math.max(minY, maxY) };
      }
      const minY = Math.max(0, placement.groupTop - margin);
      const maxY = Math.min(maxDocScroll, placement.groupBottom + margin - vh);
      return { minY: Math.min(minY, maxY), maxY: Math.max(minY, maxY) };
    };

    const onWheel = (e: WheelEvent) => {
      const { minY, maxY } = clampBounds();
      const next = window.scrollY + e.deltaY;
      if (next < minY || next > maxY) {
        e.preventDefault();
        window.scrollTo({ top: Math.max(minY, Math.min(maxY, next)), behavior: "auto" });
      }
    };
    const onResize = () => measureDoc();
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("resize", onResize);
    };
  }, [open, closing, docRect, placement.groupTop, placement.groupBottom, vp.scrollY, measureDoc]);

  const finishSmoothly = useCallback(() => {
    if (closing) return;
    setClosing(true);
    window.setTimeout(() => {
      setClosing(false);
      onFinish();
    }, reduced ? 0 : 180);
  }, [closing, onFinish, reduced]);

  const advance = useCallback(() => {
    if (closing) return;
    if (!isComplete) {
      setInstantReveal(true);
      setBodyComplete(true);
      return;
    }
    if (idx + 1 >= activeSteps.length) {
      finishSmoothly();
    } else {
      setInstantReveal(false);
      setBodyComplete(false);
      setIdx((i) => i + 1);
    }
  }, [closing, isComplete, idx, activeSteps.length, finishSmoothly]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        finishSmoothly();
      } else if (e.key === " " || e.key === "Enter" || e.key === "ArrowRight") {
        e.preventDefault();
        advance();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, advance, finishSmoothly]);

  if (!open) return null;

  const accentClass = step.accent ?? "";
  const cutout = animRect ?? docRect;
  const hintText = !isComplete
    ? "Click anywhere to reveal all"
    : idx + 1 === activeSteps.length
      ? "Click anywhere to finish"
      : "Click anywhere to continue";

  return (
    <div
      className={`tour-overlay ${closing ? "exiting" : ""}`}
      style={{ width: docSize.w, height: docSize.h }}
      role="dialog"
      aria-modal="true"
      aria-label={step.title}
      onClick={advance}
    >
      <svg className="tour-svg" width={docSize.w} height={docSize.h} aria-hidden>
        <defs>
          <mask id={maskId}>
            <rect x={0} y={0} width={docSize.w} height={docSize.h} fill="white" />
            {cutout && (
              <rect
                x={cutout.left}
                y={cutout.top}
                width={cutout.width}
                height={cutout.height}
                rx={0}
                ry={0}
                fill="black"
              />
            )}
          </mask>
        </defs>
        <rect
          x={0}
          y={0}
          width={docSize.w}
          height={docSize.h}
          className="tour-backdrop"
          mask={`url(#${maskId})`}
        />
        {placement.leader && (
          <g key={`leader-${step.id}`} className={`tour-leader ${accentClass}`.trim()}>
            <line
              x1={placement.leader.x1}
              y1={placement.leader.y1}
              x2={placement.leader.x2}
              y2={placement.leader.y2}
              pathLength={100}
            />
            <rect
              x={placement.leader.x1 - 4}
              y={placement.leader.y1 - 4}
              width={8}
              height={8}
              rx={0}
              className="tour-anchor"
            />
            <circle cx={placement.leader.x2} cy={placement.leader.y2} r={3.5} className="tour-anchor" />
          </g>
        )}
      </svg>

      {/* Spotlight ring locked to the exact same interpolated rect as the SVG cutout */}
      <div
        className={`tour-ring ${accentClass} ${cutout ? "shown" : "hidden"}`.replace(/\s+/g, " ").trim()}
        style={
          cutout
            ? {
                left: cutout.left,
                top: cutout.top,
                width: cutout.width,
                height: cutout.height,
              }
            : {
                left: placement.cardLeft,
                top: placement.cardTop,
                width: placement.cardW,
                height: cardH,
              }
        }
        aria-hidden
      />

      {/* Persistent morphing explanation card — unified AnimatedContent bottom-to-top entrance across all labs */}
      <AnimatedContent
        active={open}
        trigger="mount"
        distance={64}
        direction="vertical"
        duration={0.76}
        ease="power3.out"
        scale={0.97}
        initialOpacity={0}
        className={`tour-card t-resize ${accentClass} ${!docRect ? "centered" : ""} ${placement.docked ? "docked" : ""}`.replace(/\s+/g, " ").trim()}
        style={{
          width: placement.cardW,
          height: cardH > 0 ? cardH : undefined,
          left: placement.cardLeft,
          top: placement.cardTop,
        }}
      >
        <div ref={innerRef} className="tour-card-inner">
          <div className="tour-card-top">
            <span className="tour-section mono">
              <NumberPopIn value={step.section} />
            </span>
            <div className="tour-meta">
              <span className="tour-step mono">
                <NumberPopIn value={idx + 1} mode="char" /> / {activeSteps.length}
              </span>
              <button
                className="tour-skip"
                onClick={(e) => {
                  e.stopPropagation();
                  finishSmoothly();
                }}
              >
                Skip
              </button>
            </div>
          </div>

          <h3 key={`title-${step.id}`} className="tour-title">
            {step.title}
          </h3>

          <p className="tour-body">
            <StreamingText
              key={step.id}
              text={step.body}
              active={open && !closing}
              gapMs={WORD_MS}
              instant={instantReveal}
              onComplete={() => setBodyComplete(true)}
            />
          </p>

          {step.checklist && (
            <ol className={`tour-checklist ${isComplete ? "shown" : ""} ${instantReveal ? "instant" : ""}`}>
              {step.checklist.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ol>
          )}

          <div className="tour-footer">
            <div className="tour-dots" aria-hidden>
              {activeSteps.map((s, i) => (
                <i key={s.id} className={i === idx ? "active" : i < idx ? "done" : ""} />
              ))}
            </div>
            <span className="tour-hint">
              <NumberPopIn value={hintText} mode="phrase" />
            </span>
          </div>
        </div>
      </AnimatedContent>
    </div>
  );
}
