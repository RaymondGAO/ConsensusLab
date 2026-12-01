/**
 * "Number pop-in" transition from transitions.dev (02-number-pop-in):
 * Each character animates independently with blur and overshoot spring;
 * the last two characters stagger by 1x / 2x --digit-stagger.
 *
 * Only animates on actual value changes (calm on initial mount).
 */
import { useEffect, useRef, useState, type CSSProperties } from "react";

interface Props {
  value: string | number;
  /** Optional vertical direction override: "up" pops from below (dir-y: 1), "down" from above (dir-y: -1). */
  direction?: "up" | "down";
  className?: string;
}

export function NumberPopIn({ value, direction = "up", className = "" }: Props) {
  const str = String(value);
  const prevRef = useRef(str);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (prevRef.current !== str) {
      prevRef.current = str;
      setTick((t) => t + 1);
    }
  }, [str]);

  const chars = str.split("");
  const animating = tick > 0;
  const style =
    direction === "down" ? ({ "--digit-dir-y": -1 } as CSSProperties) : undefined;

  return (
    <span
      key={tick}
      className={`t-digit-group ${animating ? "is-animating" : ""} ${className}`.trim()}
      style={style}
    >
      {chars.map((ch, i) => {
        const stagger =
          chars.length >= 2 && i === chars.length - 2
            ? "1"
            : i === chars.length - 1
              ? "2"
              : undefined;
        return (
          <span key={i} className="t-digit" data-stagger={stagger}>
            {ch}
          </span>
        );
      })}
    </span>
  );
}
