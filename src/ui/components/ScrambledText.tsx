/**
 * Cryptographic ScrambledText component (inspired by Tom Miller's GSAP demo,
 * zero external dependencies):
 *   - Optional `intro` decode from hex hash glyphs into readable prose.
 *   - Interactive proximity `radius` scrambles characters near the pointer and
 *     smoothly settles them back into place.
 *   - Optional `clickBurst` triggers a quick hash-decode ripple on click.
 */
import { useEffect, useMemo, useRef, useState } from "react";

interface Props {
  children: string;
  className?: string;
  radius?: number;
  duration?: number;
  scrambleChars?: string;
  intro?: boolean;
  clickBurst?: boolean;
}

export function ScrambledText({
  children,
  className = "",
  radius = 96,
  duration = 900,
  scrambleChars = "0123456789abcdef.:",
  intro = true,
  clickBurst = true,
}: Props) {
  const containerRef = useRef<HTMLSpanElement>(null);
  const charRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const origChars = useMemo(() => children.split(""), [children]);
  const [rendered, setRendered] = useState<string[]>(origChars);
  const settleUntil = useRef<number[]>([]);
  const rafRef = useRef<number>(0);

  useEffect(() => {
    settleUntil.current = origChars.map(() => 0);
    setRendered(origChars);
  }, [origChars]);

  const startLoop = useRef<() => void>(() => {});

  useEffect(() => {
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (reduced) {
      setRendered(origChars);
      return;
    }

    let running = false;
    let lastPaint = 0;

    const tick = (now: number) => {
      // Throttle glyph swaps to ~24fps so the hex decode feels crisp and intentional.
      if (now - lastPaint >= 42) {
        lastPaint = now;
        let anyActive = false;
        const next = origChars.map((ch, i) => {
          if (ch === " " || ch === "\n") return ch;
          const until = settleUntil.current[i] ?? 0;
          if (now < until) {
            anyActive = true;
            const r = Math.floor(Math.random() * scrambleChars.length);
            return scrambleChars[r] ?? ch;
          }
          return ch;
        });
        setRendered(next);
        if (!anyActive) {
          running = false;
          return;
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    startLoop.current = () => {
      if (running) return;
      running = true;
      rafRef.current = requestAnimationFrame(tick);
    };

    if (intro) {
      const now = performance.now();
      const step = Math.min(26, duration / Math.max(12, origChars.length));
      settleUntil.current = origChars.map((ch, i) =>
        ch === " " ? 0 : now + 180 + i * step + Math.random() * 140,
      );
      startLoop.current();
    }

    return () => {
      running = false;
      cancelAnimationFrame(rafRef.current);
    };
  }, [origChars, duration, scrambleChars, intro]);

  const triggerProximity = (clientX: number, clientY: number, extraMs = 0) => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const now = performance.now();
    let touched = false;
    for (let i = 0; i < origChars.length; i++) {
      if (origChars[i] === " ") continue;
      const el = charRefs.current[i];
      if (!el) continue;
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const d = Math.hypot(clientX - cx, clientY - cy);
      if (d < radius) {
        const falloff = 1 - d / radius;
        const dur = (220 + falloff * (duration * 0.65) + extraMs) * (0.85 + Math.random() * 0.3);
        const target = now + dur;
        if (target > (settleUntil.current[i] ?? 0)) {
          settleUntil.current[i] = target;
          touched = true;
        }
      }
    }
    if (touched) startLoop.current();
  };

  return (
    <span
      ref={containerRef}
      className={`scrambled-text ${className}`.trim()}
      onPointerMove={(e) => triggerProximity(e.clientX, e.clientY)}
      onClick={(e) => {
        if (clickBurst) triggerProximity(e.clientX, e.clientY, 260);
      }}
    >
      {origChars.map((ch, i) => (
        <span
          key={i}
          ref={(el) => {
            charRefs.current[i] = el;
          }}
          className="scrambled-char"
        >
          {rendered[i] ?? ch}
        </span>
      ))}
    </span>
  );
}
