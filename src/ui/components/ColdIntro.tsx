/**
 * Cold-load pre-entry intro choreography with two selectable visual styles so
 * the user can compare both side-by-side:
 *   - "curtain" (Loopsii-inspired): 5 staggered vertical architectural columns
 *     that sweep upward with a crisp monospace 00 -> 100% counter.
 *   - "veil" (BriceLab-inspired): atmospheric studio veil with a diagonal
 *     electric-violet light sweep and radial aperture dissolve.
 *
 * Calls `onRevealStart()` right as the reveal begins so the 3D particle cube
 * assembles from scattered dust and StrokeText starts drawing in sync.
 */
import { useEffect, useRef, useState } from "react";

export type IntroVariant = "curtain" | "veil";

interface Props {
  active: boolean;
  variant: IntroVariant;
  onRevealStart: () => void;
  onComplete: () => void;
}

const COLUMNS = [0, 1, 2, 3, 4];

export function ColdIntro({ active, variant, onRevealStart, onComplete }: Props) {
  const [pct, setPct] = useState(0);
  const [phase, setPhase] = useState<"load" | "reveal" | "done">("load");
  const revealedRef = useRef(false);
  const doneRef = useRef(false);
  const onRevealRef = useRef(onRevealStart);
  const onCompleteRef = useRef(onComplete);
  onRevealRef.current = onRevealStart;
  onCompleteRef.current = onComplete;

  useEffect(() => {
    if (!active) return;

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    revealedRef.current = false;
    doneRef.current = false;

    if (reduced) {
      setPct(100);
      setPhase("done");
      onRevealRef.current();
      onCompleteRef.current();
      return;
    }

    setPct(0);
    setPhase("load");

    const loadDur = 520;
    const totalDur = 1180;
    const start = performance.now();
    let raf = 0;

    const finish = () => {
      if (doneRef.current) return;
      doneRef.current = true;
      setPhase("done");
      onCompleteRef.current();
    };

    const tick = (now: number) => {
      const elapsed = now - start;
      const p = Math.min(1, elapsed / loadDur);
      // Ease-out cubic for snappy counter acceleration
      const eased = 1 - Math.pow(1 - p, 3);
      setPct(Math.round(eased * 100));

      if (elapsed >= loadDur && !revealedRef.current) {
        revealedRef.current = true;
        setPhase("reveal");
        onRevealRef.current();
      }
      if (elapsed >= totalDur) {
        finish();
        return;
      }
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, variant]);

  if (!active || phase === "done") return null;

  const skipNow = () => {
    if (!revealedRef.current) {
      revealedRef.current = true;
      onRevealRef.current();
    }
    if (!doneRef.current) {
      doneRef.current = true;
      setPhase("done");
      onCompleteRef.current();
    }
  };

  return (
    <div
      className={`cold-intro cold-intro--${variant} is-${phase}`}
      onClick={skipNow}
      role="presentation"
    >
      {variant === "curtain" ? (
        <div className="cold-curtain-cols" aria-hidden>
          {COLUMNS.map((idx) => (
            <div
              key={idx}
              className="cold-curtain-col"
              style={{ transitionDelay: `${idx * 52}ms` }}
            />
          ))}
        </div>
      ) : (
        <div className="cold-veil-bg" aria-hidden>
          <div className="cold-veil-sweep" />
          <div className="cold-veil-ring" />
        </div>
      )}

      <div className="cold-intro-hud" aria-hidden>
        <span className="cold-intro-tag mono">GENESIS 0x00A4-CL · CONSENSUSLAB</span>
        <div className="cold-intro-counter mono">
          {String(pct).padStart(2, "0")}
          <span className="cold-intro-pct">%</span>
        </div>
        <div className="cold-intro-bar">
          <div className="cold-intro-bar-fill" style={{ transform: `scaleX(${pct / 100})` }} />
        </div>
      </div>
    </div>
  );
}
