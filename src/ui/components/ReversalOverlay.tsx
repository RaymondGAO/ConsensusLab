/**
 * Full-screen translucent "PAYMENT REVERSED" shockwave & particle burst.
 * Triggered whenever the simulation emits a `reversed` fx event:
 *   - Translucent red headline expands smoothly from center to full viewport
 *     width while gently fading and blurring away (~2.65s).
 *   - Synchronized canvas particle burst radiates outward from center like a
 *     block-found shockwave, pairing with the three.js backdrop ripple.
 *   - Strictly pointer-events: none so users can keep interacting freely.
 */
import { useEffect, useRef, useState } from "react";
import { readTheme } from "../colors";
import type { SimController } from "../sim/controller";

interface BurstParticle {
  angle: number;
  speed: number;
  size: number;
  red: boolean;
  spin: number;
  rot: number;
  drag: number;
  alpha: number;
}

const DURATION_MS = 2650;

export function ReversalOverlay({ sim }: { sim: SimController }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);

  useEffect(() => {
    let lastReversalT = performance.now();
    let burstStart = -1;
    let particles: BurstParticle[] = [];
    let raf = 0;

    const spawnParticles = () => {
      const list: BurstParticle[] = [];
      const count = 140;
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.16;
        const ringBand = i % 3 === 0 ? 1.35 : i % 3 === 1 ? 0.95 : 0.62;
        list.push({
          angle,
          speed: (320 + Math.random() * 620) * ringBand,
          size: 3 + Math.random() * 5.5,
          red: i % 5 !== 0,
          spin: (Math.random() - 0.5) * 6,
          rot: Math.random() * Math.PI * 2,
          drag: 1.55 + Math.random() * 1.1,
          alpha: 0.65 + Math.random() * 0.35,
        });
      }
      return list;
    };

    const runLoop = () => {
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
      const tick = (now: number) => {
        const elapsed = now - burstStart;
        if (elapsed >= DURATION_MS) {
          burstStart = -1;
          setActive(false);
          return;
        }

        const canvas = canvasRef.current;
        const textEl = textRef.current;
        const W = window.innerWidth;
        const H = window.innerHeight;
        const theme = readTheme(document.documentElement);

        // Animate headline: smooth burst-in (0..450ms) then full-screen expansion & fade.
        if (textEl) {
          const tIn = Math.min(1, elapsed / 450);
          const easeIn = 1 - Math.pow(1 - tIn, 4);
          const tOut = Math.max(0, (elapsed - 450) / (DURATION_MS - 450));
          const easeOut = 1 - Math.pow(1 - tOut, 2.2);

          const scale = reduced ? 1 : 0.52 + 0.48 * easeIn + 1.48 * easeOut;
          const opacity =
            elapsed < 450
              ? 0.78 * easeIn
              : 0.78 * Math.pow(1 - tOut, 1.45);
          const tracking = 0.02 + 0.04 * easeIn + 0.18 * easeOut;
          const blur = reduced ? 0 : elapsed < 450 ? 4 * (1 - easeIn) : 6 * Math.pow(tOut, 1.5);

          textEl.style.opacity = opacity.toFixed(3);
          textEl.style.transform = `scale(${scale.toFixed(4)})`;
          textEl.style.letterSpacing = `${tracking.toFixed(3)}em`;
          textEl.style.filter = blur > 0.05 ? `blur(${blur.toFixed(2)}px)` : "none";
        }

        // Render expanding radial shockwave ring & particles.
        if (canvas && !reduced) {
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const targetW = Math.round(W * dpr);
          const targetH = Math.round(H * dpr);
          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
          }
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, W, H);
            const cx = W / 2;
            const cy = H / 2;
            const sec = elapsed / 1000;
            const prog = elapsed / DURATION_MS;

            // Soft expanding shockwave ring.
            const maxR = Math.hypot(W, H) * 0.62;
            const ringR = maxR * (1 - Math.pow(1 - prog, 2.8));
            const ringAlpha = Math.max(0, 0.32 * (1 - prog) * Math.min(1, elapsed / 180));
            if (ringAlpha > 0.005) {
              ctx.save();
              ctx.strokeStyle = theme.red;
              ctx.globalAlpha = ringAlpha;
              ctx.lineWidth = 2.5 * (1 - prog * 0.6);
              ctx.beginPath();
              ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
              ctx.stroke();
              ctx.restore();
            }

            // Radial burst particles with exponential drag.
            for (const p of particles) {
              const dist = (p.speed / p.drag) * (1 - Math.exp(-p.drag * sec));
              const x = cx + Math.cos(p.angle) * dist;
              const y = cy + Math.sin(p.angle) * dist;
              const fade = Math.min(1, elapsed / 140) * Math.pow(1 - prog, 1.35);
              const a = p.alpha * fade;
              if (a <= 0.01) continue;
              ctx.save();
              ctx.translate(x, y);
              ctx.rotate(p.rot + p.spin * sec);
              ctx.globalAlpha = a;
              ctx.fillStyle = p.red ? theme.red : theme.ink;
              const s = p.size * (1 - prog * 0.45);
              ctx.fillRect(-s / 2, -s / 2, s, s);
              ctx.restore();
            }
          }
        }

        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };

    const off = sim.onFrame(() => {
      for (const e of sim.fx) {
        if (e.kind === "reversed" && e.realT > lastReversalT) {
          lastReversalT = e.realT;
          burstStart = performance.now();
          particles = spawnParticles();
          setActive(true);
          cancelAnimationFrame(raf);
          runLoop();
        }
      }
    });

    return () => {
      off();
      cancelAnimationFrame(raf);
    };
  }, [sim]);

  if (!active) return null;

  return (
    <div className="reversal-overlay" aria-live="assertive" aria-atomic="true">
      <canvas ref={canvasRef} className="reversal-canvas" aria-hidden />
      <div ref={textRef} className="reversal-text">
        <span className="reversal-title">PAYMENT REVERSED</span>
        <span className="reversal-sub">Attacker&apos;s longer chain replaced history</span>
      </div>
    </div>
  );
}
