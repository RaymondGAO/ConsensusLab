/**
 * Unified collapsible bottom drawer for ConsensusLab (PoW Developer View,
 * Eval Reproducibility & Raw CSV Data, and future protocol labs).
 *
 * - Consistent `var(--text-body)` (14px) title + crisp 10x10px rotating triangle SVG.
 * - Smooth CSS Grid 0fr <-> 1fr + opacity/translate transition (0.42s).
 * - Automatically scrolls the page smoothly downward if expanding pushes the
 *   drawer content below the current viewport.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

interface Props {
  title: ReactNode;
  className?: string;
  defaultOpen?: boolean;
  children: ReactNode | (() => ReactNode);
}

export function CollapsibleDrawer({ title, className = "", defaultOpen = false, children }: Props) {
  const [open, setOpen] = useState(defaultOpen);
  const toggleId = useId();
  const panelRef = useRef<HTMLElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const prevOpenRef = useRef(defaultOpen);

  useEffect(() => {
    const justOpened = open && !prevOpenRef.current;
    prevOpenRef.current = open;
    if (!justOpened) return;

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

    const scrollIfOverflowing = () => {
      const panel = panelRef.current;
      const inner = innerRef.current;
      if (!panel || !inner) return;

      const rect = panel.getBoundingClientRect();
      // Predict full expanded height (header + padding + inner content)
      const predictedBottom = rect.top + 48 + inner.scrollHeight;
      const vh = window.innerHeight;
      const margin = 24;

      if (predictedBottom > vh - margin) {
        const overflow = predictedBottom - (vh - margin);
        // Never scroll the drawer header above the top of the viewport
        const maxDelta = Math.max(0, rect.top - 18);
        const delta = Math.min(overflow, maxDelta);
        if (delta > 8) {
          window.scrollTo({
            top: window.scrollY + delta,
            behavior: reduced ? "auto" : "smooth",
          });
        }
      }
    };

    const raf = requestAnimationFrame(scrollIfOverflowing);
    const timer = window.setTimeout(scrollIfOverflowing, 180);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [open]);

  return (
    <section
      ref={panelRef}
      className={`panel dev dev-drawer ${className}`.trim()}
      aria-labelledby={toggleId}
    >
      <button
        id={toggleId}
        type="button"
        className="dev-drawer-toggle"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <svg
          className={`dev-drawer-arrow ${open ? "is-open" : ""}`}
          width="10"
          height="10"
          viewBox="0 0 10 10"
          fill="currentColor"
          aria-hidden="true"
        >
          <polygon points="2,1 9,5 2,9" />
        </svg>
        <span className="dev-drawer-title">{title}</span>
      </button>

      <div className={`dev-drawer-collapse ${open ? "is-open" : ""}`} aria-hidden={!open} {...(!open ? { inert: "" } : {})}>
        <div ref={innerRef} className="dev-drawer-inner">
          {typeof children === "function" ? (open ? children() : null) : children}
        </div>
      </div>
    </section>
  );
}
