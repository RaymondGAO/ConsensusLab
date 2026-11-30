/**
 * First-visit opening particle splash:
 *   1. Ink and signal-red particles coalesce at screen center into a large
 *      "Consensus ■ Lab" wordmark (0 -> 900ms).
 *   2. The wordmark smoothly scales down and glides into the exact top-left
 *      masthead position (900 -> 1750ms) as particles dissipate.
 *   3. Fades out seamlessly (1750 -> 1950ms) and hands off to the tour.
 *
 * Click anywhere or press Escape to skip immediately.
 */
import { useEffect, useRef, useState } from "react";

interface Props {
  open: boolean;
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

const GATHER_MS = 860;
const FLY_MS = 820;
const TOTAL_MS = 1860;

export function IntroSplash({ open, onComplete }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const titleRef = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<"gather" | "fly" | "fade">("gather");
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

    const cx = W / 2;
    const cy = H / 2;
    const spreadW = Math.min(520, W * 0.72);
    const particles: Particle[] = [];

    // Ink particles forming a wide band around the wordmark.
    for (let i = 0; i < 200; i++) {
      const angle = (i / 200) * Math.PI * 2 + (i % 7) * 0.31;
      const dist = 160 + ((i * 73) % 340);
      const tx = cx + (((i * 37) % 100) / 100 - 0.5) * spreadW;
      const ty = cy + (((i * 53) % 100) / 100 - 0.5) * 58;
      particles.push({
        x0: cx + Math.cos(angle) * dist,
        y0: cy + Math.sin(angle) * dist,
        tx,
        ty,
        size: 1.8 + (i % 3) * 0.9,
        red: false,
        delay: (i % 15) * 14,
      });
    }
    // Red cluster coalescing toward the central signal-red square.
    for (let i = 0; i < 42; i++) {
      const angle = (i / 42) * Math.PI * 2;
      const dist = 110 + ((i * 41) % 210);
      particles.push({
        x0: cx + Math.cos(angle) * dist,
        y0: cy + Math.sin(angle) * dist,
        tx: cx + spreadW * 0.14 + (((i * 29) % 100) / 100 - 0.5) * 26,
        ty: cy + (((i * 61) % 100) / 100 - 0.5) * 26,
        size: 2.2 + (i % 2) * 1.1,
        red: true,
        delay: (i % 10) * 16,
      });
    }

    const start = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      ctx.clearRect(0, 0, W, H);

      for (const p of particles) {
        const local = Math.max(0, elapsed - p.delay);
        const t = Math.min(1, local / (GATHER_MS - 120));
        const ease = 1 - Math.pow(1 - t, 3);

        let x = p.x0 + (p.tx - p.x0) * ease;
        let y = p.y0 + (p.ty - p.y0) * ease;
        let alpha = t < 0.2 ? t / 0.2 : 1;

        if (elapsed > GATHER_MS) {
          const ft = Math.min(1, (elapsed - GATHER_MS) / (FLY_MS * 0.85));
          const fe = 1 - Math.pow(1 - ft, 2);
          x += (p.tx - cx) * fe * 0.35;
          y += (p.ty - cy) * fe * 0.35 - fe * 28;
          alpha *= 1 - ft;
        }

        if (alpha <= 0.01) continue;
        ctx.globalAlpha = alpha * (p.red ? 0.9 : 0.65);
        ctx.fillStyle = p.red ? red : ink;
        ctx.fillRect(x - p.size / 2, y - p.size / 2, p.size, p.size);
      }
      ctx.globalAlpha = 1;

      if (elapsed < TOTAL_MS) {
        raf = requestAnimationFrame(tick);
      }
    };
    raf = requestAnimationFrame(tick);

    // Trigger FLIP flight into the exact masthead <h1> coordinates.
    const tFly = window.setTimeout(() => {
      const targetEl = document.querySelector<HTMLElement>('[data-intro-target="wordmark"]');
      const titleEl = titleRef.current;
      if (targetEl && titleEl) {
        const fromR = titleEl.getBoundingClientRect();
        const toR = targetEl.getBoundingClientRect();
        const scale = toR.height / Math.max(1, fromR.height);
        const dx = toR.left + toR.width / 2 - (fromR.left + fromR.width / 2);
        const dy = toR.top + toR.height / 2 - (fromR.top + fromR.height / 2);
        setFlyStyle({
          transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${scale.toFixed(4)})`,
        });
      }
      setPhase("fly");
    }, GATHER_MS);

    const tFade = window.setTimeout(() => setPhase("fade"), GATHER_MS + FLY_MS - 140);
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
      window.clearTimeout(tFly);
      window.clearTimeout(tFade);
      window.clearTimeout(tDone);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onComplete]);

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
