import type { ReactNode } from "react";
import AnimatedContent from "./AnimatedContent";

/**
 * Portal-matched staggered bottom-up card entrance for PoW and Evaluation labs.
 * Keeps `LabHeader` locked at the top while each panel card rises sequentially
 * on both initial load/refresh and return visits.
 */
const LAB_CARD_SELECTOR =
  ":scope > .panel, :scope > .stage > .panel, :scope > .stage > .legend, :scope > .bottom > .panel, :scope > div > .panel, :scope > .colophon";

export function LabEntrance({ active, className, children }: {
  active: boolean;
  className: string;
  children: ReactNode;
}) {
  return (
    <AnimatedContent
      active={active}
      className={className}
      trigger="mount"
      targetSelector={LAB_CARD_SELECTOR}
      distance={48}
      duration={0.78}
      ease="power3.out"
      scale={0.988}
      initialOpacity={0}
      delay={0.06}
      stagger={0.075}
    >
      {children}
    </AnimatedContent>
  );
}
