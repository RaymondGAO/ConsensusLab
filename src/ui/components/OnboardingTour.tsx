/**
 * First-visit interactive onboarding tour.
 *
 * - Opens with a concise overview while the simulation stays paused.
 * - Steps sequentially through every major section and sub-control:
 *     • Centers the combined [target + card] composition in the viewport in
 *       one smooth scroll before revealing the spotlight ring (no double-jump).
 *     • Draws a clean, minimal straight leader line from the highlighted target
 *       to the floating card.
 * - Text reveals smoothly word-by-word:
 *     • Clicking anywhere while words are still revealing completes the
 *       current card immediately.
 *     • Clicking anywhere once complete smoothly fades out and advances.
 * - Ends with a clear action checklist telling the user what to click
 *   first, keeping the simulation paused so they press Play themselves.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useState } from "react";

export interface TourStep {
  id: string;
  /** `data-tour` attribute of the highlighted DOM element; omitted for centered modals. */
  target?: string;
  section: string;
  title: string;
  body: string;
  /** Emphasize the spotlight ring and leader line in signal red. */
  accent?: "red";
  /** Optional final action checklist items (shown on the closing step). */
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
    body: "Watch blocks arrive along three lanes: the public chain in the center, forks and orphans below, and the attacker's hidden chain in red above. Each block displays its leading 00 SHA-256 hash and confirmation depth, while the four miners at the bottom race to find the next nonce. Click any block to inspect its transactions.",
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

interface Rect {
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
const GAP = 32;

export function OnboardingTour({ open, onFinish }: Props) {
  const maskId = useId();
  const [idx, setIdx] = useState(0);
  const [exiting, setExiting] = useState(false);
  const [ready, setReady] = useState(true);
  const [visibleWords, setVisibleWords] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [vp, setVp] = useState({ w: window.innerWidth, h: window.innerHeight });

  const reduced = useMemo(
    () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false,
    [],
  );

  const step = TOUR_STEPS[idx];
  const words = useMemo(() => step.body.split(" "), [step.body]);
  const isComplete = visibleWords >= words.length;

  // Reset to step 0 whenever reopened.
  useEffect(() => {
    if (open) {
      setIdx(0);
      setExiting(false);
      setReady(true);
      setVisibleWords(reduced ? TOUR_STEPS[0].body.split(" ").length : 0);
    }
  }, [open, reduced]);

  // Word-by-word reveal timer starts once the step is positioned and ready.
  useEffect(() => {
    if (!open || exiting || !ready) return;
    if (reduced) {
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
  }, [open, idx, exiting, ready, words, reduced]);

  const measure = useCallback(() => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    setVp({ w, h });
    if (!step.target) {
      setRect(null);
      return;
    }
    const el = document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`);
    if (!el) {
      setRect(null);
      return;
    }
    const r = el.getBoundingClientRect();
    setRect({
      left: r.left - PAD,
      top: r.top - PAD,
      width: r.width + PAD * 2,
      height: r.height + PAD * 2,
    });
  }, [step.target]);

  // Single-shot positioning: center the combined [target + card] pair in the
  // viewport BEFORE revealing the spotlight & card so nothing jumps twice.
  useLayoutEffect(() => {
    if (!open) return;

    if (!step.target) {
      setRect(null);
      setReady(true);
      return;
    }

    const el = document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`);
    if (!el) {
      setRect(null);
      setReady(true);
      return;
    }

    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const r = el.getBoundingClientRect();
    const docTop = window.scrollY + r.top;
    const cardW = Math.min(480, vw - 32);
    const estCardH = 260;

    // Decide if card will sit side-by-side (left/right) or stacked (below/above)
    // so we center the combined composition cleanly.
    const fitsSide =
      r.height > vh * 0.45 &&
      (vw - (r.left + r.width) >= cardW + GAP + 24 || r.left >= cardW + GAP + 24);
    const groupH = fitsSide ? r.height : r.height + GAP + estCardH;
    const idealScrollY = Math.max(
      0,
      Math.min(
        document.documentElement.scrollHeight - vh,
        docTop - Math.max(24, (vh - groupH) / 2),
      ),
    );

    const delta = Math.abs(idealScrollY - window.scrollY);
    if (delta > 14 && !reduced) {
      setReady(false);
      window.scrollTo({ top: idealScrollY, behavior: "smooth" });
      let settleTimer = 0;
      let lastY = window.scrollY;
      let stableFrames = 0;
      const poll = () => {
        const curY = window.scrollY;
        if (Math.abs(curY - idealScrollY) < 2 || Math.abs(curY - lastY) < 0.5) {
          stableFrames++;
        } else {
          stableFrames = 0;
        }
        lastY = curY;
        if (stableFrames >= 3) {
          measure();
          setReady(true);
        } else {
          settleTimer = window.requestAnimationFrame(poll);
        }
      };
      const hardCap = window.setTimeout(() => {
        window.cancelAnimationFrame(settleTimer);
        measure();
        setReady(true);
      }, 420);
      settleTimer = window.requestAnimationFrame(poll);
      return () => {
        window.cancelAnimationFrame(settleTimer);
        window.clearTimeout(hardCap);
      };
    } else {
      if (delta > 2) window.scrollTo({ top: idealScrollY, behavior: "auto" });
      measure();
      setReady(true);
    }
  }, [open, idx, step.target, measure, reduced]);

