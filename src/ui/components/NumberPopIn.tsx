/**
 * "Number pop-in" transition from transitions.dev, extended with a clean
 * vertically-clipped phrase mode for multi-word or length-changing labels:
 *   - Character mode (numbers & compact same/similar-length tokens):
 *     Shared leading characters stay still (`data-same`); changed characters
 *     spring in per slot with subtle stagger.
 *   - Phrase mode (multi-word phrases or big length jumps like "▶ Run All" <-> "■ Stop"):
 *     The whole phrase exits cleanly upward and enters from below inside a
 *     clipped slot so old and new glyphs never overlap into a blurred ghost.
 *   - Calm on initial mount; only animates when `value` changes.
 */
import { useEffect, useRef, useState } from "react";

interface Props {
  value: string | number;
  direction?: "up" | "down";
  mode?: "auto" | "char" | "phrase";
  className?: string;
}

function shouldUsePhraseMode(prev: string, curr: string, mode: "auto" | "char" | "phrase"): boolean {
  if (mode === "phrase") return true;
  if (mode === "char") return false;
  // Purely numeric / short metric tokens always use crisp per-character pop-in
  const isNumericToken = (s: string) => /^[#+\-−$€£]?\d[\d.,:%/]*\s*(ms|s|blk|ep|%)?$/i.test(s.trim());
  if (isNumericToken(prev) && isNumericToken(curr)) return false;
  // Multi-word strings or notable length jumps use clipped whole-phrase pop-in to avoid ghosting
  if (prev.includes(" ") || curr.includes(" ")) return true;
  if (Math.abs(prev.length - curr.length) > 2) return true;
  if (Math.max(prev.length, curr.length) > 12) return true;
  return false;
}

function AnimatedValue({ value, mode = "auto", className = "" }: Props) {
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
  const usePhrase = animating && shouldUsePhraseMode(swap.prev, swap.curr, mode);

  if (usePhrase) {
    return (
      <span key={swap.tick} className={`t-phrase-slot is-animating ${className}`.trim()}>
        <span className="t-phrase-old" aria-hidden="true">
          {swap.prev}
        </span>
        <span className="t-phrase-new">{swap.curr}</span>
      </span>
    );
  }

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

export function NumberPopIn(props: Props) {
  return <span className={`number-value direction-${props.direction ?? "up"}`}>
    <span className="sr-only">{String(props.value)}</span>
    <span aria-hidden="true"><AnimatedValue {...props} /></span>
  </span>;
}
