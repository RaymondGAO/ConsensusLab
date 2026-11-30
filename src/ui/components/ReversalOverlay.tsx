/**
 * Full-screen translucent "PAYMENT REVERSED" shockwave & particle burst.
 * Triggered whenever the simulation emits a `reversed` fx event (~4.4s total):
 *   1. Gentle rise (0–0.85s): scales smoothly from 0.42x → 0.95x, opacity → 0.85.
 *   2. Readable slow push (0.85–2.35s): holds crisp focus at 0.85 opacity while
 *      drifting slowly from 0.95x → 1.18x so viewers clearly read the headline.
 *   3. Full-screen expansion & fade (2.35–4.4s): glides out to 2.35x with gentle
 *      tracking expansion, subtle blur, and natural fade-out.
 *   - Paired with 140 radial shockwave particles and the three.js backdrop ripple.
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

const RISE_MS = 850;
const HOLD_END_MS = 2350;
const DURATION_MS = 4400;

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
          speed: (260 + Math.random() * 520) * ringBand,
          size: 3 + Math.random() * 5.5,
          red: i % 5 !== 0,
          spin: (Math.random() - 0.5) * 4.2,
          rot: Math.random() * Math.PI * 2,
          drag: 1.05 + Math.random() * 0.85,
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

        // Three-stage silky pacing: rise (0..0.85s) → readable slow push (0.85..2.35s) → expand & fade (2.35..4.4s).
        if (textEl) {
          let scale = 1;
          let opacity = 0.85;
          let tracking = 0.05;
          let blur = 0;

          if (elapsed < RISE_MS) {
            const t = elapsed / RISE_MS;
            const e = 1 - Math.pow(1 - t, 3.6);
            scale = reduced ? 1 : 0.42 + 0.53 * e;
            opacity = 0.85 * e;
            tracking = 0.02 + 0.03 * e;
            blur = reduced ? 0 : 3.5 * (1 - e);
          } else if (elapsed < HOLD_END_MS) {
            const t = (elapsed - RISE_MS) / (HOLD_END_MS - RISE_MS);
            scale = reduced ? 1 : 0.95 + 0.23 * t;
            opacity = 0.85;
            tracking = 0.05 + 0.03 * t;
            blur = 0;
          } else {
            const t = (elapsed - HOLD_END_MS) / (DURATION_MS - HOLD_END_MS);
            const e = 1 - Math.pow(1 - t, 2.2);
            scale = reduced ? 1 : 1.18 + 1.17 * e;
            opacity = 0.85 * Math.pow(1 - t, 1.65);
            tracking = 0.08 + 0.14 * e;
            blur = reduced ? 0 : 6 * Math.pow(t, 1.45);
          }

          textEl.style.opacity = opacity.toFixed(3);
          textEl.style.transform = `scale(${scale.toFixed(4)})`;
          textEl.style.letterSpacing = `${tracking.toFixed(3)}em`;
          textEl.style.filter = blur > 0.05 ? `blur(${blur.toFixed(2)}px)` : "none";
        }

        // Render expanding radial shockwave ring & particles over the full 4.4s.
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
            const maxR = Math.hypot(W, H) * 0.66;
            const ringR = maxR * (1 - Math.pow(1 - prog, 2.6));
            const ringAlpha = Math.max(0, 0.3 * (1 - prog) * Math.min(1, elapsed / 260));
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

            // Radial burst particles with gentle exponential drag.
            for (const p of particles) {
              const dist = (p.speed / p.drag) * (1 - Math.exp(-p.drag * sec));
              const x = cx + Math.cos(p.angle) * dist;
              const y = cy + Math.sin(p.angle) * dist;
              const fade = Math.min(1, elapsed / 240) * Math.pow(1 - prog, 1.45);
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