  // Keep aligned if the user resizes the window mid-tour.
  useEffect(() => {
    if (!open) return;
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [open, measure]);

  const advance = useCallback(() => {
    if (exiting || !ready) return;
    if (!isComplete) {
      setVisibleWords(words.length);
      return;
    }
    setExiting(true);
    window.setTimeout(() => {
      if (idx + 1 >= TOUR_STEPS.length) {
        setExiting(false);
        onFinish();
      } else {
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

  // Compute card placement & a clean straight leader line (zero unnecessary bends).
  const cardW = Math.min(step.target ? 480 : 560, vp.w - 32);
  const estCardH = step.checklist ? 420 : 265;
  let cardLeft = (vp.w - cardW) / 2;
  let cardTop = Math.max(24, (vp.h - estCardH) / 2);
  let leader: { x1: number; y1: number; x2: number; y2: number } | null = null;

  if (rect && ready) {
    const spaceBelow = vp.h - (rect.top + rect.height);
    const spaceAbove = rect.top;
    const spaceRight = vp.w - (rect.left + rect.width);
    const spaceLeft = rect.left;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    if (spaceBelow >= estCardH + GAP) {
      // Directly below target -> single straight vertical line
      cardLeft = Math.max(16, Math.min(vp.w - cardW - 16, cx - cardW / 2));
      cardTop = rect.top + rect.height + GAP;
      const lx = Math.max(
        Math.max(rect.left + 16, cardLeft + 24),
        Math.min(Math.min(rect.left + rect.width - 16, cardLeft + cardW - 24), cx),
      );
      leader = { x1: lx, y1: rect.top + rect.height, x2: lx, y2: cardTop };
    } else if (spaceAbove >= estCardH + GAP) {
      // Directly above target -> single straight vertical line
      cardLeft = Math.max(16, Math.min(vp.w - cardW - 16, cx - cardW / 2));
      cardTop = Math.max(16, rect.top - estCardH - GAP);
      const lx = Math.max(
        Math.max(rect.left + 16, cardLeft + 24),
        Math.min(Math.min(rect.left + rect.width - 16, cardLeft + cardW - 24), cx),
      );
      leader = { x1: lx, y1: rect.top, x2: lx, y2: cardTop + estCardH };
    } else if (spaceRight >= cardW + GAP) {
      // Directly to the right -> single straight horizontal line
      cardLeft = rect.left + rect.width + GAP;
      cardTop = Math.max(16, Math.min(vp.h - estCardH - 16, cy - estCardH / 2));
      const ly = Math.max(
        Math.max(rect.top + 18, cardTop + 28),
        Math.min(Math.min(rect.top + rect.height - 18, cardTop + estCardH - 28), cy),
      );
      leader = { x1: rect.left + rect.width, y1: ly, x2: cardLeft, y2: ly };
    } else if (spaceLeft >= cardW + GAP) {
      // Directly to the left -> single straight horizontal line
      cardLeft = Math.max(16, rect.left - cardW - GAP);
      cardTop = Math.max(16, Math.min(vp.h - estCardH - 16, cy - estCardH / 2));
      const ly = Math.max(
        Math.max(rect.top + 18, cardTop + 28),
        Math.min(Math.min(rect.top + rect.height - 18, cardTop + estCardH - 28), cy),
      );
      leader = { x1: rect.left, y1: ly, x2: cardLeft + cardW, y2: ly };
    } else {
      // Tight viewport fallback: neatly docked bottom-right, straight short link
      cardLeft = Math.max(16, vp.w - cardW - 24);
      cardTop = Math.max(16, vp.h - estCardH - 24);
      const lx = Math.max(cardLeft + 24, Math.min(cardLeft + cardW - 24, cx));
      leader = { x1: lx, y1: Math.min(rect.top + rect.height, cardTop - 16), x2: lx, y2: cardTop };
    }
  }

  const isRed = step.accent === "red";
  const hidden = exiting || !ready;

  return (
    <div
      className={`tour-overlay ${hidden ? "exiting" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={step.title}
      onClick={advance}
    >
      <svg className="tour-svg" width={vp.w} height={vp.h} aria-hidden>
        <defs>
          <mask id={maskId}>
            <rect x={0} y={0} width={vp.w} height={vp.h} fill="white" />
            {rect && ready && (
              <rect
                x={rect.left}
                y={rect.top}
                width={rect.width}
                height={rect.height}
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
          width={vp.w}
          height={vp.h}
          className="tour-backdrop"
          mask={`url(#${maskId})`}
        />
        {leader && (
          <g className={`tour-leader ${isRed ? "red" : ""}`}>
            <line x1={leader.x1} y1={leader.y1} x2={leader.x2} y2={leader.y2} />
            <rect x={leader.x1 - 4} y={leader.y1 - 4} width={8} height={8} rx={1.5} className="tour-anchor" />
            <circle cx={leader.x2} cy={leader.y2} r={3.5} className="tour-anchor" />
          </g>
        )}
      </svg>

      {rect && ready && (
        <div
          className={`tour-ring ${isRed ? "red" : ""}`}
          style={{
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height,
          }}
          aria-hidden
        />
      )}

      {ready && (
        <div
          className={`tour-card ${isRed ? "red" : ""} ${!rect ? "centered" : ""}`}
          style={{
            width: cardW,
            left: cardLeft,
            top: cardTop,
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

          <p className="tour-body">
            {words.map((word, i) => (
              <span key={`${step.id}-${i}`} className={`tour-word ${i < visibleWords ? "shown" : ""}`}>
                {word}
                {i < words.length - 1 ? " " : ""}
              </span>
            ))}
          </p>

          {step.checklist && (
            <ol className={`tour-checklist ${isComplete ? "shown" : ""}`}>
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
