/**
 * Opening particle splash — FLIP zero-shift pipeline:
 *   1. Waits for webfonts, then measures the real masthead <h1>: its rect, its
 *      computed typography, the exact position of each text run (via Range
 *      rects) and of the red .wm-dot square.
 *   2. Samples particles from that same glyph layout, drawn on a canvas with the
 *      h1's own computed font, scaled up around the viewport centre.
 *   3. Cross-fades into a DOM clone of the wordmark that copies the h1's computed
 *      typography, positioned with a FLIP transform (translate + scale).
 *   4. Glides with a quartic ease-out to translate(0, 0) scale(1). Particles, clone
 *      and h1 share one geometry, so the handoff to the real <h1> has no jump,
 *      font swap or width pop.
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

/** Typography and glyph positions of the h1, relative to its top-left corner (unscaled px). */
interface Glyphs {
  font: string;
  letterSpacing: string;
  runs: { text: string; x: number; top: number }[];
  dot: { x: number; y: number; w: number; h: number } | null;
}

interface FlipBox {
  h1Left: number;
  h1Top: number;
  h1W: number;
  h1H: number;
  centerScale: number;
  dx0: number;
  dy0: number;
  glyphs: Glyphs;
}

const GATHER_MS = 1750;
const REVEAL_MS = 1560;
const FLY_AT_MS = 2280;
const FLY_DURATION_MS = 1250;
const LANDED_PAUSE_MS = 320;
const TOTAL_MS = FLY_AT_MS + FLY_DURATION_MS + LANDED_PAUSE_MS;

/** Typography properties copied from the h1 onto the DOM clone. */
const COPIED_STYLE = ["fontFamily", "fontWeight", "fontStyle", "fontSize", "letterSpacing", "lineHeight", "textTransform"] as const;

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

function wordmarkEl(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-intro-target="wordmark"]');
}

