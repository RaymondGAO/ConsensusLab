/**
 * Full-screen opening gate for ConsensusLab (strict 3-band non-overlapping layout):
 *   - Backdrop: React Bits <ShapeGrid /> drifting square grid with non-purple
 *     rainbow spotlight, click cascades, theme-adaptive contrast, radial intro
 *     synced with ColdIntro curtain lift, and drift/glow boost while charging.
 *   - Top band: GENESIS tag, theme toggle, and Skip button (slides down in sync
 *     with the Loopsii curtain reveal).
 *   - Header band: StrokeText "Consensus■Lab" (#A78BFA stroke -> left wipe fill,
 *     plays once on reveal) + clean normal subtitle.
 *   - Center band: dedicated spacious anchor slot (`.portal-gate-cube`) tracked
 *     by the persistent 8,400-particle 3D WebGL stage.
 *   - Bottom band: liquid-wave HoldButton (1300ms hold, #5227FF wave fill, glow,
 *     0.97 press scale, mirrored light/dark palette, Space hold + quick skip).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { HoldButton } from "./HoldButton";
import { ShapeGrid } from "./ShapeGrid";
import { StrokeText } from "./StrokeText";
import { TermButton } from "./Term";

interface Props {
  open: boolean;
  exiting: boolean;
  revealed: boolean;
  hideTitle?: boolean;
  replayKey: number;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onChargeChange: (charge: number) => void;
  onCubeSlotRef: (el: HTMLElement | null) => void;
  onEnter: () => void;
}

export function PortalGate({
  open,
  exiting,
  revealed,
  hideTitle = false,
  replayKey,
  theme,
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
    if (!open || !revealed) return;
    const onDown = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        // Always prevent Space (including OS key-repeat & during exit) from scrolling the page.
        e.preventDefault();
        if (!exiting && !e.repeat) {
          setSpaceHeld(true);
        }
      } else if (!exiting && (e.key === "Escape" || e.key === "Enter")) {
        e.preventDefault();
        triggerEnter();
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
  }, [open, exiting, revealed, triggerEnter]);

  if (!open) return null;

  const isDark = theme === "dark";

  return (
    <div
      className={`portal-gate ${revealed ? "is-revealed" : "is-pre-reveal"} ${exiting ? "is-exiting" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label="Enter ConsensusLab"
    >
      {/* Interactive drifting ShapeGrid backdrop synced with curtain reveal & HoldButton charge */}
      <div className="portal-gate-grid" aria-hidden>
        {revealed && (
          <ShapeGrid
            key={`gate-grid-${replayKey}`}
            shape="square"
            direction="diagonal"
            lineColor={isDark ? "#262522" : "rgba(11, 11, 11, 0.075)"}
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
            pulseCharge={localCharge}
            intro
            opacity={isDark ? 0.92 : 0.82}
          />
        )}
      </div>

      {/* Subtle atmospheric lighting backdrop */}
      <div className="portal-gate-glow" aria-hidden />

      <header className="portal-gate-top">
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
        {revealed ? (
          <div data-gate-wordmark="true" style={hideTitle ? { opacity: 0 } : undefined}>
            <StrokeText
              key={`gate-st-${replayKey}`}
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
          </div>
        ) : (
          <div className="stroke-wordmark-placeholder" aria-hidden />
        )}
      </section>

      {/* Band 2: Anchor slot tracked by the persistent 3D particle cube */}
      <section className="portal-gate-cube" ref={onCubeSlotRef} aria-hidden />

      {/* Band 3: Liquid-wave HoldButton */}
      <footer className="portal-gate-bottom">
        <HoldButton
          doneLabel="Entered"
          backgroundColor={isDark ? "#1a1a1a" : "#faf8f4"}
          fillColor="#5227FF"
          textColor={isDark ? "#f1efea" : "#0b0b0b"}
          fillTextColor="#ffffff"
          size="md"
          radius={0}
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
