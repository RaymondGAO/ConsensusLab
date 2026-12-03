import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { gsap } from "gsap";

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

/**
 * Portal-inspired two-beat lab entrance for PoW and Evaluation:
 *   1. Keeps `LabHeader` anchored at the top while each panel shell rises cleanly
 *      on GPU-only `translate3d` + `opacity` (with `backdrop-filter` suspended
 *      during motion so 7–9 large cards stay 60fps with zero re-blur jank).
 *   2. Once each card nears its resting position, its visible inner content
 *      fades in smoothly without shifting layout or revealing collapsed drawers.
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
    const animatedEls: Element[] = [...cards];

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({
        onComplete: () => {
          el.classList.remove("is-entering");
          gsap.set(animatedEls, { clearProps: "transform,opacity,willChange" });
        },
      });

      cards.forEach((card, i) => {
        const startAt = 0.08 + Math.min(i, 6) * 0.055;
        tl.fromTo(
          card,
          { y: 32, opacity: 0, force3D: true, willChange: "transform, opacity" },
          { y: 0, opacity: 1, duration: 0.52, ease: "power3.out", force3D: true },
          startAt,
        );

        if (card.classList.contains("panel")) {
          const inner = Array.from(card.children).filter(
            (c) => !c.hasAttribute("hidden") && c.getAttribute("aria-hidden") !== "true",
          );
          if (inner.length > 0) {
            animatedEls.push(...inner);
            tl.fromTo(
              inner,
              { opacity: 0, willChange: "opacity" },
              { opacity: 1, duration: 0.28, ease: "power2.out" },
              startAt + 0.24,
            );
          }
        }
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
