/**
 * "Number pop-in" transition from transitions.dev:
 *   - Shared leading characters are marked with `data-same` so they stay still.
 *   - Each changed character renders inside a `.t-digit-slot` with `.t-digit-old`
 *     leaving upward (155ms) and `.t-digit` springing into place past 100% (600ms)
 *     with dynamic blur and per-digit stagger.
 *   - Calm on initial mount; only animates when `value` changes.
 */
import { useEffect, useRef, useState } from "react";

interface Props {
  value: string | number;
  direction?: "up" | "down";
  className?: string;
}

export function NumberPopIn({ value, className = "" }: Props) {
  const str = String(value);
  const lastRef = useRef(str);
  const [swap, setSwap] = useState<{ prev: string; curr: string; tick: number }>({
    prev: str,
    curr: str,
    tick: 0,
  });

  useEffect(() => {
    if (lastRef.current !== str) {
      const prev = lastRef.current;
      lastRef.current = str;
      setSwap((s) => ({ prev, curr: str, tick: s.tick + 1 }));
    }
  }, [str]);

  const animating = swap.tick > 0;
  const currChars = swap.curr.split("");
  const prevChars = swap.prev.split("");

  // Find shared leading prefix when string lengths match so unchanged leading digits stay still.
  let samePrefix = 0;
  if (animating && currChars.length === prevChars.length) {
    while (samePrefix < currChars.length && currChars[samePrefix] === prevChars[samePrefix]) {
      samePrefix++;
    }
  }

  let changedIdx = 0;
  const renderChar = (ch: string) => (ch === " " ? "\u00A0" : ch);

  return (
    <span
      key={swap.tick}
      className={`t-digit-group ${animating ? "is-animating" : ""} ${className}`.trim()}
    >
      {currChars.map((ch, i) => {
        if (!animating || i < samePrefix) {
          return (
            <span key={i} className="t-digit" data-same={animating ? "" : undefined}>
              {renderChar(ch)}
            </span>
          );
        }

        // Align old character from the right when digit count grows (e.g. 0 -> 24 -> 100)
        const oldOffset = i - (currChars.length - prevChars.length);
        const oldCh = oldOffset >= 0 && oldOffset < prevChars.length ? prevChars[oldOffset] : "";
        const staggerAttr = changedIdx === 1 ? "1" : changedIdx >= 2 ? "2" : undefined;
        changedIdx++;

        return (
          <span key={i} className="t-digit-slot" data-stagger={staggerAttr}>
            {oldCh !== "" && (
              <span className="t-digit-old" aria-hidden="true">
                {renderChar(oldCh)}
              </span>
            )}
            <span className="t-digit">{renderChar(ch)}</span>
          </span>
        );
      })}
    </span>
  );
}
