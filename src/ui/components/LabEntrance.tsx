import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { gsap } from "gsap";

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

/**
 * Portal-matched staggered bottom-up card entrance shared by PoW and Evaluation:
 *   - Keeps `LabHeader` locked at the top with zero shift.
 *   - Animates each panel card in a single clean GPU-only `translate3d` + `opacity`
 *     pass (matching Portal's smooth rise while suspending `backdrop-filter` during
 *     motion to avoid per-frame full-width re-blurring).
 */
const LAB_CARD_SELECTOR =
  ":scope > .panel, :scope > .stage > .panel, :scope > .stage > .legend, :scope > .bottom > .panel, :scope > div > .panel, :scope > .colophon";

export function LabEntrance({
  active,
  className,
  children,
}: {
  active: boolean;
  className: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useIsomorphicLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;

    if (!active) {
      el.classList.remove("is-entering");
      gsap.set(el, { visibility: "hidden" });
      return undefined;
    }

    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    gsap.set(el, { visibility: "visible" });

    if (reduce) {
      el.classList.remove("is-entering");
      return undefined;
    }

    const cards = Array.from(el.querySelectorAll<HTMLElement>(LAB_CARD_SELECTOR));
    if (cards.length === 0) return undefined;

    el.classList.add("is-entering");

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({
        onComplete: () => {
          el.classList.remove("is-entering");
          gsap.set(cards, { clearProps: "transform,opacity,willChange" });
        },
      });

      cards.forEach((card, i) => {
        const startAt = 0.08 + Math.min(i, 5) * 0.068;
        tl.fromTo(
          card,
          { y: 44, opacity: 0, force3D: true, willChange: "transform, opacity" },
          { y: 0, opacity: 1, duration: 0.68, ease: "power3.out", force3D: true },
          startAt,
        );
      });
    }, el);

    return () => {
      el.classList.remove("is-entering");
      ctx.revert();
    };
  }, [active]);

  return (
    <div ref={ref} className={className} style={{ visibility: "hidden" }}>
      {children}
    </div>
  );
}
