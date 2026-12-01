/**
 * Full-screen opening gate for ConsensusLab (strict 3-band non-overlapping layout):
 *   - Top band: StrokeText "Consensus■Lab" (#A78BFA stroke -> left wipe fill)
 *     + clean normal subtitle (no scrambled text).
 *   - Center band: dedicated spacious stage for the translucent 3D particle cube
 *     with soft ambient studio glow — zero overlap with text or button.
 *   - Bottom band: liquid-wave HoldButton (2000ms hold, #5227FF wave fill, glow,
 *     0.97 press scale, Space key support + quick click skip).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { PortalHeroScene } from "../three/PortalHeroScene";
import { HoldButton } from "./HoldButton";
import { StrokeText } from "./StrokeText";
import { TermButton } from "./Term";

interface Props {
  open: boolean;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onEnter: () => void;
}

export function PortalGate({ open, theme, onToggleTheme, onEnter }: Props) {
  const [charge, setCharge] = useState(0);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [bursting, setBursting] = useState(false);
  const [exiting, setExiting] = useState(false);
  const exitedRef = useRef(false);

  const triggerEnter = useCallback(() => {
    if (exitedRef.current) return;
    exitedRef.current = true;
    setSpaceHeld(false);
    setBursting(true);
    setExiting(true);
    window.setTimeout(() => {
      onEnter();
    }, 480);
  }, [onEnter]);

  useEffect(() => {
    if (open) {
      exitedRef.current = false;
      setCharge(0);
      setSpaceHeld(false);
      setBursting(false);
      setExiting(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === "Enter") {
        e.preventDefault();
        triggerEnter();
      } else if (e.code === "Space" && !e.repeat) {
        e.preventDefault();
        setSpaceHeld(true);
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        e.preventDefault();
        setSpaceHeld(false);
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

  return (
    <div
      className={`portal-gate ${exiting ? "is-exiting" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label="Enter ConsensusLab"
    >
      {/* Subtle atmospheric lighting backdrop */}
      <div className="portal-gate-glow" aria-hidden />

      <header className="portal-gate-top">
        <span className="portal-gate-tag mono">GENESIS 0x00A4-CL · CSCI2730</span>
        <div className="portal-gate-actions">
          <TermButton variant="ghost" onClick={onToggleTheme}>
            {theme === "light" ? "◐ Dark" : "◑ Light"}
          </TermButton>
          <TermButton variant="ghost" onClick={triggerEnter}>
            Skip →
          </TermButton>
        </div>
      </header>

      {/* Band 1: Clean vector StrokeText title & normal subtitle */}
      <section className="portal-gate-header">
        <StrokeText
          size="hero"
          strokeColor="#A78BFA"
          strokeWidth={1.4}
          drawDuration={1.6}
          fillDelay={0.2}
          stagger={0.05}
          fontSize={128}
          fontWeight={800}
          letterSpacing={-4}
          hoverRedraw
        />
        <p className="portal-gate-sub">
          Three consensus engines. One deterministic simulator.
        </p>
      </section>

      {/* Band 2: Dedicated open 3D particle cube stage — zero overlap with text or button */}
      <section className="portal-gate-cube" aria-hidden>
        <PortalHeroScene mode="idle" charge={charge} burst={bursting} />
      </section>

      {/* Band 3: Liquid-wave HoldButton */}
      <footer className="portal-gate-bottom">
        <HoldButton
          doneLabel="Entered"
          backgroundColor={theme === "dark" ? "#27272a" : "#1d1d1f"}
          fillColor="#5227FF"
          textColor="#f5f5f5"
          fillTextColor="#ffffff"
          size="md"
          radius={14}
          fillDirection="right"
          holdTime={2000}
          releaseTime={200}
          pressScale={0.97}
          wave
          waveAmplitude={6}
          glow
          resetAfter={0}
          externalHolding={spaceHeld}
          onProgress={setCharge}
          onQuickClick={triggerEnter}
          onHold={triggerEnter}
        >
          Hold to enter the lab
        </HoldButton>
        <span className="portal-gate-hint mono">or hold Space · click to skip</span>
      </footer>
    </div>
  );
}
