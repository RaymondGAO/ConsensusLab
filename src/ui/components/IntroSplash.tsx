/**
 * Opening particle splash — single-canvas pipeline (zero shift):
 *   1. Samples actual pixels of "Consensus.Lab" (red dot tucked cleanly at the
 *      bottom-right of "s") so red and ink particles match the exact area ratio
 *      and fly from across the whole viewport to their matching colored pixels.
 *   2. Cross-fades crisp vector text at the exact same canvas origin (0px shift)
 *      and pauses for 550ms center-stage.
 *   3. Slowly scales and glides into the exact top-left masthead <h1> bounding
 *      box (aligned by true ink metrics, 0px jump) while the page fades in.
 *   4. Holds a calm 350ms beat after landing before handing off to the tour.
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
  inkCx: number;
  inkCy: number;
  dotCx: number;
  dotCy: number;
  dotR: number;
  rightX: number;
  totalW: number;
}

const GATHER_MS = 1600;
const REVEAL_MS = 1480;
const FLY_AT_MS = 2150;
const FLY_DURATION_MS = 1100;
const LANDED_PAUSE_MS = 350;
const TOTAL_MS = FLY_AT_MS + FLY_DURATION_MS + LANDED_PAUSE_MS;

function computeMetrics(ctx: CanvasRenderingContext2D, W: number, H: number): WordmarkMetrics {
  const fontPx = Math.round(Math.max(46, Math.min(78, W * 0.064)));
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
  // Sit flush on the alphabetic baseline at the bottom-right of "s".
  const dotCy = baselineY - dotR;
  const rightX = dotCx + dotR + gapAfter;

  // True visual box center for exact 1:1 landing against DOM <h1>.
  const inkCx = startX + totalW / 2;
  const inkCy = baselineY - (ascent - descent) / 2;

  return { fontPx, font, startX, baselineY, inkCx, inkCy, dotCx, dotCy, dotR, rightX, totalW };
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

function sampleParticles(W: number, H: number): { particles: Particle[]; metrics: WordmarkMetrics } {
  const off = document.createElement("canvas");
  off.width = W;
  off.height = H;
  const octx = off.getContext("2d")!;
  const metrics = computeMetrics(octx, W, H);
  drawWordmark(octx, metrics, "#000000", "#ff0000");

  const pad = 28;
  const xMin = Math.max(0, Math.floor(metrics.startX - pad));
  const yMin = Math.max(0, Math.floor(metrics.inkCy - metrics.fontPx));
  const xMax = Math.min(W, Math.ceil(metrics.startX + metrics.totalW + pad));
  const yMax = Math.min(H, Math.ceil(metrics.inkCy + metrics.fontPx));
  const data = octx.getImageData(xMin, yMin, xMax - xMin, yMax - yMin).data;
  const strideW = xMax - xMin;

  const step = W < 760 ? 4 : 3;
  const cx = W / 2;
  const cy = H / 2;
  const maxSpan = Math.hypot(W, H) * 0.56;
  const particles: Particle[] = [];
  let idx = 0;

  for (let y = 0; y < yMax - yMin; y += step) {
    for (let x = 0; x < strideW; x += step) {
      const offIdx = (y * strideW + x) * 4;
      if (data[offIdx + 3] < 100) continue;
      const isRed = data[offIdx] > 180 && data[offIdx + 1] < 80;
      const angle = (idx * 2.399963) % (Math.PI * 2);
      const frac = 0.48 + (((idx * 67) % 100) / 100) * 0.54;
      const radius = maxSpan * frac;
      particles.push({
        x0: cx + Math.cos(angle) * radius,
        y0: cy + Math.sin(angle) * radius * 0.78,
        swirl: (idx % 2 === 0 ? 1 : -1) * (18 + (idx % 5) * 14),
        tx: xMin + x,
        ty: yMin + y,
        size: step * 0.85,
        red: isRed,
        delay: (idx % 22) * 16,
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

    // Measure exact destination rect & computed font-size of the real masthead <h1>.
    let targetCx = metrics.inkCx;
    let targetCy = metrics.inkCy;
    let targetScale = 0.5;
    const measureTarget = () => {
      window.scrollTo({ top: 0, behavior: "auto" });
      const el = document.querySelector<HTMLElement>('[data-intro-target="wordmark"]');
      if (!el) return;
      const r = el.getBoundingClientRect();
      const targetFontPx = parseFloat(getComputedStyle(el).fontSize) || 34;
      targetScale = targetFontPx / metrics.fontPx;
      // Align exact left & vertical center of the rendered glyph box.
      targetCx = r.left + (metrics.totalW * targetScale) / 2;
      targetCy = r.top + r.height / 2;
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
        elapsed > REVEAL_MS ? Math.max(0, 1 - (elapsed - REVEAL_MS) / 360) : 1;

      if (particleDissolve > 0.01) {
        for (const p of particles) {
          const local = Math.max(0, elapsed - p.delay);
          const t = Math.min(1, local / (GATHER_MS - 240));
          const ease = 1 - Math.pow(1 - t, 3.6);
          const dx = p.tx - p.x0;
          const dy = p.ty - p.y0;
          const len = Math.hypot(dx, dy) || 1;
          const arc = Math.sin(ease * Math.PI) * p.swirl;
          const x = p.x0 + dx * ease - (dy / len) * arc;
          const y = p.y0 + dy * ease + (dx / len) * arc;
          const fadeIn = Math.min(1, local / 220);
          const a = fadeIn * particleDissolve * (p.red ? 0.98 : 0.88);
          if (a <= 0.01) continue;
          ctx.globalAlpha = a;
          ctx.fillStyle = p.red ? red : ink;
          ctx.fillRect(x - p.size / 2, y - p.size / 2, p.size, p.size);
        }
        ctx.globalAlpha = 1;
      }

      if (elapsed >= REVEAL_MS) {
        const textAlpha = Math.min(1, (elapsed - REVEAL_MS) / 300);
        let curCx = metrics.inkCx;
        let curCy = metrics.inkCy;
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
          const fe = ft < 0.5 ? 8 * ft * ft * ft * ft : 1 - Math.pow(-2 * ft + 2, 4) / 2;
          curCx = metrics.inkCx + (targetCx - metrics.inkCx) * fe;
          curCy = metrics.inkCy + (targetCy - metrics.inkCy) * fe;
          curScale = 1 + (targetScale - 1) * fe;

          if (ft >= 1 && !landedTriggered) {
            landedTriggered = true;
            setPhase("landed");
            onLanded?.();
          }
          if (landedTriggered) {
            const after = elapsed - (FLY_AT_MS + FLY_DURATION_MS);
            outAlpha = Math.max(0, 1 - after / 160);
          }
        }

        if (outAlpha > 0.01) {
          ctx.save();
          ctx.globalAlpha = outAlpha;
          ctx.translate(curCx, curCy);
          ctx.scale(curScale, curScale);
          ctx.translate(-metrics.inkCx, -metrics.inkCy);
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
