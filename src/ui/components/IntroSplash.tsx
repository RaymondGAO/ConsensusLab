/**
 * Opening particle splash — single-canvas pipeline (zero shift):
 *   1. Samples dense pixels of "Consensus.Lab" (red dot tucked at the bottom-
 *      right of "s") so red and ink particles match the exact area ratio and
 *      stream in smoothly from across the entire viewport.
 *   2. Cross-fades crisp vector text at the exact same canvas origin (0px shift)
 *      and pauses center-stage.
 *   3. Glides smoothly with gentle deceleration directly onto the exact DOM
 *      alphabetic baseline and left edge of the masthead <h1> (measured from
 *      its child spans), settling naturally with zero end-of-flight jump.
 *   4. Cross-fades seamlessly into the real DOM <h1> before starting the tour.
 *
 * Click anywhere or press Escape to skip immediately.
 */
import { useEffect, useRef, useState } from "react";

interface Props {
  open: boolean;
  onFlyStart?: () => void;
  onLanded?: () => void;
  onComplete: () => void;
}

interface Particle {
  x0: number;
  y0: number;
  swirl: number;
  tx: number;
  ty: number;
  size: number;
  red: boolean;
  delay: number;
}

interface WordmarkMetrics {
  fontPx: number;
  font: string;
  startX: number;
  baselineY: number;
  dotCx: number;
  dotCy: number;
  dotR: number;
  rightX: number;
  totalW: number;
}

interface TargetLayout {
  startX: number;
  baselineY: number;
  scale: number;
}

const GATHER_MS = 1750;
const REVEAL_MS = 1580;
const FLY_AT_MS = 2250;
const FLY_DURATION_MS = 1200;
const LANDED_PAUSE_MS = 380;
const TOTAL_MS = FLY_AT_MS + FLY_DURATION_MS + LANDED_PAUSE_MS;

function computeMetrics(ctx: CanvasRenderingContext2D, W: number, H: number): WordmarkMetrics {
  const fontPx = Math.round(Math.max(48, Math.min(80, W * 0.065)));
  const font = `700 ${fontPx}px -apple-system, BlinkMacSystemFont, "SF Pro Display", "Archivo", system-ui, sans-serif`;
  ctx.font = font;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";

  const mLeft = ctx.measureText("Consensus");
  const mRight = ctx.measureText("Lab");
  const wLeft = mLeft.width;
  const wRight = mRight.width;

  // Match CSS .wm-dot dimensions exactly: width 0.18em, margins 0.04em left / 0.055em right.
  const dotR = fontPx * 0.09;
  const gapBefore = fontPx * 0.04;
  const gapAfter = fontPx * 0.055;
  const totalW = wLeft + gapBefore + dotR * 2 + gapAfter + wRight;
  const startX = W / 2 - totalW / 2;

  const ascent = mLeft.actualBoundingBoxAscent || fontPx * 0.72;
  const descent = mLeft.actualBoundingBoxDescent || fontPx * 0.08;
  const baselineY = H / 2 + (ascent - descent) / 2;

  const dotCx = startX + wLeft + gapBefore + dotR;
  const dotCy = baselineY - dotR;
  const rightX = dotCx + dotR + gapAfter;

  return { fontPx, font, startX, baselineY, dotCx, dotCy, dotR, rightX, totalW };
}

