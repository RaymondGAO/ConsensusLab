/**
 * First-visit opening particle splash:
 *   1. Samples actual letterform pixels of "Consensus ■ Lab" on an offscreen
 *      canvas and coalesces ~1000 ink & signal-red particles into the wordmark
 *      (0 -> 1000ms).
 *   2. Cross-fades the crisp vector wordmark in as particles dissolve
 *      (980 -> 1260ms).
 *   3. Glides and scales the wordmark 1:1 into the exact top-left masthead
 *      slot (1260 -> 2060ms) while the main page fades in underneath.
 *   4. Holds a calm 350ms beat after landing so the user sees it settled
 *      before handing off to the onboarding tour (2420ms).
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

const GATHER_MS = 1000;
const REVEAL_MS = 960;
const FLY_AT_MS = 1260;
const FLY_DURATION_MS = 780;
const LANDED_PAUSE_MS = 380;
const TOTAL_MS = FLY_AT_MS + FLY_DURATION_MS + LANDED_PAUSE_MS;

function sampleWordmarkParticles(
  W: number,
  H: number,
  fontPx: number,
): Particle[] {
  const off = document.createElement("canvas");
  off.width = W;
  off.height = H;
  const octx = off.getContext("2d");
  if (!octx) return [];

  const cx = W / 2;
  const cy = H / 2;
  const font = `700 ${fontPx}px -apple-system, BlinkMacSystemFont, "SF Pro Display", "Archivo", system-ui, sans-serif`;
  octx.font = font;
  octx.textBaseline = "middle";
  octx.textAlign = "left";

  const leftWord = "Consensus";
  const rightWord = "Lab";
  const wLeft = octx.measureText(leftWord).width;
  const wRight = octx.measureText(rightWord).width;
  const sqSize = Math.round(fontPx * 0.34);
  const gap = Math.round(fontPx * 0.14);
  const totalW = wLeft + gap + sqSize + gap + wRight;
  const startX = cx - totalW / 2;

  // Draw letters in pure black and the signature square in pure red so we can
  // distinguish their pixels cleanly during sampling.
  octx.fillStyle = "#000000";
  octx.fillText(leftWord, startX, cy);
  const sqX = startX + wLeft + gap;
  const sqY = cy - sqSize / 2 + fontPx * 0.02;
  octx.fillStyle = "#ff0000";
  octx.fillRect(sqX, sqY, sqSize, sqSize);
  octx.fillStyle = "#000000";
  octx.fillText(rightWord, sqX + sqSize + gap, cy);

  const pad = 24;
  const xMin = Math.max(0, Math.floor(startX - pad));
  const yMin = Math.max(0, Math.floor(cy - fontPx));
  const xMax = Math.min(W, Math.ceil(startX + totalW + pad));
  const yMax = Math.min(H, Math.ceil(cy + fontPx));
  const data = octx.getImageData(xMin, yMin, xMax - xMin, yMax - yMin).data;
  const strideW = xMax - xMin;

  const step = W < 760 ? 4 : 3;
  const out: Particle[] = [];
  let idx = 0;

  for (let y = 0; y < yMax - yMin; y += step) {
    for (let x = 0; x < strideW; x += step) {
      const offIdx = (y * strideW + x) * 4;
      const alpha = data[offIdx + 3];
      if (alpha < 110) continue;
      const isRed = data[offIdx] > 180 && data[offIdx + 1] < 80;
      const tx = xMin + x;
      const ty = yMin + y;
      // Deterministic organic cloud scatter around screen center.
      const angle = ((idx * 2.399963) % (Math.PI * 2));
      const radius = 140 + ((idx * 67) % 340);
      out.push({
        x0: cx + Math.cos(angle) * radius,
        y0: cy + Math.sin(angle) * radius * 0.72,
        tx,
        ty,
        size: step * 0.82,
        red: isRed,
        delay: (idx % 18) * 11,
      });
      idx++;
    }
  }
  return out;
}

export function IntroSplash({ open, onFlyStart, onLanded, onComplete }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const titleRef = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<"gather" | "reveal" | "fly" | "landed">("gather");
  const [flyStyle, setFlyStyle] = useState<React.CSSProperties>({});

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
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const style = getComputedStyle(document.documentElement);
    const ink = style.getPropertyValue("--ink").trim() || "#111111";
    const red = style.getPropertyValue("--red").trim() || "#e10600";

    const fontPx = Math.round(Math.max(44, Math.min(76, W * 0.062)));
    const particles = sampleWordmarkParticles(W, H, fontPx);

    const start = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      ctx.clearRect(0, 0, W, H);

      // Dissolve particles cleanly once the crisp vector text cross-fades in.
      const dissolve =
        elapsed > REVEAL_MS ? Math.max(0, 1 - (elapsed - REVEAL_MS) / 300) : 1;

      if (dissolve > 0.01) {
        for (const p of particles) {
          const local = Math.max(0, elapsed - p.delay);
          const t = Math.min(1, local / (GATHER_MS - 140));
          // Smooth apple-like deceleration into the exact glyph pixel.
          const ease = 1 - Math.pow(1 - t, 3.4);
          const x = p.x0 + (p.tx - p.x0) * ease;
          const y = p.y0 + (p.ty - p.y0) * ease;
          const fadeIn = Math.min(1, local / 180);
          const a = fadeIn * dissolve * (p.red ? 0.96 : 0.88);
          if (a <= 0.01) continue;
          ctx.globalAlpha = a;
          ctx.fillStyle = p.red ? red : ink;
          ctx.fillRect(x - p.size / 2, y - p.size / 2, p.size, p.size);
        }
        ctx.globalAlpha = 1;
      }

      if (elapsed < FLY_AT_MS + 120) {
        raf = requestAnimationFrame(tick);
      }
    };
    raf = requestAnimationFrame(tick);

    const tReveal = window.setTimeout(() => setPhase("reveal"), REVEAL_MS);

    const tFly = window.setTimeout(() => {
      const targetEl = document.querySelector<HTMLElement>('[data-intro-target="wordmark"]');
      const titleEl = titleRef.current;
      if (targetEl && titleEl) {
        const fromR = titleEl.getBoundingClientRect();
        const toR = targetEl.getBoundingClientRect();
        const scale = toR.width / Math.max(1, fromR.width);
        const dx = toR.left + toR.width / 2 - (fromR.left + fromR.width / 2);
        const dy = toR.top + toR.height / 2 - (fromR.top + fromR.height / 2);
        setFlyStyle({
          transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${scale.toFixed(4)})`,
        });
      }
      setPhase("fly");
      onFlyStart?.();
    }, FLY_AT_MS);

    const tLanded = window.setTimeout(() => {
      setPhase("landed");
      onLanded?.();
    }, FLY_AT_MS + FLY_DURATION_MS);
    const tDone = window.setTimeout(() => onComplete(), TOTAL_MS);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === " " || e.key === "Enter") {
        e.preventDefault();
        onComplete();
      }
    };
    window.addEventListener("keydown", onKey);

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(tReveal);
      window.clearTimeout(tFly);
      window.clearTimeout(tLanded);
      window.clearTimeout(tDone);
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
      <div ref={titleRef} className="intro-wordmark" style={flyStyle}>
        Consensus<span className="wm-sq" aria-hidden />Lab
      </div>
    </div>
  );
}