function canvasFont(cs: CSSStyleDeclaration): string {
  return `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
}

function measureFlip(el: HTMLElement, W: number, H: number): FlipBox {
  const r = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  const fontPx = parseFloat(cs.fontSize) || 34;
  const upper = cs.textTransform === "uppercase";

  // Where the browser actually laid out each text run inside the h1.
  const runs: Glyphs["runs"] = [];
  const range = document.createRange();
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim()) continue;
    range.selectNodeContents(node);
    const rr = range.getBoundingClientRect();
    const raw = node.textContent;
    runs.push({ text: upper ? raw.toUpperCase() : raw, x: rr.left - r.left, top: rr.top - r.top });
  }
  const dotRect = el.querySelector<HTMLElement>(".wm-dot")?.getBoundingClientRect();
  const dot = dotRect
    ? { x: dotRect.left - r.left, y: dotRect.top - r.top, w: dotRect.width, h: dotRect.height }
    : null;

  const targetVisualFont = Math.max(48, Math.min(96, W * 0.07));
  const centerScale = Math.max(1.45, Math.min(2.6, targetVisualFont / fontPx));
  const centerLeft = (W - r.width * centerScale) / 2;
  const centerTop = (H - r.height * centerScale) / 2;

  return {
    h1Left: r.left,
    h1Top: r.top,
    h1W: r.width,
    h1H: r.height,
    centerScale,
    dx0: centerLeft - r.left,
    dy0: centerTop - r.top,
    glyphs: { font: canvasFont(cs), letterSpacing: cs.letterSpacing, runs, dot },
  };
}

function sampleParticles(W: number, H: number, box: FlipBox): Particle[] {
  const off = document.createElement("canvas");
  off.width = W;
  off.height = H;
  const octx = off.getContext("2d", { willReadFrequently: true })!;

  const centerLeft = box.h1Left + box.dx0;
  const centerTop = box.h1Top + box.dy0;
  const { font, letterSpacing, runs, dot } = box.glyphs;

  // Redraw the h1 exactly as laid out, with its own font, then scale it to the centre.
  octx.save();
  octx.translate(centerLeft, centerTop);
  octx.scale(box.centerScale, box.centerScale);
  octx.font = font;
  if ("letterSpacing" in octx && letterSpacing && letterSpacing !== "normal") {
    (octx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = letterSpacing;
  }
  octx.textAlign = "left";
  octx.textBaseline = "alphabetic";
  octx.fillStyle = "#000000";
  for (const run of runs) {
    // A text run's Range rect spans the font's ascent + descent, so its baseline sits one ascent below its top.
    const ascent = octx.measureText(run.text).fontBoundingBoxAscent;
    octx.fillText(run.text, run.x, run.top + ascent);
  }
  if (dot) {
    octx.fillStyle = "#ff0000";
    octx.fillRect(dot.x, dot.y, dot.w, dot.h);
  }
  octx.restore();

  const pad = 28;
  const xMin = Math.max(0, Math.floor(centerLeft - pad));
  const yMin = Math.max(0, Math.floor(centerTop - pad));
  const xMax = Math.min(W, Math.ceil(centerLeft + box.h1W * box.centerScale + pad));
  const yMax = Math.min(H, Math.ceil(centerTop + box.h1H * box.centerScale + pad));
  const data = octx.getImageData(xMin, yMin, xMax - xMin, yMax - yMin).data;
  const strideW = xMax - xMin;

  // Dense 2px sampling on desktop.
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

    let cancelled = false;
    let raf = 0;

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === " " || e.key === "Enter") {
        e.preventDefault();
        onComplete();
      }
    };
    window.addEventListener("keydown", onKey);

    const run = async () => {
      const canvas = canvasRef.current;
      const domEl = domRef.current;
      const el = wordmarkEl();
      const ctx = canvas?.getContext("2d");
      if (!canvas || !domEl || !el || !ctx) {
        onComplete();
        return;
      }

      // Measure only once the wordmark's webfont is ready, or the canvas would sample a fallback face.
      const font = canvasFont(getComputedStyle(el));
      try {
        await Promise.race([
          Promise.all([document.fonts.load(font, el.textContent ?? ""), document.fonts.ready]),
          new Promise((resolve) => setTimeout(resolve, 1200)),
        ]);
      } catch {
        /* measure with whatever is available */
      }
      if (cancelled) return;

      const W = window.innerWidth;
      const H = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      canvas.style.width = `${W}px`;
      canvas.style.height = `${H}px`;

      window.scrollTo({ top: 0, behavior: "auto" });
      const box = measureFlip(el, W, H);

      // The clone copies the h1's computed typography, so it lays out identically to the real h1.
      const cs = getComputedStyle(el);
      for (const prop of COPIED_STYLE) domEl.style[prop] = cs[prop];
      domEl.style.left = `${box.h1Left}px`;
      domEl.style.top = `${box.h1Top}px`;
      domEl.style.opacity = "0";
      domEl.style.transform = `translate3d(${box.dx0}px, ${box.dy0}px, 0) scale(${box.centerScale})`;

      const rootStyle = getComputedStyle(document.documentElement);
      const ink = rootStyle.getPropertyValue("--ink").trim() || "#0b0b0b";
      const red = rootStyle.getPropertyValue("--red").trim() || "#e10600";

      const particles = sampleParticles(W, H, box);

      const start = performance.now();
      let flyTriggered = false;
      let landedTriggered = false;

      const tick = (now: number) => {
        const elapsed = now - start;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, W, H);

        const particleDissolve = elapsed > REVEAL_MS ? Math.max(0, 1 - (elapsed - REVEAL_MS) / 380) : 1;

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

        // Cross-fade into the DOM clone at the centre, then FLIP-glide to (0, 0, scale 1).
        if (elapsed >= REVEAL_MS) {
          const textAlpha = Math.min(1, (elapsed - REVEAL_MS) / 320);
          if (elapsed < FLY_AT_MS) {
            domEl.style.opacity = textAlpha.toFixed(3);
          } else {
            if (!flyTriggered) {
              flyTriggered = true;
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
              // Reveal the identical real <h1> first, then drop the clone on the next
              // composited frame so the combined opacity never dips (no flash).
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
    };
    void run();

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
