import type { ReactNode } from "react";
import AnimatedContent from "./AnimatedContent";

/** One restrained entrance for both labs, including return visits. */
export function LabEntrance({ active, className, children }: {
  active: boolean;
  className: string;
  children: ReactNode;
}) {
  return (
    <AnimatedContent active={active} className={className} trigger="mount"
      distance={24} duration={0.68} ease="power3.out" initialOpacity={0}>
      {children}
    </AnimatedContent>
  );
}
