/**
 * Smooth FLIP flight of the "Consensus■Lab" wordmark from the centered
 * PortalGate hero position down into the Portal's top-left wordmark slot.
 * Mirrors IntroSplash's zero-shift GPU-composited glide (translate3d + scale).
 */
import { useEffect, useRef } from "react";

export interface TitleFlightBox {
  endLeft: number;
  endTop: number;
  fontPx: number;
  dx0: number;
  dy0: number;
  scale0: number;
}

interface Props {
  box: TitleFlightBox | null;
  onLanded: () => void;
  onComplete: () => void;
}

const FLIGHT_MS = 820;

export function GateTitleFlight({ box, onLanded, onComplete }: Props) {
  const elRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!box) return;
    const el = elRef.current;
    if (!el) return;

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (reduced) {
      onLanded();
      onComplete();
      return;
    }

    el.style.left = `${box.endLeft}px`;
    el.style.top = `${box.endTop}px`;
    el.style.fontSize = `${box.fontPx}px`;
    el.style.transform = `translate3d(${box.dx0.toFixed(2)}px, ${box.dy0.toFixed(2)}px, 0) scale(${box.scale0.toFixed(5)})`;

    const start = performance.now();
    let raf = 0;
    let landed = false;

    const tick = (now: number) => {
      const ft = Math.min(1, (now - start) / FLIGHT_MS);
      // Matches IntroSplash's silky quartic ease-out with zero overshoot.
      const fe = 1 - Math.pow(1 - ft, 4.2);
      const curDx = box.dx0 * (1 - fe);
      const curDy = box.dy0 * (1 - fe);
      const curScale = 1 + (box.scale0 - 1) * (1 - fe);

      el.style.transform =
        ft >= 1
          ? "translate3d(0px, 0px, 0) scale(1)"
          : `translate3d(${curDx.toFixed(2)}px, ${curDy.toFixed(2)}px, 0) scale(${curScale.toFixed(5)})`;

      if (ft >= 1) {
        if (!landed) {
          landed = true;
          onLanded();
          requestAnimationFrame(() => {
            requestAnimationFrame(() => onComplete());
          });
        }
        return;
      }
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [box, onLanded, onComplete]);

  if (!box) return null;

  return (
    <div ref={elRef} className="gate-title-flight" aria-hidden>
      Consensus<span className="wm-dot" />Lab
    </div>
  );
}
