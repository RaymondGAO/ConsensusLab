/**
 * First-visit interactive onboarding tour.
 *
 * - Document-space overlay: the full-page mask, spotlight cutout, focus ring,
 *   straight leader line, and floating card share the exact same document
 *   coordinate system as the page elements -> physically 0ms lag when scrolling.
 * - Scroll clamping: keeps the combined [target + card] composition inside
 *   the viewport if the user scrolls during the tour.
 * - Full-page dim shadow covers 100% of the document & viewport on every step.
 * - Word-by-word reveal with instant snap-to-complete on the first click,
 *   then smooth fade-out and advance on the second click.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";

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
    body: "Drag this slider to control how many blocks appear per second on screen, from 0.2 up to 5 blocks per second — slow it down to inspect forks or speed it up to watch races unfold.",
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
    title: "Plain-English Narration",
    body: "Every mined block, fork, chain reorganization, and payment reversal is translated here into clear English. For raw counters and JSON logs, expand Developer View at the bottom.",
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
}

const WORD_MS = 60;
const EXIT_MS = 220;
const PAD = 10;
const GAP = 28;

export function OnboardingTour({ open, onFinish }: Props) {
  const maskId = useId();
  const cardRef = useRef<HTMLDivElement>(null);
  const [idx, setIdx] = useState(0);
  const [exiting, setExiting] = useState(false);
  const [ready, setReady] = useState(true);
  const [visibleWords, setVisibleWords] = useState(0);
  const [instantReveal, setInstantReveal] = useState(false);
  const [docRect, setDocRect] = useState<DocRect | null>(null);
  const [docSize, setDocSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  const [vp, setVp] = useState({ w: window.innerWidth, h: window.innerHeight, scrollY: window.scrollY });
  const [cardH, setCardH] = useState(260);

  const reduced = useMemo(
    () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false,
    [],
  );

  const step = TOUR_STEPS[idx];
  const words = useMemo(() => step.body.split(" "), [step.body]);
  const isComplete = visibleWords >= words.length;

  // Reset when reopened.
  useEffect(() => {
    if (open) {
      setIdx(0);
      setExiting(false);
      setReady(true);
      setInstantReveal(reduced);
      setVisibleWords(reduced ? TOUR_STEPS[0].body.split(" ").length : 0);
    }
  }, [open, reduced]);

  // Word-by-word reveal timer.
  useEffect(() => {
    if (!open || exiting || !ready) return;
    if (reduced || instantReveal) {
      setVisibleWords(words.length);
      return;
    }
    setVisibleWords(0);
    let current = 0;
    const timer = window.setInterval(() => {
      current += 1;
      setVisibleWords(current);
      if (current >= words.length) window.clearInterval(timer);
    }, WORD_MS);
    return () => window.clearInterval(timer);
  }, [open, idx, exiting, ready, words, reduced, instantReveal]);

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

  // Compute exact card placement in document coordinates (using real measured card height).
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

    // For tall elements (like 02 Chain), dock cleanly on the right/left side if >= 310px available
    // so the card is 100% visible without clipping or covering the canvas.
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

  // Measure real card height after render so placement & leader line are exact.
  useLayoutEffect(() => {
    if (!open || !ready || !cardRef.current) return;
    const h = cardRef.current.offsetHeight;
    if (h > 0 && Math.abs(h - cardH) > 2) setCardH(h);
  }, [open, ready, idx, step.checklist, cardH]);

  // Single-shot smooth scroll to center the [target + card] pair on step change.
  useLayoutEffect(() => {
    if (!open) return;
    setInstantReveal(reduced);
    const r = measureDoc();
    if (!r) {
      setReady(true);
      return;
    }

    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const maxScroll = Math.max(0, document.documentElement.scrollHeight - vh);
    const fitsSide =
      r.height > vh * 0.45 && (vw - (r.left + r.width) >= 310 || r.left >= 310);
    const groupH = fitsSide ? r.height : r.height + GAP + 265;
    const idealScrollY = Math.max(
      0,
      Math.min(maxScroll, r.top - Math.max(20, (vh - groupH) / 2)),
    );

    const delta = Math.abs(idealScrollY - window.scrollY);
    if (delta > 14 && !reduced) {
      setReady(false);
      window.scrollTo({ top: idealScrollY, behavior: "smooth" });
      let raf = 0;
      let lastY = window.scrollY;
      let stable = 0;
      const poll = () => {
        const curY = window.scrollY;
        if (Math.abs(curY - idealScrollY) < 2 || Math.abs(curY - lastY) < 0.5) stable++;
        else stable = 0;
        lastY = curY;
        if (stable >= 3) {
          measureDoc();
          setReady(true);
        } else {
          raf = window.requestAnimationFrame(poll);
        }
      };
      const cap = window.setTimeout(() => {
        window.cancelAnimationFrame(raf);
        measureDoc();
        setReady(true);
      }, 420);
      raf = window.requestAnimationFrame(poll);
      return () => {
        window.cancelAnimationFrame(raf);
        window.clearTimeout(cap);
      };
    } else {
      if (delta > 2) window.scrollTo({ top: idealScrollY, behavior: "auto" });
      measureDoc();
      setReady(true);
    }
  }, [open, idx, measureDoc, reduced]);

  // Scroll clamping: allow small adjustments but never let the spotlight or card
  // scroll outside the visible viewport! Because the overlay is in document
  // coordinates, tracking itself has literally 0ms lag.
  useEffect(() => {
    if (!open || !ready) return;
    const margin = 16;
    const clampBounds = () => {
      if (!docRect) {
        // Centered modal: keep scroll locked so modal stays centered cleanly.
        return { minY: vp.scrollY, maxY: vp.scrollY };
      }
      const vh = window.innerHeight;
      const maxDocScroll = Math.max(0, document.documentElement.scrollHeight - vh);
      const groupH = placement.groupBottom - placement.groupTop;
      if (groupH + margin * 2 <= vh) {
        // Group fits completely: keep BOTH top and bottom inside viewport.
        const minY = Math.max(0, placement.groupBottom + margin - vh);
        const maxY = Math.min(maxDocScroll, Math.max(0, placement.groupTop - margin));
        return { minY: Math.min(minY, maxY), maxY: Math.max(minY, maxY) };
      }
      // Group taller than viewport: allow panning strictly across its span.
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

    const onScroll = () => {
      const { minY, maxY } = clampBounds();
      if (window.scrollY < minY) window.scrollTo({ top: minY, behavior: "auto" });
      else if (window.scrollY > maxY) window.scrollTo({ top: maxY, behavior: "auto" });
    };

    const onResize = () => measureDoc();
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
    };
  }, [open, ready, docRect, placement.groupTop, placement.groupBottom, vp.scrollY, measureDoc]);

  const advance = useCallback(() => {
    if (exiting || !ready) return;
    // First click while words are still revealing: snap ALL words to 100% instantly!
    if (!isComplete) {
      setInstantReveal(true);
      setVisibleWords(words.length);
      return;
    }
    // Second click: smoothly fade out and advance.
    setExiting(true);
    window.setTimeout(() => {
      if (idx + 1 >= TOUR_STEPS.length) {
        setExiting(false);
        onFinish();
      } else {
        setInstantReveal(false);
        setIdx((i) => i + 1);
        setExiting(false);
      }
    }, reduced ? 0 : EXIT_MS);
  }, [exiting, ready, isComplete, words.length, idx, onFinish, reduced]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onFinish();
      } else if (e.key === " " || e.key === "Enter" || e.key === "ArrowRight") {
        e.preventDefault();
        advance();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, advance, onFinish]);

  if (!open) return null;

  const isRed = step.accent === "red";
  const hidden = exiting || !ready;

  return (
    <div
      className={`tour-overlay ${hidden ? "exiting" : ""}`}
      style={{ width: docSize.w, height: docSize.h }}
      role="dialog"
      aria-modal="true"
      aria-label={step.title}
      onClick={advance}
    >
      {/* Full-document dim backdrop with zero-lag document-space spotlight cutout */}
      <svg className="tour-svg" width={docSize.w} height={docSize.h} aria-hidden>
        <defs>
          <mask id={maskId}>
            <rect x={0} y={0} width={docSize.w} height={docSize.h} fill="white" />
            {docRect && ready && (
              <rect
                x={docRect.left}
                y={docRect.top}
                width={docRect.width}
                height={docRect.height}
                rx={12}
                ry={12}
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
        {placement.leader && ready && (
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
              rx={1.5}
              className="tour-anchor"
            />
            <circle cx={placement.leader.x2} cy={placement.leader.y2} r={3.5} className="tour-anchor" />
          </g>
        )}
      </svg>

      {docRect && ready && (
        <div
          key={`ring-${step.id}`}
          className={`tour-ring ${isRed ? "red" : ""}`}
          style={{
            left: docRect.left,
            top: docRect.top,
            width: docRect.width,
            height: docRect.height,
          }}
          aria-hidden
        />
      )}

      {ready && (
        <div
          key={`card-${step.id}`}
          ref={cardRef}
          className={`tour-card ${isRed ? "red" : ""} ${!docRect ? "centered" : ""}`}
          style={{
            width: placement.cardW,
            left: placement.cardLeft,
            top: placement.cardTop,
          }}
        >
          <div className="tour-card-top">
            <span className="tour-section mono">{step.section}</span>
            <div className="tour-meta">
              <span className="tour-step mono">
                {idx + 1} / {TOUR_STEPS.length}
              </span>
              <button
                className="tour-skip"
                onClick={(e) => {
                  e.stopPropagation();
                  onFinish();
                }}
              >
                Skip
              </button>
            </div>
          </div>

          <h3 className="tour-title">{step.title}</h3>

          <p className={`tour-body ${instantReveal ? "instant" : ""}`}>
            {words.map((word, i) => (
              <span key={`${step.id}-${i}`} className={`tour-word ${i < visibleWords ? "shown" : ""}`}>
                {word}
                {i < words.length - 1 ? " " : ""}
              </span>
            ))}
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
              {TOUR_STEPS.map((s, i) => (
                <i key={s.id} className={i === idx ? "active" : i < idx ? "done" : ""} />
              ))}
            </div>
            <span className="tour-hint">
              {!isComplete
                ? "Click anywhere to reveal all"
                : idx + 1 === TOUR_STEPS.length
                  ? "Click anywhere to finish"
                  : "Click anywhere to continue"}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
