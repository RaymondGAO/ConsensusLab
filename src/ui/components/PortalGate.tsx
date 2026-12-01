/**
 * BriceLab-inspired full-screen opening gate for ConsensusLab:
 *   - Sculpted Three.js 3D lit monolith + orbiting particles behind center.
 *   - Large vector StrokeText "Consensus■Lab" + hex-decoded ScrambledText.
 *   - Interactive "Hold to enter the lab · or hold Space" charge ring (0 → 100%).
 *   - Quick single click (< 220ms) or Escape immediately enters without waiting.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { PortalHeroScene } from "../three/PortalHeroScene";
import { ScrambledText } from "./ScrambledText";
import { StrokeText } from "./StrokeText";
import { TermButton } from "./Term";

interface Props {
  open: boolean;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onEnter: () => void;
}

const CHARGE_MS = 1050;
const QUICK_CLICK_MS = 220;

export function PortalGate({ open, theme, onToggleTheme, onEnter }: Props) {
  const [charge, setCharge] = useState(0);
  const [holding, setHolding] = useState(false);
  const [exiting, setExiting] = useState(false);

  const holdingRef = useRef(false);
  const chargeRef = useRef(0);
  const downAtRef = useRef(0);
  const exitedRef = useRef(false);

  const triggerEnter = useCallback(() => {
    if (exitedRef.current) return;
    exitedRef.current = true;
    holdingRef.current = false;
    setHolding(false);
    setCharge(1);
    setExiting(true);
    window.setTimeout(() => {
      onEnter();
    }, 440);
  }, [onEnter]);

  // Reset state whenever reopened.
  useEffect(() => {
    if (open) {
      exitedRef.current = false;
      holdingRef.current = false;
      chargeRef.current = 0;
      setCharge(0);
      setHolding(false);
      setExiting(false);
    }
  }, [open]);

  // Continuous charge / drain rAF loop.
  useEffect(() => {
    if (!open) return;
    let raf = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(50, now - last);
      last = now;
      if (!exitedRef.current) {
        const next = holdingRef.current
          ? Math.min(1, chargeRef.current + dt / CHARGE_MS)
          : Math.max(0, chargeRef.current - dt / 480);
        if (Math.abs(next - chargeRef.current) > 0.001) {
          chargeRef.current = next;
          setCharge(next);
        }
        if (next >= 1) {
          triggerEnter();
          return;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [open, triggerEnter]);

  // Keyboard support: hold Space to charge, Escape/Enter to skip immediately.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === "Enter") {
        e.preventDefault();
        triggerEnter();
      } else if (e.code === "Space" && !e.repeat) {
        e.preventDefault();
        downAtRef.current = performance.now();
        holdingRef.current = true;
        setHolding(true);
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        e.preventDefault();
        holdingRef.current = false;
        setHolding(false);
      }
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
    };
  }, [open, triggerEnter]);

  if (!open) return null;

  const pct = Math.round(charge * 100);
  const ringR = 26;
  const ringC = 2 * Math.PI * ringR;
  const ringOffset = ringC * (1 - charge);

  const onHoldStart = () => {
    downAtRef.current = performance.now();
    holdingRef.current = true;
    setHolding(true);
  };

  const onHoldEnd = () => {
    const heldMs = performance.now() - downAtRef.current;
    holdingRef.current = false;
    setHolding(false);
    // Quick single click skips directly into the portal.
    if (heldMs < QUICK_CLICK_MS && !exitedRef.current) {
      triggerEnter();
    }
  };

  return (
    <div
      className={`portal-gate ${holding ? "is-holding" : ""} ${exiting ? "is-exiting" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label="Enter ConsensusLab"
    >
      <div className="portal-gate-bg">
        <PortalHeroScene mode="idle" charge={charge} />
      </div>

      <header className="portal-gate-top">
        <span className="portal-gate-tag mono">
          <ScrambledText intro duration={750}>
            GENESIS 0x00A4-CL · CSCI2730
          </ScrambledText>
        </span>
        <div className="portal-gate-actions">
          <TermButton variant="ghost" onClick={onToggleTheme}>
            {theme === "light" ? "◐ Dark" : "◑ Light"}
          </TermButton>
          <TermButton variant="ghost" onClick={triggerEnter}>
            Skip →
          </TermButton>
        </div>
      </header>

      <main className="portal-gate-center">
        <StrokeText size="hero" drawDuration={1.45} fillDelay={0.22} />
        <p className="portal-gate-sub mono">
          <ScrambledText intro duration={1050} radius={110}>
            Three consensus engines. One deterministic simulator.
          </ScrambledText>
        </p>
      </main>

      <footer className="portal-gate-bottom">
        <button
          type="button"
          className="gate-hold-btn"
          onPointerDown={onHoldStart}
          onPointerUp={onHoldEnd}
          onPointerLeave={() => {
            holdingRef.current = false;
            setHolding(false);
          }}
          onPointerCancel={() => {
            holdingRef.current = false;
            setHolding(false);
          }}
        >
          <span className="gate-ring-wrap" aria-hidden>
            <svg viewBox="0 0 64 64" className="gate-ring-svg">
              <circle cx={32} cy={32} r={ringR} className="gate-ring-track" />
              <circle
                cx={32}
                cy={32}
                r={ringR}
                className="gate-ring-fill"
                strokeDasharray={ringC}
                strokeDashoffset={ringOffset}
              />
            </svg>
            <span className="gate-ring-dot" />
          </span>
          <span className="gate-hold-copy">
            <strong>Hold to enter the lab</strong>
            <span className="mono">or hold Space · click to skip</span>
          </span>
          <span className="gate-pct mono">{String(pct).padStart(2, "0")}%</span>
        </button>
      </footer>
    </div>
  );
}
