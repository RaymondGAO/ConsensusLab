/**
 * Smooth FLIP flight of the "Consensus■Lab" wordmark from the centered
 * PortalGate hero position into the Portal's top-left wordmark slot.
 * Initial transform is applied synchronously in JSX so frame 0 never flashes
 * at (0, 0), and landing hands off across two composited frames with 0px shift.
 */
import { useLayoutEffect, useRef } from "react";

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

const FLIGHT_MS = 780;

export function GateTitleFlight({ box, onLanded, onComplete }: Props) {
  const elRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!box) return;
    const el = elRef.current;
    if (!el) return;

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (reduced) {
      onLanded();
      onComplete();
      return;
    }

    // Re-check live destination in case scrollbar lock state changes width by a few px.
    let endLeft = box.endLeft;
    let endTop = box.endTop;
    let dx0 = box.dx0;
    let dy0 = box.dy0;
    const scale0 = box.scale0;

    const start = performance.now();
    let raf = 0;
    let landed = false;

    const tick = (now: number) => {
      const ft = Math.min(1, (now - start) / FLIGHT_MS);
      const fe = 1 - Math.pow(1 - ft, 4.2);

      const dstEl = document.querySelector<HTMLElement>('[data-portal-target="wordmark"]');
      if (dstEl) {
        const r = dstEl.getBoundingClientRect();
        if (r.width > 0 && (Math.abs(r.left - endLeft) > 0.5 || Math.abs(r.top - endTop) > 0.5)) {
          dx0 += endLeft - r.left;
          dy0 += endTop - r.top;
          endLeft = r.left;
          endTop = r.top;
          el.style.left = `${endLeft}px`;
          el.style.top = `${endTop}px`;
        }
      }

      const curDx = dx0 * (1 - fe);
      const curDy = dy0 * (1 - fe);
      const curScale = 1 + (scale0 - 1) * (1 - fe);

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
    <div
      ref={elRef}
      className="gate-title-flight"
      style={{
        left: `${box.endLeft}px`,
        top: `${box.endTop}px`,
        fontSize: `${box.fontPx}px`,
        transform: `translate3d(${box.dx0.toFixed(2)}px, ${box.dy0.toFixed(2)}px, 0) scale(${box.scale0.toFixed(5)})`,
      }}
      aria-hidden
    >
      Consensus<span className="wm-dot" />Lab
    </div>
  );
}
