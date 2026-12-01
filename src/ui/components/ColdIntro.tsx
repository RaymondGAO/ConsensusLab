/**
 * Loopsii-inspired two-act architectural opening loader adapted for ConsensusLab:
 *
 *   Act 1 (Box Assembly, 0.0s -> 2.2s):
 *     - Full-viewport Electric Violet curtain (#C4B5FD light / #5227FF dark).
 *     - 4 corner dots fly in from viewport corners (0.10s, 1.1s, power3.inOut, 0.04s stagger).
 *     - 2 full-height vertical lines (0.55s) & 2 full-width horizontal lines (0.65s) grow from center.
 *     - 1px center square frame fades in (1.20s, 0.4s, power2.out).
 *     - Center isometric cube emblem draws via SVG strokeDashoffset (0.90s, 0.7s linear).
 *     - Bottom monospace "000 %" counter climbs to "100 %" (0.30s, 1.9s, power2.inOut)
 *       gated by real document/font readiness.
 *
 *   Act 2 (Handoff & Curtain Reveal, 0.0s -> 1.65s):
 *     - Counter fades out (0.00s, 0.3s) & isometric cube emblem reverse-erases (0.00s, 0.47s).
 *     - Center box morphs (0.30s, 0.8s, power3.inOut) onto the Gate's 3D particle cube slot.
 *     - Curtain sheet slides upward y: 0 -> -100% (0.60s, 1.0s, power3.inOut).
 *     - Triggers `onRevealStart()` at 0.68s so ShapeGrid, 8,400-particle 3D cube assembly,
 *       StrokeText draw, top bar drop, and HoldButton rise unfold in exact sync.
 *
 * Click anywhere or press Escape to skip immediately. Zero external animation dependencies.
 */
import { useEffect, useRef, useState } from "react";

interface Props {
  active: boolean;
  targetEl?: HTMLElement | null;
  onRevealStart: () => void;
  onComplete: () => void;
}

const clamp01 = (v: number) => (v <= 0 ? 0 : v >= 1 ? 1 : v);
const power2In = (t: number) => t * t;
const power2Out = (t: number) => 1 - (1 - t) * (1 - t);
const power2InOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const power3InOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

