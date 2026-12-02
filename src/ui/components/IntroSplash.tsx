/**
 * Opening particle splash — FLIP zero-shift pipeline:
 *   1. Waits for `document.fonts.ready` so Archivo 800 metrics are settled.
 *   2. Measures the real masthead <h1> via computed styles + DOM Range rects
 *      for "Consensus", ".wm-dot", and "Lab" (including exact letterSpacing)
 *      so sampled particles match the DOM wordmark 1:1 with 0px gather shift.
 *   3. Cross-fades into a cloned DOM wordmark (<div class="intro-dom-wordmark">)
 *      anchored at (h1Rect.left, h1Rect.top) via FLIP transform, re-measures
 *      right before takeoff, and glides smoothly to translate(0, 0) scale(1).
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
  fontWeight: string;
  fontFamily: string;
  letterSpacing: string;
  consensusOffsetX: number;
  labOffsetX: number;
  dotLeft: number;
  dotTop: number;
  dotW: number;
  dotH: number;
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
  if (r.width < 10 || r.height < 10) return null;

  const cs = getComputedStyle(el);
  const fontPx = parseFloat(cs.fontSize) || 32;
  const fontWeight = cs.fontWeight || "800";
  const fontFamily = cs.fontFamily || '"Archivo", system-ui, sans-serif';
  const letterSpacing = cs.letterSpacing && cs.letterSpacing !== "normal" ? cs.letterSpacing : "0px";

  const dotEl = el.querySelector<HTMLElement>(".wm-dot");
  const dotRect = dotEl?.getBoundingClientRect();

  // Measure exact DOM Range positions for the two text runs ("Consensus" and "Lab")
  const textNodes: Text[] = [];
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) {
      textNodes.push(node as Text);
    }
  }
  const measureRangeLeft = (node: Text | undefined, fallback: number): number => {
    if (!node) return fallback;
    const range = document.createRange();
    range.selectNodeContents(node);
    const rr = range.getBoundingClientRect();
    return rr.width > 0 ? rr.left - r.left : fallback;
  };

  const dotW = dotRect ? dotRect.width : fontPx * 0.19;
  const dotH = dotRect ? dotRect.height : fontPx * 0.19;
  const dotLeft = dotRect ? dotRect.left - r.left : r.width * 0.72;
  const dotTop = dotRect ? dotRect.top - r.top : r.height * 0.64;
  const baselineOffsetY = dotRect ? dotRect.bottom - r.top : r.height * 0.82;

  const consensusOffsetX = measureRangeLeft(textNodes[0], 0);
  const labOffsetX = measureRangeLeft(textNodes[1], dotLeft + dotW + fontPx * 0.06);

  const targetVisualFont = Math.max(48, Math.min(80, W * 0.065));
  const centerScale = Math.max(1.45, Math.min(2.3, targetVisualFont / fontPx));

  const scaledW = r.width * centerScale;
  const scaledH = r.height * centerScale;
  const centerLeft = (W - scaledW) / 2;
  const centerTop = (H - scaledH) / 2;

  return {
    h1Left: r.left,
    h1Top: r.top,
    h1W: r.width,
    h1H: r.height,
    fontPx,
    fontWeight,
    fontFamily,
    letterSpacing,
    consensusOffsetX,
    labOffsetX,
    dotLeft,
    dotTop,
    dotW,
    dotH,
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
  const octx = off.getContext("2d") as (CanvasRenderingContext2D & { letterSpacing?: string }) | null;
  if (!octx) return [];

  // Draw using exact computed typography, letterSpacing, and DOM Range offsets for 0px shift.
  const centerLeft = box.h1Left + box.dx0;
  const centerTop = box.h1Top + box.dy0;

  octx.save();
  octx.translate(centerLeft, centerTop);
  octx.scale(box.centerScale, box.centerScale);
  octx.font = `${box.fontWeight} ${box.fontPx}px ${box.fontFamily}`;
  if ("letterSpacing" in octx) {
    octx.letterSpacing = box.letterSpacing;
  }
  octx.textBaseline = "alphabetic";
  octx.textAlign = "left";

  octx.fillStyle = "#000000";
  octx.fillText("Consensus", box.consensusOffsetX, box.baselineOffsetY);

  octx.fillStyle = "#ff0000";
  octx.fillRect(box.dotLeft, box.dotTop, box.dotW, box.dotH);

  octx.fillStyle = "#000000";
  octx.fillText("Lab", box.labOffsetX, box.baselineOffsetY);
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

    let cancelled = false;
    let raf = 0;

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === " " || e.key === "Enter") {
        e.preventDefault();
        onComplete();
      }
    };
    window.addEventListener("keydown", onKey);

    const fontsReady = document.fonts?.ready ?? Promise.resolve();
    fontsReady.then(() => {
      if (cancelled) return;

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

      // Lock the cloned DOM wordmark to the exact masthead <h1> coordinates & computed font.
      domEl.style.left = `${box.h1Left}px`;
      domEl.style.top = `${box.h1Top}px`;
      domEl.style.fontSize = `${box.fontPx}px`;
      domEl.style.fontWeight = box.fontWeight;
      domEl.style.fontFamily = box.fontFamily;
      domEl.style.letterSpacing = box.letterSpacing;
      domEl.style.opacity = "0";
      domEl.style.transform = `translate3d(${box.dx0}px, ${box.dy0}px, 0) scale(${box.centerScale})`;

      const style = getComputedStyle(document.documentElement);
      const ink = style.getPropertyValue("--ink").trim() || "#0b0b0b";
      const red = style.getPropertyValue("--red").trim() || "#e10600";

      const particles = sampleParticles(W, H, box);

      const start = performance.now();
      let flyTriggered = false;
      let landedTriggered = false;

      const tick = (now: number) => {
        if (cancelled) return;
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
              onLanded?.();
              requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                  if (!cancelled) setPhase("landed");
                });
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
    });

    return () => {
      cancelled = true;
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
