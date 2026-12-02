/**
 * Interactive onboarding tour with persistent morphing card & spotlight:
 *
 * - The SVG spotlight cutout, highlight ring, floating card, and progress dots
 *   stay mounted across every step and glide smoothly in lockstep (0.88s) into
 *   the next target's position and shape — zero abrupt snapping.
 * - Document-space positioning guarantees physically 0ms lag when scrolling,
 *   paired with scroll clamping so neither spotlight nor card leaves the screen.
 * - First click while words are revealing snaps all words to 100% instantly;
 *   second click morphs smoothly to the next step.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import AnimatedContent from "./AnimatedContent";
import { StreamingText } from "./StreamingText";

export interface TourStep {
  id: string;
  target?: string;
  section: string;
  title: string;
  body: string;
  accent?: "red";
  checklist?: string[];
}

export const TOUR_STEPS: TourStep[] = [
  {
    id: "welcome",
    section: "Welcome",
    title: "Welcome to ConsensusLab",
    body: "This interactive lab lets you watch Proof-of-Work mining happen live — see how miners race to solve SHA-256 puzzles, how competing forks resolve by the longest-chain rule, and how a 51% attacker can secretly rewrite history.",
  },
  {
    id: "controls",
    target: "controls",
    section: "01 · Controls",
    title: "Simulation Controls",
    body: "Everything that drives the simulation lives in this bar. Let's walk through each control one by one so you know what every button and setting changes.",
  },
  {
    id: "playback",
    target: "ctrl-playback",
    section: "01 · Controls",
    title: "Play, Next, and Reset",
    body: "Press Play to start or pause mining at any moment. Use Next to step forward by exactly one block in slow motion, or Reset to restart from a fresh chain.",
  },
  {
    id: "speed",
    target: "ctrl-speed",
    section: "01 · Controls",
    title: "Block Speed",
    body: "Drag or click this magnetic slider to snap between 0.5, 1.0, and 1.5 blocks per second — slow down to inspect forks or speed up to watch races unfold.",
  },
  {
    id: "trading",
    target: "ctrl-trading",
    section: "01 · Controls",
    title: "Background Trading",
    body: "When turned on, Alice, Bob, and Carol continuously send small random payments. Turning it off pauses normal traffic so only the double-spend attack moves Bob's balance.",
  },
  {
    id: "hashpower",
    target: "ctrl-hashpower",
    section: "01 · Controls",
    title: "Attacker Hashpower",
    accent: "red",
    body: "This sets the share of total mining power controlled by Miner 3 (the attacker). Below 50% an attack almost always fails; at 51% or 67%, Miner 3 mines faster than the three honest miners combined and can outpace the public chain.",
  },
  {
    id: "chain",
    target: "chain",
    section: "02 · Chain",
    title: "Live Blockchain & Miners",
    body: "Watch blocks arrive along three lanes: the public chain in the center, forks and orphans below, and the attacker's hidden chain in red above. Each block shows its leading 00 SHA-256 hash and confirmation depth, while the four miners at the bottom race to find the next nonce. Click any block to inspect it.",
  },
  {
    id: "attack",
    target: "attack",
    section: "03 · 51% Attack",
    title: "Guided 51% Double-Spend",
    accent: "red",
    body: "Follow three interactive steps to execute a real double-spend: first pay Bob publicly, then start mining a secret fork from before that payment, and finally reveal the longer chain to erase Bob's coins.",
  },
  {
    id: "wallets",
    target: "wallets",
    section: "04 · Wallets",
    title: "Live Balances",
    body: "Track every user and miner balance in real time. Keep an eye on Bob (highlighted as Victim) and Miner 3 (Attacker) — during a successful attack, Bob's +100 payment will suddenly vanish.",
  },
  {
    id: "waiting-room",
    target: "waiting-room",
    section: "05 · Waiting Room",
    title: "Transaction Waiting Room",
    body: "Pending transactions wait here until a miner includes them in a block. During an attack, you can also spot Miner 3's secret conflicting transaction that spends the exact same coins back to itself.",
  },
  {
    id: "event-log",
    target: "event-log",
    section: "06 · Event Log",
    title: "Live Event Narration",
    body: "Every mined block, fork, chain reorganization, and payment reversal is summarized here as clear, readable events. For raw counters and JSON logs, expand Developer View at the bottom.",
  },
  {
    id: "ready",
    section: "Try It Yourself",
    title: "Ready to Run Your First Attack",
    body: "The simulation is still paused so you can start at your own pace. Here is the best sequence to experience a full 51% double-spend:",
    checklist: [
      "Toggle Background Trading off (optional, for the cleanest view of Bob's balance).",
      "Click Play in Controls to begin mining.",
      "In 51% Attack, click Send to pay Bob 100 coins and wait for the block to confirm.",
      "Click Start to mine in secret — watch the red lane overtake the public chain and automatically Reveal to reverse Bob's payment.",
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
  useAnimatedEntrance?: boolean;
}

const WORD_MS = 60;
const PAD = 10;
const GAP = 28;
const GLIDE_MS = 880;

export function OnboardingTour({ open, onFinish, steps, useAnimatedEntrance = false }: Props) {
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
  const [cardH, setCardH] = useState(260);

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
      // Matches CSS cubic-bezier(0.19, 1, 0.22, 1) gentle exponential ease-out.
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

  // Reset completion flag whenever advancing to a new step.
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
    const el = document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`);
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

  // Measure target & smoothly scroll to center the combined [target + card] pair.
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
    const groupH = fitsSide ? r.height : r.height + GAP + 270;
    const idealScrollY = Math.max(
      0,
      Math.min(maxScroll, r.top - Math.max(20, (vh - groupH) / 2)),
    );

    if (Math.abs(idealScrollY - window.scrollY) > 12) {
      window.scrollTo({ top: idealScrollY, behavior: reduced ? "auto" : "smooth" });
    }
  }, [open, idx, measureDoc, reduced]);

  // Compute exact card placement in document coordinates.
  const placement = useMemo(() => {
    const estH = cardH;
    if (!docRect) {
      const cardW = Math.min(560, vp.w - 32);
      const cardLeft = Math.max(16, (vp.w - cardW) / 2);
      const cardTop = vp.scrollY + Math.max(24, (vp.h - estH) / 2);
      return {
        cardW,
        cardLeft,
        cardTop,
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
      const cardW = Math.min(460, spaceRight - GAP - 18);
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
        leader: { x1: docRect.left + docRect.width, y1: ly, x2: cardLeft, y2: ly },
        groupTop: Math.min(docRect.top, cardTop),
        groupBottom: Math.max(docRect.top + docRect.height, cardTop + estH),
      };
    }

    if (docRect.height > vp.h * 0.45 && spaceLeft >= 310) {
      const cardW = Math.min(460, spaceLeft - GAP - 18);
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
        leader: { x1: docRect.left, y1: ly, x2: cardLeft + cardW, y2: ly },
        groupTop: Math.min(docRect.top, cardTop),
        groupBottom: Math.max(docRect.top + docRect.height, cardTop + estH),
      };
    }

    const cardW = Math.min(480, vp.w - 32);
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

  const isRed = step.accent === "red";
  const cutout = animRect ?? docRect;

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
          <g key={`leader-${step.id}`} className={`tour-leader ${isRed ? "red" : ""}`}>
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
        className={`tour-ring ${isRed ? "red" : ""} ${cutout ? "shown" : "hidden"}`}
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

      {/* Persistent morphing explanation card — smoothly glides & resizes across width, height, and position */}
      {(() => {
        const cardStyle = {
          width: placement.cardW,
          height: cardH > 0 ? cardH : undefined,
          left: placement.cardLeft,
          top: placement.cardTop,
        };
        const cardInner = (
          <div ref={innerRef} className="tour-card-inner">
            <div className="tour-card-top">
              <span className="tour-section mono">{step.section}</span>
              <div className="tour-meta">
                <span className="tour-step mono">
                  {idx + 1} / {activeSteps.length}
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
                {!isComplete
                  ? "Click anywhere to reveal all"
                  : idx + 1 === activeSteps.length
                    ? "Click anywhere to finish"
                    : "Click anywhere to continue"}
              </span>
            </div>
          </div>
        );
        return useAnimatedEntrance ? (
          <AnimatedContent
            active={open}
            trigger="mount"
            distance={56}
            direction="vertical"
            duration={0.78}
            ease="power3.out"
            scale={0.96}
            blur={4}
            initialOpacity={0}
            className={`tour-card t-resize no-css-enter ${isRed ? "red" : ""} ${!docRect ? "centered" : ""}`}
            style={cardStyle}
          >
            {cardInner}
          </AnimatedContent>
        ) : (
          <div
            className={`tour-card t-resize ${isRed ? "red" : ""} ${!docRect ? "centered" : ""}`}
            style={cardStyle}
          >
            {cardInner}
          </div>
        );
      })()}
    </div>
  );
}