const seg = (elapsed: number, start: number, dur: number, ease: (t: number) => number) =>
  ease(clamp01((elapsed - start) / dur));

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function ColdIntro({ active, targetEl = null, onRevealStart, onComplete }: Props) {
  const [done, setDone] = useState(false);

  const sheetRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const lineTopRef = useRef<HTMLDivElement>(null);
  const lineBottomRef = useRef<HTMLDivElement>(null);
  const lineLeftRef = useRef<HTMLDivElement>(null);
  const lineRightRef = useRef<HTMLDivElement>(null);
  const dotRefs = useRef<(HTMLDivElement | null)[]>([]);
  const counterRef = useRef<HTMLDivElement>(null);
  const counterValRef = useRef<HTMLSpanElement>(null);
  const logoRef = useRef<HTMLDivElement>(null);
  const svgPathsRef = useRef<(SVGPathElement | null)[]>([]);

  const targetElRef = useRef<HTMLElement | null>(targetEl);
  const onRevealRef = useRef(onRevealStart);
  const onCompleteRef = useRef(onComplete);
  targetElRef.current = targetEl;
  onRevealRef.current = onRevealStart;
  onCompleteRef.current = onComplete;

  const revealedRef = useRef(false);
  const finishedRef = useRef(false);

  const skipNow = () => {
    if (!revealedRef.current) {
      revealedRef.current = true;
      onRevealRef.current();
    }
    if (!finishedRef.current) {
      finishedRef.current = true;
      setDone(true);
      onCompleteRef.current();
    }
  };

  useEffect(() => {
    if (!active) return;

    setDone(false);
    revealedRef.current = false;
    finishedRef.current = false;

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (reduced) {
      revealedRef.current = true;
      onRevealRef.current();
      const timer = window.setTimeout(() => {
        if (!finishedRef.current) {
          finishedRef.current = true;
          setDone(true);
          onCompleteRef.current();
        }
      }, 260);
      return () => window.clearTimeout(timer);
    }

    const sheet = sheetRef.current;
    const box = boxRef.current;
    const frame = frameRef.current;
    const lineTop = lineTopRef.current;
    const lineBottom = lineBottomRef.current;
    const lineLeft = lineLeftRef.current;
    const lineRight = lineRightRef.current;
    const counter = counterRef.current;
    const counterVal = counterValRef.current;
    const logo = logoRef.current;
    if (
      !sheet ||
      !box ||
      !frame ||
      !lineTop ||
      !lineBottom ||
      !lineLeft ||
      !lineRight ||
      !counter ||
      !counterVal ||
      !logo
    ) {
      return;
    }

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const sp = Math.min(2560, Math.max(1200, vw)) / 1920;
    const side = Math.min((vw <= 479 ? 150 : 290) * sp, vw - 48, vh * 0.44);
    const sqLeft = (vw - side) / 2;
    const sqTop = (vh - side) / 2;

    // Place centered square & isometric cube emblem
    box.style.left = `${sqLeft}px`;
    box.style.top = `${sqTop}px`;
    box.style.width = `${side}px`;
    box.style.height = `${side}px`;
    box.style.visibility = "visible";

    const logoSize = Math.round(side * 0.34);
    logo.style.left = `${sqLeft + (side - logoSize) / 2}px`;
    logo.style.top = `${sqTop + (side - logoSize) / 2}px`;
    logo.style.width = `${logoSize}px`;
    logo.style.height = `${logoSize}px`;
    logo.style.visibility = "visible";

    // Measure SVG path lengths for crisp strokeDashoffset draw & reverse erase
    const paths = svgPathsRef.current.filter((p): p is SVGPathElement => Boolean(p));
    const pathLens = paths.map((p) => {
      const len = p.getTotalLength();
      p.style.strokeDasharray = `${len}`;
      p.style.strokeDashoffset = `${len}`;
      return len;
    });

    // Corner dot starting offsets from viewport corners (40 * sp inset)
    const inset = 40 * sp;
    const dotStarts: [number, number][] = [
      [inset - sqLeft, inset - sqTop],
      [vw - inset - (sqLeft + side), inset - sqTop],
      [vw - inset - (sqLeft + side), vh - inset - (sqTop + side)],
      [inset - sqLeft, vh - inset - (sqTop + side)],
    ];

    // Real readiness gate (fonts + 2 animation frames)
    let workReady = 0.25;
    let fontsDone = false;
    const fontsPromise = document.fonts?.ready ?? Promise.resolve();
    fontsPromise.then(() => {
      fontsDone = true;
    });

    const ENTER_DUR = 2.25;
    const EXIT_DUR = 1.65;
    let phase: "enter" | "exit" = "enter";
    let phaseStart = performance.now();
    let raf = 0;

    // Target handoff rect (measured at the start of Act 2)
    let tgtLeft = sqLeft;
    let tgtTop = sqTop;
    let tgtW = side;
    let tgtH = side;

    const tick = (now: number) => {
      if (finishedRef.current) return;
      const elapsed = (now - phaseStart) / 1000;

      if (phase === "enter") {
        // Real work readiness smoothly approaches 1.0 once fonts settle
        const wantWork = fontsDone ? 1 : 0.78;
        workReady += (wantWork - workReady) * 0.14;
        if (fontsDone && workReady > 0.992) workReady = 1;

        // 4 corner dots fly in (0.10s, 1.1s, power3.inOut, stagger 0.04s)
        dotRefs.current.forEach((dot, i) => {
          if (!dot) return;
          const t = seg(elapsed, 0.1 + i * 0.04, 1.1, power3InOut);
          const x = lerp(dotStarts[i][0], 0, t);
          const y = lerp(dotStarts[i][1], 0, t);
          dot.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
          dot.style.opacity = "1";
        });

        // 2 vertical lines (0.55s, 1.0s) & 2 horizontal lines (0.65s, 1.0s)
        const sy = seg(elapsed, 0.55, 1.0, power3InOut);
        const sx = seg(elapsed, 0.65, 1.0, power3InOut);
        lineLeft.style.transform = `scaleY(${sy.toFixed(5)})`;
        lineRight.style.transform = `scaleY(${sy.toFixed(5)})`;
        lineTop.style.transform = `scaleX(${sx.toFixed(5)})`;
        lineBottom.style.transform = `scaleX(${sx.toFixed(5)})`;

        // 1px square border (1.20s, 0.4s, power2.out)
        frame.style.opacity = seg(elapsed, 1.2, 0.4, power2Out).toFixed(4);

        // Counter fade-in (0.30s, 0.4s) & 000 -> 100 climb (0.30s, 1.9s, power2.inOut)
        counter.style.opacity = seg(elapsed, 0.3, 0.4, power2Out).toFixed(4);
        const visProg = seg(elapsed, 0.3, 1.9, power2InOut);
        const pct = Math.min(Math.round(visProg * 100), Math.round(workReady * 100));
        counterVal.textContent = String(pct).padStart(3, "0");

        // Center isometric cube emblem linear stroke draw (0.90s, 0.70s)
        const logoDraw = clamp01((elapsed - 0.9) / 0.7);
        paths.forEach((p, idx) => {
          p.style.strokeDashoffset = `${(pathLens[idx] * (1 - logoDraw)).toFixed(2)}`;
        });

        if (elapsed >= ENTER_DUR && workReady >= 0.999) {
          // Transition to Act 2: measure Gate's 3D particle cube slot
          const anchor = targetElRef.current;
          if (anchor) {
            const r = anchor.getBoundingClientRect();
            if (r.width > 40 && r.height > 40) {
              // Fit a crisp architectural frame around the centered 3D particle cube
              const boxSide = Math.min(r.width, r.height) * 0.92;
              tgtW = boxSide;
              tgtH = boxSide;
              tgtLeft = r.left + (r.width - boxSide) / 2;
              tgtTop = r.top + (r.height - boxSide) / 2;
            }
          }
          phase = "exit";
          phaseStart = now;
        }
      } else {
        // Act 2: Handoff & Curtain Reveal
        // 0.00s: Counter extinguishes (0.30s, power2.in)
        counter.style.opacity = (1 - seg(elapsed, 0, 0.3, power2In)).toFixed(4);

        // 0.00s: Center cube emblem reverse-erases at 1.5x speed (0.47s linear)
        const erase = clamp01(elapsed / 0.47);
        paths.forEach((p, idx) => {
          p.style.strokeDashoffset = `${(pathLens[idx] * erase).toFixed(2)}`;
        });
        if (erase >= 1) logo.style.opacity = "0";

        // 0.30s: Inner 1px border fades out (0.50s, power2.out)
        frame.style.opacity = (1 - seg(elapsed, 0.3, 0.5, power2Out)).toFixed(4);

        // 0.30s: Box morphs smoothly onto Gate's 3D particle cube slot (0.80s, power3.inOut)
        const morph = seg(elapsed, 0.3, 0.8, power3InOut);
        box.style.left = `${lerp(sqLeft, tgtLeft, morph).toFixed(2)}px`;
        box.style.top = `${lerp(sqTop, tgtTop, morph).toFixed(2)}px`;
        box.style.width = `${lerp(side, tgtW, morph).toFixed(2)}px`;
        box.style.height = `${lerp(side, tgtH, morph).toFixed(2)}px`;

        // 0.60s: Electric Violet curtain slides upward y: 0 -> -100% (1.00s, power3.inOut)
        const slide = seg(elapsed, 0.6, 1.0, power3InOut);
        sheet.style.transform = `translate3d(0, ${(-slide * 100).toFixed(3)}%, 0)`;

        // 0.68s: Start Gate reveal (ShapeGrid + 8,400 particles + StrokeText + Top bar + HoldButton)
        if (elapsed >= 0.68 && !revealedRef.current) {
          revealedRef.current = true;
          onRevealRef.current();
        }

        // 1.15s -> 1.55s: Fade out helper lines & corner dots cleanly after handoff
        const scaffoldAlpha = 1 - seg(elapsed, 1.15, 0.4, power2Out);
        const sa = scaffoldAlpha.toFixed(4);
        lineTop.style.opacity = sa;
        lineBottom.style.opacity = sa;
        lineLeft.style.opacity = sa;
        lineRight.style.opacity = sa;
        dotRefs.current.forEach((dot) => {
          if (dot) dot.style.opacity = sa;
        });

        if (elapsed >= EXIT_DUR) {
          finishedRef.current = true;
          setDone(true);
          onCompleteRef.current();
          return;
        }
      }

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        skipNow();
      }
    };
    window.addEventListener("keydown", onKey);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey);
    };
  }, [active]);

  if (!active || done) return null;

  return (
    <div
      className="cl-loader"
      onClick={skipNow}
      role="presentation"
      title="Click or press Esc to skip"
    >
      {/* Full-viewport Electric Violet curtain sheet */}
      <div ref={sheetRef} className="cl-loader-sheet" aria-hidden />

      {/* Architectural assembly box + full-viewport crosshairs + 4 corner dots */}
      <div ref={boxRef} className="cl-loader-box" aria-hidden>
        <div ref={lineTopRef} className="cl-loader-line cl-loader-line-x cl-loader-line-x--top" />
        <div
          ref={lineBottomRef}
          className="cl-loader-line cl-loader-line-x cl-loader-line-x--bottom"
        />
        <div ref={lineLeftRef} className="cl-loader-line cl-loader-line-y cl-loader-line-y--left" />
        <div
          ref={lineRightRef}
          className="cl-loader-line cl-loader-line-y cl-loader-line-y--right"
        />
        <div ref={frameRef} className="cl-loader-frame" />
        <div
          ref={(el) => {
            dotRefs.current[0] = el;
          }}
          className="cl-loader-dot cl-loader-dot--tl"
        />
        <div
          ref={(el) => {
            dotRefs.current[1] = el;
          }}
          className="cl-loader-dot cl-loader-dot--tr"
        />
        <div
          ref={(el) => {
            dotRefs.current[2] = el;
          }}
          className="cl-loader-dot cl-loader-dot--br"
        />
        <div
          ref={(el) => {
            dotRefs.current[3] = el;
          }}
          className="cl-loader-dot cl-loader-dot--bl"
        />
      </div>

      {/* Center ConsensusLab Isometric Cube emblem drawn via strokeDashoffset */}
      <div ref={logoRef} className="cl-loader-logo" aria-hidden>
        <svg viewBox="0 0 100 100" fill="none" aria-hidden>
          <path
            ref={(el) => {
              svgPathsRef.current[0] = el;
            }}
            d="M50 10 L85 30 L85 70 L50 90 L15 70 L15 30 Z"
            stroke="currentColor"
            strokeWidth="5.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            ref={(el) => {
              svgPathsRef.current[1] = el;
            }}
            d="M15 30 L50 50 L85 30 M50 50 L50 90"
            stroke="currentColor"
            strokeWidth="5.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      {/* Bottom centered monospace counter */}
      <div ref={counterRef} className="cl-loader-counter mono" aria-hidden>
        <span ref={counterValRef}>000</span> %
      </div>
    </div>
  );
}