function drawWordmark(
  ctx: CanvasRenderingContext2D,
  m: WordmarkMetrics,
  ink: string,
  red: string,
): void {
  ctx.font = m.font;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillStyle = ink;
  ctx.fillText("Consensus", m.startX, m.baselineY);
  ctx.fillStyle = red;
  ctx.beginPath();
  ctx.arc(m.dotCx, m.dotCy, m.dotR, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = ink;
  ctx.fillText("Lab", m.rightX, m.baselineY);
}

/** Quasirandom R2 sequence distributes particle origins uniformly across the entire viewport. */
function r2Point(i: number, W: number, H: number): [number, number] {
  const g = 1.324717957244746;
  const a1 = 1 / g;
  const a2 = 1 / (g * g);
  const u = (0.5 + i * a1) % 1;
  const v = (0.5 + i * a2) % 1;
  const bleed = 36;
  return [-bleed + u * (W + bleed * 2), -bleed + v * (H + bleed * 2)];
}

function sampleParticles(W: number, H: number): { particles: Particle[]; metrics: WordmarkMetrics } {
  const off = document.createElement("canvas");
  off.width = W;
  off.height = H;
  const octx = off.getContext("2d")!;
  const metrics = computeMetrics(octx, W, H);
  drawWordmark(octx, metrics, "#000000", "#ff0000");

  const pad = 28;
  const xMin = Math.max(0, Math.floor(metrics.startX - pad));
  const yMin = Math.max(0, Math.floor(metrics.baselineY - metrics.fontPx * 1.1));
  const xMax = Math.min(W, Math.ceil(metrics.startX + metrics.totalW + pad));
  const yMax = Math.min(H, Math.ceil(metrics.baselineY + metrics.fontPx * 0.45));
  const data = octx.getImageData(xMin, yMin, xMax - xMin, yMax - yMin).data;
  const strideW = xMax - xMin;

  // Dense 2px sampling on desktop (~3,000+ crisp particles) across the whole screen.
  const step = W < 760 ? 3 : 2;
  const particles: Particle[] = [];
  let idx = 0;

  for (let y = 0; y < yMax - yMin; y += step) {
    for (let x = 0; x < strideW; x += step) {
      const offIdx = (y * strideW + x) * 4;
      if (data[offIdx + 3] < 90) continue;
      const isRed = data[offIdx] > 180 && data[offIdx + 1] < 80;
      const [x0, y0] = r2Point(idx * 7 + (isRed ? 19 : 3), W, H);
      particles.push({
        x0,
        y0,
        swirl: (idx % 2 === 0 ? 1 : -1) * (20 + (idx % 6) * 14),
        tx: xMin + x,
        ty: yMin + y,
        size: step === 2 ? 2.1 : 2.7,
        red: isRed,
        delay: (idx % 26) * 14,
      });
      idx++;
    }
  }
  return { particles, metrics };
}

export function IntroSplash({ open, onFlyStart, onLanded, onComplete }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [phase, setPhase] = useState<"gather" | "fly" | "landed">("gather");

  useEffect(() => {
    if (!open) return;
    window.scrollTo({ top: 0, behavior: "auto" });

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (reduced) {
      onComplete();
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const W = window.innerWidth;
    const H = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;

    const style = getComputedStyle(document.documentElement);
    const ink = style.getPropertyValue("--ink").trim() || "#1d1d1f";
    const red = style.getPropertyValue("--red").trim() || "#ff3b30";

    const { particles, metrics } = sampleParticles(W, H);

    // Measure exact DOM alphabetic baseline (bottom of .wm-dot) & left edge of <h1>.
    const target: TargetLayout = {
      startX: metrics.startX,
      baselineY: metrics.baselineY,
      scale: 0.5,
    };
    const measureTarget = () => {
      window.scrollTo({ top: 0, behavior: "auto" });
      const el = document.querySelector<HTMLElement>('[data-intro-target="wordmark"]');
      if (!el) return;
      const h1Rect = el.getBoundingClientRect();
      const dotEl = el.querySelector<HTMLElement>(".wm-dot");
      const targetFontPx = parseFloat(getComputedStyle(el).fontSize) || 34;
      target.scale = targetFontPx / metrics.fontPx;
      target.startX = h1Rect.left;
      // Because .wm-dot sits flush on the CSS alphabetic baseline, dotRect.bottom === exact baseline Y.
      if (dotEl) {
        target.baselineY = dotEl.getBoundingClientRect().bottom;
      } else {
        target.baselineY = h1Rect.top + h1Rect.height * 0.82;
      }
    };
    measureTarget();

    const start = performance.now();
    let raf = 0;
    let flyTriggered = false;
    let landedTriggered = false;

    const tick = (now: number) => {
      const elapsed = now - start;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      const particleDissolve =
        elapsed > REVEAL_MS ? Math.max(0, 1 - (elapsed - REVEAL_MS) / 380) : 1;

      if (particleDissolve > 0.01) {
        for (const p of particles) {
          const local = Math.max(0, elapsed - p.delay);
          const t = Math.min(1, local / (GATHER_MS - 260));
          const ease = 1 - Math.pow(1 - t, 3.8);
          const dx = p.tx - p.x0;
          const dy = p.ty - p.y0;
          const len = Math.hypot(dx, dy) || 1;
          const arc = Math.sin(ease * Math.PI) * p.swirl;
          const x = p.x0 + dx * ease - (dy / len) * arc;
          const y = p.y0 + dy * ease + (dx / len) * arc;
          const fadeIn = Math.min(1, local / 260);
          const a = fadeIn * particleDissolve * (p.red ? 0.98 : 0.88);
          if (a <= 0.01) continue;
          ctx.globalAlpha = a;
          ctx.fillStyle = p.red ? red : ink;
          ctx.fillRect(x - p.size / 2, y - p.size / 2, p.size, p.size);
        }
        ctx.globalAlpha = 1;
      }

      if (elapsed >= REVEAL_MS) {
        const textAlpha = Math.min(1, (elapsed - REVEAL_MS) / 320);
        let curStartX = metrics.startX;
        let curBaselineY = metrics.baselineY;
        let curScale = 1;
        let outAlpha = textAlpha;

        if (elapsed >= FLY_AT_MS) {
          if (!flyTriggered) {
            flyTriggered = true;
            measureTarget();
            setPhase("fly");
            onFlyStart?.();
          }
          const ft = Math.min(1, (elapsed - FLY_AT_MS) / FLY_DURATION_MS);
          // Smooth exponential-like quintic ease-out so the wordmark glides naturally to a gentle stop.
          const fe = 1 - Math.pow(1 - ft, 4.2);
          curStartX = metrics.startX + (target.startX - metrics.startX) * fe;
          curBaselineY = metrics.baselineY + (target.baselineY - metrics.baselineY) * fe;
          curScale = 1 + (target.scale - 1) * fe;

          if (ft >= 1 && !landedTriggered) {
            landedTriggered = true;
            setPhase("landed");
            onLanded?.();
          }
          if (landedTriggered) {
            const after = elapsed - (FLY_AT_MS + FLY_DURATION_MS);
            outAlpha = Math.max(0, 1 - after / 220);
          }
        }

        if (outAlpha > 0.01) {
          ctx.save();
          ctx.globalAlpha = outAlpha;
          // Anchor transform directly on (startX, baselineY) so landing matches DOM baseline to <0.5px.
          ctx.translate(curStartX, curBaselineY);
          ctx.scale(curScale, curScale);
          ctx.translate(-metrics.startX, -metrics.baselineY);
          drawWordmark(ctx, metrics, ink, red);
          ctx.restore();
        }
      }

      if (elapsed < TOTAL_MS) {
        raf = requestAnimationFrame(tick);
      } else {
        onComplete();
      }
    };
    raf = requestAnimationFrame(tick);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === " " || e.key === "Enter") {
        e.preventDefault();
        onComplete();
      }
    };
    window.addEventListener("keydown", onKey);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onFlyStart, onLanded, onComplete]);

  if (!open) return null;

  return (
    <div
      className={`intro-splash phase-${phase}`}
      onClick={onComplete}
      role="presentation"
      title="Click anywhere to skip"
    >
      <canvas ref={canvasRef} className="intro-canvas" aria-hidden />
    </div>
  );
}
