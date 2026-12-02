/**
 * React Bits <CallChip /> adapted for ConsensusLab's Sharp Modern Tech system.
 *
 * Displays a compact command execution chip with a terminal glyph that rolls
 * into a check or retry icon on completion/failure, a smooth progress wipe
 * calibrated to `expectedMs` (parking at 90% until resolved), a live
 * millisecond counter, and an error shake + retry action.
 *
 * Zero external icon dependencies: uses crisp geometric inline SVGs matching
 * the terminal, check, and retry glyphs.
 */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";

export type CallChipStatus = "idle" | "running" | "done" | "error";

export interface CallChipProps {
  icon?: "terminal" | ReactNode;
  name?: string;
  argument?: string;
  status?: CallChipStatus;
  /** Increment to restart the wipe and timer when re-entering running directly. */
  runKey?: number | string;
  expectedMs?: number;
  size?: number;
  radius?: number;
  color?: string;
  surfaceColor?: string;
  progressColor?: string;
  progressOpacity?: number;
  doneColor?: string;
  errorColor?: string;
  washOpacity?: number;
  shake?: number;
  showTimer?: boolean;
  onRetry?: () => void;
  className?: string;
  style?: CSSProperties;
}

const HOLD_AT = 0.9;
const SHAKE = [0, -1, 1, -0.66, 0.66, -0.33, 0];
const WORDS: Record<CallChipStatus, string> = {
  running: "running",
  done: "done",
  error: "failed",
  idle: "standby",
};

