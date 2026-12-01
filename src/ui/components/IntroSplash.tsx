/**
 * Opening particle splash — FLIP zero-shift pipeline (Option B):
 *   1. Measures the real masthead <h1> (exact rect, computed font-size, and
 *      .wm-dot baseline) and samples dense particles across the whole screen
 *      using the exact <h1> optical glyph layout scaled up at viewport center.
 *   2. Cross-fades into a cloned DOM wordmark (<div class="intro-dom-wordmark">)
 *      with identical typography & .wm-dot, anchored at (h1Rect.left, h1Rect.top)
 *      via FLIP transform (translate + scale).
 *   3. Glides smoothly with gentle quartic deceleration to translate(0, 0) scale(1).
 *      Because both start and end use the exact same DOM font size and optical
 *      kerning, handoff to the real <h1> has literally 0px shift or width pop.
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

interface FlipBox {
  h1Left: number;
  h1Top: number;
  h1W: number;
  h1H: number;
  fontPx: number;
  dotOffsetX: number;
  dotOffsetY: number;
  dotR: number;
  baselineOffsetY: number;
  centerScale: number;
  dx0: number;
  dy0: number;
}

const GATHER_MS = 1500;
const REVEAL_MS = 1350;
const FLY_AT_MS = 2100;
const FLY_DURATION_MS = 1000;
const LANDED_PAUSE_MS = 900;
const TOTAL_MS = FLY_AT_MS + FLY_DURATION_MS + LANDED_PAUSE_MS;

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

function measureFlip(W: number, H: number): FlipBox | null {
  window.scrollTo({ top: 0, behavior: "auto" });
  const el = document.querySelector<HTMLElement>('[data-intro-target="wordmark"]');
  if (!el) return null;
  const r = el.getBoundingClientRect();
  const dotEl = el.querySelector<HTMLElement>(".wm-dot");
  const dotRRect = dotEl?.getBoundingClientRect();
  const fontPx = parseFloat(getComputedStyle(el).fontSize) || 34;

  const targetVisualFont = Math.max(48, Math.min(80, W * 0.065));
  const centerScale = Math.max(1.45, Math.min(2.3, targetVisualFont / fontPx));

  const scaledW = r.width * centerScale;
  const scaledH = r.height * centerScale;
  const centerLeft = (W - scaledW) / 2;
  const centerTop = (H - scaledH) / 2;

  const dotR = dotRRect ? dotRRect.width / 2 : fontPx * 0.09;
  const dotOffsetX = dotRRect ? dotRRect.left - r.left + dotR : r.width * 0.72;
  const baselineOffsetY = dotRRect ? dotRRect.bottom - r.top : r.height * 0.82;
  const dotOffsetY = baselineOffsetY - dotR;

  return {
    h1Left: r.left,
    h1Top: r.top,
    h1W: r.width,
    h1H: r.height,
    fontPx,
    dotOffsetX,
    dotOffsetY,
    dotR,
    baselineOffsetY,
    centerScale,
    dx0: centerLeft - r.left,
    dy0: centerTop - r.top,
  };
}

function sampleParticles(W: number, H: number, box: FlipBox): Particle[] {
  const off = document.createElement("canvas");
  off.width = W;
  off.height = H;
  const octx = off.getContext("2d")!;

  // Draw at the exact DOM fontPx scaled by centerScale so particles match the DOM wordmark 1:1.
  const centerLeft = box.h1Left + box.dx0;
  const centerTop = box.h1Top + box.dy0;

  octx.save();
  octx.translate(centerLeft, centerTop);
  octx.scale(box.centerScale, box.centerScale);
  octx.font = `700 ${box.fontPx}px -apple-system, BlinkMacSystemFont, "SF Pro Display", "Archivo", system-ui, sans-serif`;
  octx.textBaseline = "alphabetic";
  octx.textAlign = "left";

  octx.fillStyle = "#000000";
  octx.fillText("Consensus", 0, box.baselineOffsetY);

  octx.fillStyle = "#ff0000";
  octx.fillRect(
    box.dotOffsetX - box.dotR,
    box.dotOffsetY - box.dotR,
    box.dotR * 2,
    box.dotR * 2,
  );

  const labOffsetX = box.dotOffsetX + box.dotR + box.fontPx * 0.055;
  octx.fillStyle = "#000000";
  octx.fillText("Lab", labOffsetX, box.baselineOffsetY);
  octx.restore();

  const pad = 28;
  const xMin = Math.max(0, Math.floor(centerLeft - pad));
  const yMin = Math.max(0, Math.floor(centerTop - pad));
  const xMax = Math.min(W, Math.ceil(centerLeft + box.h1W * box.centerScale + pad));
  const yMax = Math.min(H, Math.ceil(centerTop + box.h1H * box.centerScale + pad));
  const data = octx.getImageData(xMin, yMin, xMax - xMin, yMax - yMin).data;
  const strideW = xMax - xMin;

  // Dense 2px sampling on desktop across the entire viewport.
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
        delay: (idx % 24) * 12,
      });
      idx++;
    }
  }
  return particles;
}

export function IntroSplash({ open, onFlyStart, onLanded, onComplete }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const domRef = useRef<HTMLDivElement>(null);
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
    const domEl = domRef.current;
    if (!canvas || !domEl) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const W = window.innerWidth;
    const H = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;

    const box = measureFlip(W, H);
    if (!box) {
      onComplete();
      return;
    }

    // Lock the cloned DOM wordmark to the exact masthead <h1> coordinates & font size.
    domEl.style.left = `${box.h1Left}px`;
    domEl.style.top = `${box.h1Top}px`;
    domEl.style.fontSize = `${box.fontPx}px`;
    domEl.style.opacity = "0";
    domEl.style.transform = `translate3d(${box.dx0}px, ${box.dy0}px, 0) scale(${box.centerScale})`;

    const style = getComputedStyle(document.documentElement);
    const ink = style.getPropertyValue("--ink").trim() || "#0b0b0b";
    const red = style.getPropertyValue("--red").trim() || "#e10600";

    const particles = sampleParticles(W, H, box);

    const start = performance.now();
    let raf = 0;
    let flyTriggered = false;
    let landedTriggered = false;

    const tick = (now: number) => {
      const elapsed = now - start;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      const particleDissolve =
        elapsed > REVEAL_MS ? Math.max(0, 1 - (elapsed - REVEAL_MS) / 320) : 1;

      if (particleDissolve > 0.01) {
        for (const p of particles) {
          const local = Math.max(0, elapsed - p.delay);
          const t = Math.min(1, local / (GATHER_MS - 220));
          const ease = 1 - Math.pow(1 - t, 3.8);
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

      // Cross-fade into the real DOM wordmark at exact center, then FLIP-glide to (0, 0, scale 1).
      if (elapsed >= REVEAL_MS) {
        const textAlpha = Math.min(1, (elapsed - REVEAL_MS) / 300);
        if (elapsed < FLY_AT_MS) {
          domEl.style.opacity = textAlpha.toFixed(3);
        } else {
          if (!flyTriggered) {
            flyTriggered = true;
            // Re-measure the settled <h1> rect right before takeoff for guaranteed 0px landing error.
            const liveBox = measureFlip(W, H);
            if (liveBox) {
              const curCenterLeft = box.h1Left + box.dx0;
              const curCenterTop = box.h1Top + box.dy0;
              box.h1Left = liveBox.h1Left;
              box.h1Top = liveBox.h1Top;
              box.dx0 = curCenterLeft - liveBox.h1Left;
              box.dy0 = curCenterTop - liveBox.h1Top;
              domEl.style.left = `${box.h1Left}px`;
              domEl.style.top = `${box.h1Top}px`;
            }
            setPhase("fly");
            onFlyStart?.();
          }
          const ft = Math.min(1, (elapsed - FLY_AT_MS) / FLY_DURATION_MS);
          // Smooth quartic ease-out settles naturally to exact (0, 0, scale 1) with zero overshoot.
          const fe = 1 - Math.pow(1 - ft, 4.2);
          const curDx = box.dx0 * (1 - fe);
          const curDy = box.dy0 * (1 - fe);
          const curScale = 1 + (box.centerScale - 1) * (1 - fe);

          domEl.style.opacity = "1";
          domEl.style.transform =
            ft >= 1
              ? "translate3d(0px, 0px, 0) scale(1)"
              : `translate3d(${curDx.toFixed(2)}px, ${curDy.toFixed(2)}px, 0) scale(${curScale.toFixed(5)})`;

          if (ft >= 1 && !landedTriggered) {
            landedTriggered = true;
            // Reveal the identical real <h1> at opacity 1 first, then drop the clone
            // on the next composited frame so combined opacity stays strictly 1.000 (zero flash).
            onLanded?.();
            requestAnimationFrame(() => {
              requestAnimationFrame(() => setPhase("landed"));
            });
          }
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
      <div ref={domRef} className="intro-dom-wordmark" aria-hidden>
        Consensus<span className="wm-dot" />Lab
      </div>
    </div>
  );
}
