/**
 * HoldButton with liquid SVG wave fill, glow, press scale, and dual-layer
 * clipped text contrast.
 *
 * Supports both pointer press-and-hold and external `externalHolding` (e.g.
 * Space key), reports live 0..1 progress via `onProgress`, and supports quick
 * click skip via `onQuickClick`.
 */
import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";

interface Props {
  children: ReactNode;
  doneLabel?: string;
  backgroundColor?: string;
  fillColor?: string;
  textColor?: string;
  fillTextColor?: string;
  size?: "sm" | "md" | "lg";
  radius?: number;
  fillDirection?: "right" | "left";
  holdTime?: number;
  releaseTime?: number;
  pressScale?: number;
  wave?: boolean;
  waveAmplitude?: number;
  glow?: boolean;
  resetAfter?: number;
  /** External hold state (e.g. Space key held on the gate). */
  externalHolding?: boolean;
  onProgress?: (p: number) => void;
  onQuickClick?: () => void;
  onHold: () => void;
}

export function HoldButton({
  children,
  doneLabel = "Entered",
  backgroundColor = "#27272a",
  fillColor = "#5227FF",
  textColor = "#f5f5f5",
  fillTextColor = "#ffffff",
  size = "md",
  radius = 14,
  fillDirection = "right",
  holdTime = 2000,
  releaseTime = 200,
  pressScale = 0.97,
  wave = true,
  waveAmplitude = 6,
  glow = true,
  resetAfter = 1200,
  externalHolding = false,
  onProgress,
  onQuickClick,
  onHold,
}: Props) {
  const waveClipId = useId();
  const [progress, setProgress] = useState(0);
  const [holding, setHolding] = useState(false);
  const [done, setDone] = useState(false);
  const [phase, setPhase] = useState(0);

  const progressRef = useRef(0);
  const holdingRef = useRef(false);
  const doneRef = useRef(false);
  const downAtRef = useRef(0);
  const onProgressRef = useRef(onProgress);
  const onHoldRef = useRef(onHold);
  onProgressRef.current = onProgress;
  onHoldRef.current = onHold;

  const isHeld = holding || externalHolding;
  holdingRef.current = isHeld;

  const finishHold = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    progressRef.current = 1;
    setProgress(1);
    setDone(true);
    onProgressRef.current?.(1);
    onHoldRef.current();
    if (resetAfter > 0) {
      window.setTimeout(() => {
        doneRef.current = false;
        progressRef.current = 0;
        setDone(false);
        setProgress(0);
        onProgressRef.current?.(0);
      }, resetAfter);
    }
  }, [resetAfter]);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(50, now - last);
      last = now;

      if (!doneRef.current) {
        const rate = holdingRef.current ? dt / Math.max(100, holdTime) : -dt / Math.max(50, releaseTime);
        const next = Math.max(0, Math.min(1, progressRef.current + rate));
        if (Math.abs(next - progressRef.current) > 0.0005) {
          progressRef.current = next;
          setProgress(next);
          onProgressRef.current?.(next);
        }
        if (next >= 1) {
          finishHold();
        }
      }

      if (wave && (holdingRef.current || progressRef.current > 0.005)) {
        setPhase((p) => (p + dt * 0.009) % (Math.PI * 2));
      }

      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [holdTime, releaseTime, wave, finishHold]);

  // Build liquid wave SVG path in normalized 100×44 viewBox coordinates.
  const vw = 240;
  const vh = 52;
  const amp = wave && progress > 0.01 && progress < 0.99 ? waveAmplitude : 0;
  const frontX = fillDirection === "right" ? progress * (vw + amp * 2) - amp : (1 - progress) * (vw + amp * 2) - amp;

  const wavePath = (() => {
    const steps = 16;
    if (fillDirection === "right") {
      let d = `M 0 0 L ${frontX.toFixed(1)} 0`;
      for (let i = 0; i <= steps; i++) {
        const y = (i / steps) * vh;
        const x = frontX + Math.sin((i / steps) * Math.PI * 2.4 + phase) * amp;
        d += ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
      }
      d += ` L 0 ${vh} Z`;
      return d;
    }
    let d = `M ${vw} 0 L ${frontX.toFixed(1)} 0`;
    for (let i = 0; i <= steps; i++) {
      const y = (i / steps) * vh;
      const x = frontX - Math.sin((i / steps) * Math.PI * 2.4 + phase) * amp;
      d += ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    d += ` L ${vw} ${vh} Z`;
    return d;
  })();

  const btnStyle = {
    "--hb-bg": backgroundColor,
    "--hb-fill": fillColor,
    "--hb-text": textColor,
    "--hb-fill-text": fillTextColor,
    "--hb-radius": `${radius}px`,
    "--hb-press-scale": `${pressScale}`,
    "--hb-pct": `${(progress * 100).toFixed(2)}%`,
    "--hb-glow": glow ? `${(0.18 + progress * 0.55).toFixed(2)}` : "0",
  } as CSSProperties;

  const pct = Math.round(progress * 100);
  const label = done ? doneLabel : children;

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    downAtRef.current = performance.now();
    setHolding(true);
  };

  const handlePointerUp = () => {
    const elapsed = performance.now() - downAtRef.current;
    setHolding(false);
    if (elapsed < 220 && !doneRef.current && onQuickClick) {
      onQuickClick();
    }
  };

  return (
    <button
      type="button"
      className={`t-holdbtn t-holdbtn--${size} ${isHeld ? "is-held" : ""} ${done ? "is-done" : ""} ${glow ? "has-glow" : ""}`.trim()}
      style={btnStyle}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => setHolding(false)}
      aria-label={typeof label === "string" ? label : "Hold to confirm"}
    >
      {/* Animated liquid wave SVG fill */}
      <svg
        className="t-holdbtn-wave"
        viewBox={`0 0 ${vw} ${vh}`}
        preserveAspectRatio="none"
        aria-hidden
      >
        <defs>
          <clipPath id={waveClipId}>
            <path d={wavePath} />
          </clipPath>
        </defs>
        <path d={wavePath} fill={fillColor} />
      </svg>

      {/* Base label (unfilled region) */}
      <span className="t-holdbtn-content t-holdbtn-content--base">
        <span className="t-holdbtn-label">{label}</span>
        <span className="t-holdbtn-pct mono">{String(pct).padStart(2, "0")}%</span>
      </span>

      {/* Contrast overlay label clipped cleanly to the rising liquid fill */}
      <span
        className="t-holdbtn-content t-holdbtn-content--fill"
        style={{
          clipPath:
            fillDirection === "right"
              ? `inset(0 ${(100 - progress * 100).toFixed(2)}% 0 0)`
              : `inset(0 0 0 ${(100 - progress * 100).toFixed(2)}%)`,
        }}
        aria-hidden
      >
        <span className="t-holdbtn-label">{label}</span>
        <span className="t-holdbtn-pct mono">{String(pct).padStart(2, "0")}%</span>
      </span>
    </button>
  );
}
