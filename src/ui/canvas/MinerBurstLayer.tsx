/**
 * Fullscreen background burst layer rendered behind the labs' translucent glass panels.
 * When a miner broadcasts a mined block (or releases a secret chain), or a PoS
 * validator proposes or is slashed, 10–12 crisp
 * solid squares launch strictly from the winning miner card's four outer borders
 * and radiate all the way to the viewport edges, softly refracted behind 0.80 glass.
 */
import { useEffect, useRef } from "react";
import { readTheme, type Theme } from "../colors";
import type { SimLoop } from "../sim/loop";

/** Any lab controller whose `fx` list may contain edge-burst effects. */
type BurstSource = SimLoop & { fx: ReadonlyArray<{ kind: string; realT: number }> };
interface BurstFx {
  kind: "burst";
  miner: number;
  secret: boolean;
  /** Explicit colour; PoW leaves it out (Miner 3 / secret = red). */
  tone?: "green" | "red";
  realT: number;
}

export interface ScreenRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface BurstParticle {
  startX: number;
  startY: number;
  dx: number;
  dy: number;
  travel: number;
  size: number;
  angle: number;
  spinDir: number;
  bornAt: number;
  lifeMs: number;
  color: "green" | "red";
}

/**
 * Intersect a ray from the center of `rect` at `angle` with the card's outer border
 * (plus `marginPx` clearance so particles never appear inside the card) and measure
 * the distance along that ray all the way to the viewport boundary.
 */
export function edgeRayGeometry(
  rect: ScreenRect,
  angle: number,
  vw: number,
  vh: number,
  marginPx = 6,
): { startX: number; startY: number; dx: number; dy: number; travel: number } {
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const hw = rect.width / 2;
  const hh = rect.height / 2;
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const tx = Math.abs(dx) > 1e-4 ? hw / Math.abs(dx) : Infinity;
  const ty = Math.abs(dy) > 1e-4 ? hh / Math.abs(dy) : Infinity;
  const edgeDist = Math.min(tx, ty);
  const startX = cx + dx * (edgeDist + marginPx);
  const startY = cy + dy * (edgeDist + marginPx);
  const vx = dx > 1e-4 ? (vw - startX) / dx : dx < -1e-4 ? -startX / dx : Infinity;
  const vy = dy > 1e-4 ? (vh - startY) / dy : dy < -1e-4 ? -startY / dy : Infinity;
  const travel = Math.max(180, Math.min(vx, vy) + 28);
  return { startX, startY, dx, dy, travel };
}

export function MinerBurstLayer({
  sim,
  active,
  getMinerRectRef,
}: {
  sim: BurstSource;
  active: boolean;
  getMinerRectRef: React.MutableRefObject<((minerId: number) => ScreenRect | null) | null>;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    let theme: Theme = readTheme(document.documentElement);
    const mo = new MutationObserver(() => {
      theme = readTheme(document.documentElement);
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    let vw = window.innerWidth;
    let vh = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      vw = window.innerWidth;
      vh = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
      canvas.style.width = `${vw}px`;
      canvas.style.height = `${vh}px`;
    };
    resize();
    window.addEventListener("resize", resize);

    const seen = new WeakSet<object>();
    let particles: BurstParticle[] = [];
    let generation = sim.generation;
    let dirty = false;

    const spawn = (minerId: number, secret: boolean, now: number, tone?: "green" | "red") => {
      if (reduced) return;
      const rect = getMinerRectRef.current?.(minerId);
      if (!rect || rect.width <= 0 || rect.height <= 0) return;
      const count = secret ? 12 : 10;
      const color: "green" | "red" = tone ?? (secret || minerId === 3 ? "red" : "green");
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + Math.PI / count;
        const geom = edgeRayGeometry(rect, angle, vw, vh, 6);
        particles.push({
          ...geom,
          size: (secret ? 10.5 : 9.2) + (i % 3) * 0.9,
          angle,
          spinDir: i % 2 === 0 ? 1 : -1,
          bornAt: now,
          lifeMs: secret ? 1450 : 1320,
          color,
        });
      }
    };

    const draw = () => {
      const now = performance.now();
      if (generation !== sim.generation) {
        generation = sim.generation;
        particles = [];
      }

      if (!active) {
        if (dirty) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, vw, vh);
          particles = [];
          dirty = false;
        }
        return;
      }

      for (const raw of sim.fx) {
        if (raw.kind !== "burst" || seen.has(raw)) continue;
        seen.add(raw);
        const e = raw as BurstFx;
        if (now - e.realT < 350) spawn(e.miner, e.secret, now, e.tone);
      }

      if (particles.length === 0) {
        if (dirty) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, vw, vh);
          dirty = false;
        }
        return;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, vw, vh);

      const peakAlpha = theme.dark ? 0.84 : 0.76;
      const alive: BurstParticle[] = [];
      for (const p of particles) {
        const age = now - p.bornAt;
        if (age >= p.lifeMs) continue;
        alive.push(p);
        const u = Math.max(0, age / p.lifeMs);
        const ease = 1 - Math.pow(1 - u, 2.5);
        const x = p.startX + p.dx * p.travel * ease;
        const y = p.startY + p.dy * p.travel * ease;
        const alpha =
          u < 0.06
            ? (u / 0.06) * peakAlpha
            : u > 0.6
              ? Math.max(0, (1 - (u - 0.6) / 0.4) * peakAlpha)
              : peakAlpha;
        const sz = p.size * (1 - 0.35 * u);
        if (alpha <= 0.01 || sz <= 0.5) continue;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(x, y);
        ctx.rotate(p.angle + p.spinDir * u * 2.2);
        ctx.fillStyle = p.color === "red" ? theme.red : theme.green;
        ctx.fillRect(-sz / 2, -sz / 2, sz, sz);
        ctx.restore();
      }
      particles = alive;
      dirty = true;
    };

    const off = sim.onFrame(draw);
    return () => {
      off();
      mo.disconnect();
      window.removeEventListener("resize", resize);
      ctx.clearRect(0, 0, vw, vh);
    };
  }, [sim, active, getMinerRectRef]);

  return <canvas ref={canvasRef} className="miner-burst-layer" aria-hidden />;
}
