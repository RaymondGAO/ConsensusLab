/**
 * Full-screen opening gate for ConsensusLab (strict 3-band non-overlapping layout):
 *   - Backdrop: React Bits <ShapeGrid /> drifting square grid with rainbow
 *     spotlight, click cascades, theme-adaptive line contrast, radial intro
 *     synced with ColdIntro, and live drift/glow boost while HoldButton charges.
 *   - Top band: GENESIS tag, intro-style switcher (Curtain vs. Veil), theme toggle, Skip.
 *   - Header band: StrokeText "Consensus■Lab" (#A78BFA stroke -> left wipe fill)
 *     + clean normal subtitle.
 *   - Center band: dedicated spacious anchor slot (`.portal-gate-cube`) tracked
 *     by the persistent 8,400-particle 3D WebGL stage — zero overlap with text
 *     or HoldButton.
 *   - Bottom band: liquid-wave HoldButton (2000ms hold, #5227FF wave fill, glow,
 *     0.97 press scale, Space key support + quick click skip).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { IntroVariant } from "./ColdIntro";
import { HoldButton } from "./HoldButton";
import { ShapeGrid } from "./ShapeGrid";
import { StrokeText } from "./StrokeText";
import { TermButton } from "./Term";

interface Props {
  open: boolean;
  exiting: boolean;
  revealed: boolean;
  theme: "light" | "dark";
  introVariant: IntroVariant;
  onSelectIntroVariant: (v: IntroVariant) => void;
  onToggleTheme: () => void;
  onChargeChange: (charge: number) => void;
  onCubeSlotRef: (el: HTMLElement | null) => void;
  onEnter: () => void;
}

export function PortalGate({
  open,
  exiting,
  revealed,
  theme,
  introVariant,
  onSelectIntroVariant,
  onToggleTheme,
  onChargeChange,
  onCubeSlotRef,
  onEnter,
}: Props) {
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [localCharge, setLocalCharge] = useState(0);
  const enteredRef = useRef(false);

  const handleProgress = useCallback(
    (p: number) => {
      setLocalCharge(p);
      onChargeChange(p);
    },
    [onChargeChange],
  );

  const triggerEnter = useCallback(() => {
    if (enteredRef.current) return;
    enteredRef.current = true;
    setSpaceHeld(false);
    setLocalCharge(0);
    onChargeChange(0);
    onEnter();
  }, [onChargeChange, onEnter]);

  useEffect(() => {
    if (open && !exiting) {
      enteredRef.current = false;
      setSpaceHeld(false);
      setLocalCharge(0);
    }
  }, [open, exiting]);

  useEffect(() => {
    if (!open || exiting) return;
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
  }, [open, exiting, triggerEnter]);

  if (!open) return null;

  const isDark = theme === "dark";

  return (
    <div
      className={`portal-gate ${revealed ? "is-revealed" : ""} ${exiting ? "is-exiting" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label="Enter ConsensusLab"
    >
      {/* Interactive drifting ShapeGrid backdrop synced with ColdIntro & HoldButton charge */}
      <div className="portal-gate-grid" aria-hidden>
        {revealed && (
          <ShapeGrid
            key={`gate-grid-${introVariant}`}
            shape="square"
            direction="diagonal"
            lineColor={isDark ? "#2a2734" : "rgba(29, 29, 31, 0.075)"}
            hoverColor={isDark ? "#ffffff" : "#7c5cff"}
            hoverFillColor={isDark ? "#ffffff" : "#a78bfa"}
            fillOpacity={0.1}
            cellSize={40}
            speed={0.5 + localCharge * 1.3}
            tiltX={0}
            tiltY={0}
            rainbow
            excludePurple
            trail={0.5}
            glow={0.2 + localCharge * 0.32}
            fade={0.7}
            clickCascade
            intro
            opacity={isDark ? 0.92 : 0.82}
          />
        )}
      </div>

      {/* Subtle atmospheric lighting backdrop */}
      <div className="portal-gate-glow" aria-hidden />

      <header className="portal-gate-top">
        <span className="portal-gate-tag mono">GENESIS 0x00A4-CL · CSCI2730</span>
        <div className="portal-gate-actions">
          <div className="intro-style-switch" role="group" aria-label="Intro animation style">
            <button
              type="button"
              className={`intro-style-btn mono ${introVariant === "curtain" ? "is-active" : ""}`}
              onClick={() => onSelectIntroVariant("curtain")}
              title="Replay Loopsii-style 5-column curtain intro"
            >
              Curtain
            </button>
            <button
              type="button"
              className={`intro-style-btn mono ${introVariant === "veil" ? "is-active" : ""}`}
              onClick={() => onSelectIntroVariant("veil")}
              title="Replay BriceLab-style studio light-sweep intro"
            >
              Veil
            </button>
          </div>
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
        {revealed ? (
          <StrokeText
            key={`gate-st-${introVariant}`}
            size="hero"
            strokeColor="#A78BFA"
            strokeWidth={1.4}
            drawDuration={1.6}
            fillDelay={0.2}
            stagger={0.05}
            fontSize={128}
            fontWeight={800}
            letterSpacing={-4}
            hoverRedraw={false}
          />
        ) : (
          <div className="stroke-wordmark-placeholder" aria-hidden />
        )}
        <p className="portal-gate-sub">
          Three consensus engines. One deterministic simulator.
        </p>
      </section>

      {/* Band 2: Anchor slot tracked by the persistent 3D particle cube */}
      <section className="portal-gate-cube" ref={onCubeSlotRef} aria-hidden />

      {/* Band 3: Liquid-wave HoldButton */}
      <footer className="portal-gate-bottom">
        <HoldButton
          doneLabel="Entered"
          backgroundColor={isDark ? "#27272a" : "#ffffff"}
          fillColor="#5227FF"
          textColor={isDark ? "#f5f5f5" : "#1d1d1f"}
          fillTextColor="#ffffff"
          size="md"
          radius={14}
          fillDirection="right"
          holdTime={1300}
          releaseTime={200}
          pressScale={0.97}
          wave
          waveAmplitude={6}
          glow
          resetAfter={0}
          externalHolding={spaceHeld}
          onProgress={handleProgress}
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