function fmt(ms: number): string {
  return ms < 10000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

function reduceMotion(): boolean {
  return typeof window !== "undefined"
    ? (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false)
    : false;
}

type GlyphKind = "tool" | "check" | "retry";

function glyphOf(s: CallChipStatus): GlyphKind {
  return s === "done" ? "check" : s === "error" ? "retry" : "tool";
}

function TerminalGlyph({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden
    >
      <polyline points="4 17 10 11 4 5" />
      <line x1="12" y1="19" x2="20" y2="19" />
    </svg>
  );
}

function CheckGlyph({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden
    >
      <polyline points="4.5 12.5 9.5 17.5 19.5 6.5" />
    </svg>
  );
}

function RetryGlyph({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden
    >
      <path d="M20 12a8 8 0 1 1-2.34-5.66L20 8.5" />
      <polyline points="20 3.5 20 8.5 15 8.5" />
    </svg>
  );
}

export default function CallChip({
  icon = "terminal",
  name = "bench",
  argument = "--seeds 3",
  status = "idle",
  runKey = 0,
  expectedMs = 2500,
  size = 34,
  radius = 0,
  color = "currentColor",
  surfaceColor = "var(--surface-solid)",
  progressColor = "currentColor",
  progressOpacity = 0.1,
  doneColor = "var(--green)",
  errorColor = "var(--red)",
  washOpacity = 0.14,
  shake = 6,
  showTimer = true,
  onRetry,
  className = "",
  style,
}: CallChipProps) {
  const rootRef = useRef<HTMLSpanElement>(null);
  const fillRef = useRef<HTMLSpanElement>(null);
  const timerRef = useRef<HTMLSpanElement>(null);
  const mountedRef = useRef(false);
  const fraction = useRef(0);
  const clock = useRef({ ms: 0 });
  const shakeAnim = useRef<Animation | null>(null);
  const statusRef = useRef<CallChipStatus>(status);
  statusRef.current = status;

  const [mounted, setMounted] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [announce, setAnnounce] = useState("");

  const roll = useRef<{ cur: GlyphKind; prev: GlyphKind | null }>({
    cur: glyphOf(status),
    prev: null,
  });
  if (glyphOf(status) !== roll.current.cur) {
    roll.current = { cur: glyphOf(status), prev: roll.current.cur };
  }

  const setFraction = (f: number, instant: boolean) => {
    const fill = fillRef.current;
    if (!fill) return;
    fraction.current = f;
    if (instant) fill.style.transition = "none";
    fill.style.transform = `scaleX(${f})`;
    if (instant) {
      void fill.getBoundingClientRect();
      fill.style.transition = "";
    }
  };

  const apply = (s: CallChipStatus, animate: boolean) => {
    if (s === "running") {
      shakeAnim.current?.cancel();
      setFraction(0, true);
      if (animate && !reduceMotion()) {
        setFraction(HOLD_AT, false);
      } else {
        setFraction(HOLD_AT, true);
      }
    } else if (s === "done") {
      setFraction(1, !animate || reduceMotion());
    } else if (s === "error") {
      const fill = fillRef.current;
      let live = fraction.current;
      if (fill && typeof DOMMatrix !== "undefined") {
        const tf = getComputedStyle(fill).transform;
        if (tf && tf !== "none") {
          live = new DOMMatrix(tf).a;
        }
      }
      setFraction(Math.min(1, Math.max(0, live)), true);
      if (animate && shake > 0 && !reduceMotion() && rootRef.current?.animate) {
        shakeAnim.current = rootRef.current.animate(
          SHAKE.map((k) => ({
            transform: `translateX(${k * shake}px)`,
            easing: "cubic-bezier(0.77, 0, 0.175, 1)",
          })),
          { duration: 450, composite: "add" },
        );
      }
    } else {
      shakeAnim.current?.cancel();
      setFraction(0, true);
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    setMounted(true);
    apply(statusRef.current, statusRef.current === "running");
    return () => {
      mountedRef.current = false;
      shakeAnim.current?.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    if (mountedRef.current) apply(status, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, runKey]);

  useEffect(() => {
    const write = (ms: number) => {
      clock.current.ms = ms;
      if (timerRef.current) timerRef.current.textContent = fmt(ms);
    };
    if (status !== "running") {
      if ((status === "idle" || !clock.current.ms) && timerRef.current) {
        timerRef.current.textContent = "—";
      }
      return undefined;
    }
    const startedAt = performance.now();
    write(0);
    if (reduceMotion()) {
      const id = window.setInterval(() => write(performance.now() - startedAt), 100);
      return () => {
        window.clearInterval(id);
        write(performance.now() - startedAt);
      };
    }
    let raf = 0;
    const tick = () => {
      write(performance.now() - startedAt);
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => {
      cancelAnimationFrame(raf);
      write(performance.now() - startedAt);
    };
  }, [status, runKey]);

  useEffect(() => {
    const ms = showTimer && clock.current.ms ? Math.round(clock.current.ms) : 0;
    const when =
      status === "done" && ms
        ? ` in ${ms} ms`
        : status === "error" && ms
          ? ` after ${ms} ms`
          : "";
    setAnnounce(`${name} ${argument}, ${WORDS[status]}${when}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, runKey]);

  const font = Math.max(12.5, Math.round(size * 0.38));
  const iconSize = Math.round(font + 2);
  const retryable = status === "error" && typeof onRetry === "function";
  const glyphState = (g: GlyphKind) =>
    g === roll.current.cur ? "in" : g === roll.current.prev ? "out" : undefined;

  const handleKeyDown = (e: KeyboardEvent<HTMLSpanElement>) => {
    if (!retryable) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onRetry();
    }
  };

  const cssVars = {
    "--cc-size": `${size}px`,
    "--cc-font": `${font}px`,
    "--cc-icon": `${iconSize}px`,
    "--cc-pad": `${Math.round(size * 0.35)}px`,
    "--cc-gap": `${Math.round(font * 0.55)}px`,
    "--cc-radius": `${radius}px`,
    "--cc-color": color,
    "--cc-surface": surfaceColor,
    "--cc-progress": progressColor,
    "--cc-progress-pct": `${progressOpacity * 100}%`,
    "--cc-done": doneColor,
    "--cc-error": errorColor,
    "--cc-wash-pct": `${washOpacity * 100}%`,
    "--cc-expected": `${expectedMs}ms`,
    ...style,
  } as CSSProperties;

  return (
    <span
      ref={rootRef}
      role={retryable ? "button" : "status"}
      tabIndex={retryable ? 0 : undefined}
      aria-busy={status === "running" || undefined}
      aria-label={retryable ? `Retry ${name} ${argument}` : undefined}
      title={retryable ? "Click to retry" : `${name} ${argument}`}
      data-status={status}
      data-mounted={mounted ? "" : undefined}
      data-pressed={pressed ? "" : undefined}
      data-retryable={retryable ? "" : undefined}
      className={`call-chip${className ? ` ${className}` : ""}`}
      style={cssVars}
      onClick={retryable ? onRetry : undefined}
      onKeyDown={handleKeyDown}
      onPointerDown={retryable ? () => setPressed(true) : undefined}
      onPointerUp={retryable ? () => setPressed(false) : undefined}
      onPointerLeave={retryable ? () => setPressed(false) : undefined}
    >
      <span ref={fillRef} className="call-chip-fill" aria-hidden />
      <span className="call-chip-glyph" aria-hidden>
        <span className="call-chip-g call-chip-g--tool" data-state={glyphState("tool")}>
          {icon === "terminal" ? <TerminalGlyph size={iconSize} /> : icon}
        </span>
        <span className="call-chip-g call-chip-g--check" data-state={glyphState("check")}>
          <CheckGlyph size={iconSize} />
        </span>
        <span className="call-chip-g call-chip-g--retry" data-state={glyphState("retry")}>
          <RetryGlyph size={iconSize} />
        </span>
      </span>
      <span className="call-chip-name">{name}</span>
      {argument && <span className="call-chip-arg">{argument}</span>}
      {showTimer && (
        <span ref={timerRef} className="call-chip-timer">
          —
        </span>
      )}
      <span className="sr" aria-live="polite">
        {announce}
      </span>
    </span>
  );
}
