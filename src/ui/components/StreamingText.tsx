/**
 * Transitions.dev — Streaming text:
 * Splits text into word spans (.t-stream-w) and resolves each word through
 * opacity + 1px blur every --stream-gap (default 60ms).
 * Used as the unified body-text reveal across all modal, tour, and result cards.
 */
import { useEffect, useMemo, useRef, useState } from "react";

interface Props {
  text: string;
  active?: boolean;
  delayMs?: number;
  gapMs?: number;
  instant?: boolean;
  className?: string;
  onComplete?: () => void;
}

export function StreamingText({
  text,
  active = true,
  delayMs = 0,
  gapMs = 60,
  instant = false,
  className = "",
  onComplete,
}: Props) {
  const words = useMemo(() => text.split(" "), [text]);
  const [shown, setShown] = useState(instant ? words.length : 0);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const completedRef = useRef(false);

  useEffect(() => {
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    completedRef.current = false;

    if (!active) {
      setShown(0);
      return;
    }
    if (reduced || instant) {
      setShown(words.length);
      if (!completedRef.current) {
        completedRef.current = true;
        onCompleteRef.current?.();
      }
      return;
    }

    setShown(0);
    let intervalId = 0;
    const startTimer = window.setTimeout(() => {
      let count = 0;
      intervalId = window.setInterval(() => {
        count += 1;
        setShown(count);
        if (count >= words.length) {
          window.clearInterval(intervalId);
          if (!completedRef.current) {
            completedRef.current = true;
            onCompleteRef.current?.();
          }
        }
      }, gapMs);
    }, delayMs);

    return () => {
      window.clearTimeout(startTimer);
      if (intervalId) window.clearInterval(intervalId);
    };
  }, [active, words, delayMs, gapMs, instant]);

  return (
    <span className={`t-stream ${instant ? "instant" : ""} ${className}`.trim()}>
      {words.map((word, i) => (
        <span key={`${i}-${word}`} className={`t-stream-w ${i < shown ? "is-in" : ""}`}>
          {word}
          {i < words.length - 1 ? " " : ""}
        </span>
      ))}
    </span>
  );
}
