/**
 * First-visit opening particle splash — single-canvas pipeline (zero shift):
 *   1. Samples actual letterform pixels of "Consensus ■ Lab" on an offscreen
 *      canvas and coalesces ~1000 ink & signal-red particles into those exact
 *      pixel coordinates (0 -> 960ms).
 *   2. Cross-fades crisp vector text drawn at the EXACT same canvas origin
 *      (0.0px shift!) as particles dissolve (920 -> 1220ms).
 *   3. Glides and scales the crisp wordmark inside the same canvas 1:1 into
 *      the exact top-left masthead <h1> bounding box (1220 -> 2000ms) while
 *      the main page fades in underneath.
 *   4. Holds a calm 360ms beat after landing before handing off to the tour.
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
  cy: number;
  wLeft: number;
  sqX: number;
  sqY: number;
  sqSize: number;
  rightX: number;
  totalW: number;
}

const GATHER_MS = 960;
const REVEAL_MS = 900;
const FLY_AT_MS = 1220;
const FLY_DURATION_MS = 780;
const LANDED_PAUSE_MS = 360;
const TOTAL_MS = FLY_AT_MS + FLY_DURATION_MS + LANDED_PAUSE_MS;

function computeMetrics(ctx: CanvasRenderingContext2D, W: number, H: number): WordmarkMetrics {
  const fontPx = Math.round(Math.max(44, Math.min(76, W * 0.062)));
  const font = `700 ${fontPx}px -apple-system, BlinkMacSystemFont, "SF Pro Display", "Archivo", system-ui, sans-serif`;
  ctx.font = font;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  const wLeft = ctx.measureText("Consensus").width;
  const wRight = ctx.measureText("Lab").width;
  const sqSize = Math.round(fontPx * 0.34);
  const gap = Math.round(fontPx * 0.14);
  const totalW = wLeft + gap + sqSize + gap + wRight;
  const startX = W / 2 - totalW / 2;
  const cy = H / 2;
  const sqX = startX + wLeft + gap;
  const sqY = cy - sqSize / 2 + fontPx * 0.02;
  const rightX = sqX + sqSize + gap;
  return { fontPx, font, startX, cy, wLeft, sqX, sqY, sqSize, rightX, totalW };
}

function drawWordmark(
  ctx: CanvasRenderingContext2D,
  m: WordmarkMetrics,
  ink: string,
  red: string,
): void {
  ctx.font = m.font;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillStyle = ink;
  ctx.fillText("Consensus", m.startX, m.cy);
  ctx.fillStyle = red;
  ctx.beginPath();
  ctx.roundRect(m.sqX, m.sqY, m.sqSize, m.sqSize, Math.max(2, Math.round(m.sqSize * 0.14)));
  ctx.fill();
  ctx.fillStyle = ink;
  ctx.fillText("Lab", m.rightX, m.cy);
}

function sampleParticles(W: number, H: number): { particles: Particle[]; metrics: WordmarkMetrics } {
  const off = document.createElement("canvas");
  off.width = W;
  off.height = H;
  const octx = off.getContext("2d")!;
  const metrics = computeMetrics(octx, W, H);
  drawWordmark(octx, metrics, "#000000", "#ff0000");

  const pad = 24;
  const xMin = Math.max(0, Math.floor(metrics.startX - pad));
  const yMin = Math.max(0, Math.floor(metrics.cy - metrics.fontPx));
  const xMax = Math.min(W, Math.ceil(metrics.startX + metrics.totalW + pad));
  const yMax = Math.min(H, Math.ceil(metrics.cy + metrics.fontPx));
  const data = octx.getImageData(xMin, yMin, xMax - xMin, yMax - yMin).data;
  const strideW = xMax - xMin;

  const step = W < 760 ? 4 : 3;
  const cx = W / 2;
  const cy = H / 2;
  const particles: Particle[] = [];
  let idx = 0;

  for (let y = 0; y < yMax - yMin; y += step) {
    for (let x = 0; x < strideW; x += step) {
      const offIdx = (y * strideW + x) * 4;
      if (data[offIdx + 3] < 110) continue;
      const isRed = data[offIdx] > 180 && data[offIdx + 1] < 80;
      const angle = (idx * 2.399963) % (Math.PI * 2);
      const radius = 140 + ((idx * 67) % 340);
      particles.push({
        x0: cx + Math.cos(angle) * radius,
        y0: cy + Math.sin(angle) * radius * 0.72,
        tx: xMin + x,
        ty: yMin + y,
        size: step * 0.84,
        red: isRed,
        delay: (idx % 16) * 10,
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
    const ink = style.getPropertyValue("--ink").trim() || "#111111";
    const red = style.getPropertyValue("--red").trim() || "#e10600";

    const { particles, metrics } = sampleParticles(W, H);
    const cx = W / 2;
    const cy = H / 2;

    // Measure exact destination rect of the real masthead <h1>.
    let targetCx = cx;
    let targetCy = cy;
    let targetScale = 0.5;
    const measureTarget = () => {
      const el = document.querySelector<HTMLElement>('[data-intro-target="wordmark"]');
      if (!el) return;
      const r = el.getBoundingClientRect();
      targetCx = r.left + r.width / 2;
      targetCy = r.top + r.height / 2;
      targetScale = r.width / Math.max(1, metrics.totalW);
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

      // Phase 1 & 2: particles coalesce into exact glyph pixels, then dissolve
      // as crisp vector text cross-fades in at the EXACT same coordinates.
      const particleDissolve =
        elapsed > REVEAL_MS ? Math.max(0, 1 - (elapsed - REVEAL_MS) / 300) : 1;

      if (particleDissolve > 0.01) {
        for (const p of particles) {
          const local = Math.max(0, elapsed - p.delay);
          const t = Math.min(1, local / (GATHER_MS - 140));
          const ease = 1 - Math.pow(1 - t, 3.4);
          const x = p.x0 + (p.tx - p.x0) * ease;
          const y = p.y0 + (p.ty - p.y0) * ease;
          const fadeIn = Math.min(1, local / 160);
          const a = fadeIn * particleDissolve * (p.red ? 0.96 : 0.88);
          if (a <= 0.01) continue;
          ctx.globalAlpha = a;
          ctx.fillStyle = p.red ? red : ink;
          ctx.fillRect(x - p.size / 2, y - p.size / 2, p.size, p.size);
        }
        ctx.globalAlpha = 1;
      }

      // Crisp vector wordmark drawn directly on the same canvas (0px shift).
      if (elapsed >= REVEAL_MS) {
        const textAlpha = Math.min(1, (elapsed - REVEAL_MS) / 260);
        let curCx = cx;
        let curCy = cy;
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
          // Smooth macOS ease-out quintic flight.
          const fe = 1 - Math.pow(1 - ft, 3.5);
          curCx = cx + (targetCx - cx) * fe;
          curCy = cy + (targetCy - cy) * fe;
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
          ctx.translate(-cx, -cy);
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
