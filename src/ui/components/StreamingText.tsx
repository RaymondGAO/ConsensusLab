/**
 * Transitions.dev — Streaming text:
 * Splits text into word spans (.t-stream-w) and resolves each word through
 * opacity + 1px blur every --stream-gap (default 60ms).
 */
import { useEffect, useMemo, useState } from "react";

interface Props {
  text: string;
  active?: boolean;
  delayMs?: number;
  gapMs?: number;
  instant?: boolean;
  className?: string;
}

export function StreamingText({
  text,
  active = true,
  delayMs = 0,
  gapMs = 60,
  instant = false,
  className = "",
}: Props) {
  const words = useMemo(() => text.split(" "), [text]);
  const [shown, setShown] = useState(instant ? words.length : 0);

  useEffect(() => {
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (!active) {
      setShown(0);
      return;
    }
    if (reduced || instant) {
      setShown(words.length);
      return;
    }
    setShown(0);
    let intervalId = 0;
    const startTimer = window.setTimeout(() => {
      let count = 0;
      intervalId = window.setInterval(() => {
        count += 1;
        setShown(count);
        if (count >= words.length) window.clearInterval(intervalId);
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
