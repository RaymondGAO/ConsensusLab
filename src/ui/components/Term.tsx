/**
 * Minimal monochrome controls with macOS-inspired geometry:
 * clean buttons, sliding pill switches, segmented controls, and fine sliders.
 * Native HTML controls underneath for full keyboard and screen-reader support.
 */
import { useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { NumberPopIn } from "./NumberPopIn";

export type TermButtonFeedback = "idle" | "success" | "error";

type TermButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "default" | "primary" | "danger" | "ghost";
  /** Smoothly morph button width when label length changes, with pop-in text for string labels. */
  morphWidth?: boolean;
  /** Semantic operation feedback state (fixed-Hue green for success, red for error). */
  feedback?: TermButtonFeedback;
  /** Horizontal alignment for custom fast tooltip (`title`). */
  tipAlign?: "center" | "left" | "right";
};

export function TermButton({
  variant = "default",
  morphWidth = false,
  feedback = "idle",
  tipAlign = "center",
  className = "",
  style,
  title,
  children,
  ...rest
}: TermButtonProps) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
  const [morphState, setMorphState] = useState<{ width: number | null; ready: boolean }>({
    width: null,
    ready: false,
  });

  useLayoutEffect(() => {
    if (!morphWidth) return;
    const btn = btnRef.current;
    const label = labelRef.current;
    if (!btn || !label) return;

    const measure = () => {
      const labelW = label.getBoundingClientRect().width;
      if (labelW <= 0) return;
      const cs = window.getComputedStyle(btn);
      const chromeW =
        (parseFloat(cs.paddingLeft) || 0) +
        (parseFloat(cs.paddingRight) || 0) +
        (parseFloat(cs.borderLeftWidth) || 0) +
        (parseFloat(cs.borderRightWidth) || 0);
      const minW = parseFloat(cs.minWidth) || 0;
      const nextW = Math.max(minW, Math.ceil(labelW + chromeW));
      setMorphState((prev) => (prev.width === nextW ? prev : { width: nextW, ready: prev.ready }));
    };

    measure();
    const raf = requestAnimationFrame(() => {
      setMorphState((prev) => (prev.ready ? prev : { ...prev, ready: true }));
    });

    if (typeof ResizeObserver === "undefined") {
      return () => cancelAnimationFrame(raf);
    }
    const ro = new ResizeObserver(measure);
    ro.observe(label);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [morphWidth, children]);

  const feedbackClass = feedback === "success" ? "is-success" : feedback === "error" ? "is-error" : "";
  const morphClass = morphWidth ? `is-morphing ${morphState.ready ? "is-morph-ready" : ""}` : "";
  const mergedStyle =
    morphWidth && morphState.width !== null ? { ...style, width: `${morphState.width}px` } : style;
  const content = morphWidth && typeof children === "string" ? <NumberPopIn value={children} /> : children;

  const button = (
    <button
      ref={btnRef}
      {...rest}
      style={mergedStyle}
      className={`tbtn ${variant} ${feedbackClass} ${morphClass} ${className}`.replace(/\s+/g, " ").trim()}
    >
      <span ref={labelRef} className="tbtn-label">
        {content}
      </span>
    </button>
  );

  if (!title) return button;
  const alignCls = tipAlign === "left" ? "t-tip-left" : tipAlign === "right" ? "t-tip-right" : "";
  return (
    <span className={`t-tip-wrap ${alignCls}`.trim()} data-tip={title}>
      {button}
    </span>
  );
}

/** macOS-style sliding switch. */
export function TermToggle(props: {
  label: string;
  labelHint?: string;
  labelTipAlign?: "center" | "left" | "right";
  checked: boolean;
  onChange: (v: boolean) => void;
  tourId?: string;
}) {
  const alignCls =
    props.labelTipAlign === "left"
      ? "t-tip-left"
      : props.labelTipAlign === "right"
        ? "t-tip-right"
        : "";
  return (
    <label className="ttoggle" data-tour={props.tourId}>
      <input
        type="checkbox"
        className="sr"
        checked={props.checked}
        onChange={(e) => props.onChange(e.target.checked)}
      />
      <span className={`tswitch ${props.checked ? "on" : ""}`} aria-hidden>
        <span className="tswitch-knob" />
      </span>
      <span
        className={
          props.labelHint
            ? `ttoggle-label t-tip-host t-tip-label ${alignCls}`.trim()
            : "ttoggle-label"
        }
        data-tip={props.labelHint}
      >
        {props.label}
      </span>
    </label>
  );
}

/** macOS-style segmented control with elastic sliding pill matching Magnetic slider. */
export function TermSelect<T extends string | number>(props: {
  label: string;
  labelHint?: string;
  labelTipAlign?: "center" | "left" | "right";
  options: { value: T; label: string; hint?: string; hintAlign?: "center" | "left" | "right"; danger?: boolean }[];
  value: T;
  onChange: (v: T) => void;
  tourId?: string;
}) {
  const name = useId();
  const optsRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLLabelElement | null)[]>([]);
  const [pill, setPill] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

  const activeIdx = Math.max(
    0,
    props.options.findIndex((o) => o.value === props.value),
  );

  useLayoutEffect(() => {
    const measure = (animate: boolean) => {
      const el = itemRefs.current[activeIdx];
      if (!el) return;
      setPill((prev) => ({
        left: el.offsetLeft,
        width: el.offsetWidth,
        ready: animate ? true : prev.ready,
      }));
    };
    measure(pill.width > 0);
    // Enable spring transition after first paint so the pill never flies in from 0.
    const raf = requestAnimationFrame(() => {
      setPill((prev) => (prev.ready ? prev : { ...prev, ready: true }));
    });
    const opts = optsRef.current;
    if (!opts) return () => cancelAnimationFrame(raf);
    const ro = new ResizeObserver(() => measure(false));
    ro.observe(opts);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [activeIdx, props.options.length]);

  const labelAlignClass =
    props.labelTipAlign === "left" ? "t-tip-left" : props.labelTipAlign === "right" ? "t-tip-right" : "";

  return (
    <fieldset className="tselect" data-tour={props.tourId}>
      <legend
        className={props.labelHint ? `t-tip-host t-tip-label ${labelAlignClass}`.trim() : undefined}
        data-tip={props.labelHint || undefined}
        tabIndex={props.labelHint ? 0 : undefined}
      >
        {props.label}
      </legend>
      <div ref={optsRef} className="tselect-opts">
        {pill.width > 0 && (
          <span
            className={`tselect-pill ${pill.ready ? "ready" : ""}`.trim()}
            style={{
              width: `${pill.width}px`,
              transform: `translateX(${pill.left}px)`,
            }}
            aria-hidden
          />
        )}
        {props.options.map((o, i) => {
          const optAlignClass =
            o.hintAlign === "left" ? "t-tip-left" : o.hintAlign === "right" ? "t-tip-right" : "";
          return (
          <label
            key={String(o.value)}
            ref={(el) => {
              itemRefs.current[i] = el;
            }}
            className={`tselect-opt ${o.danger ? "danger" : ""} ${o.hint ? `t-tip-host ${optAlignClass}` : ""}`.replace(/\s+/g, " ").trim()}
            data-tip={o.hint || undefined}
          >
            <input
              type="radio"
              className="sr"
              name={name}
              checked={o.value === props.value}
              onChange={() => props.onChange(o.value)}
            />
            <span className="tselect-face">{o.label}</span>
          </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Dashed-underline glossary term with fast hover/focus glass tooltip. */
export function TermTip({
  tip,
  align = "left",
  up = false,
  className = "",
  children,
}: {
  tip: string;
  align?: "left" | "center" | "right";
  up?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const alignCls = align === "left" ? "t-tip-left" : align === "right" ? "t-tip-right" : "";
  const dirCls = up ? "t-tip-up" : "";
  return (
    <span
      className={`t-tip-host t-tip-label ${alignCls} ${dirCls} ${className}`.replace(/\s+/g, " ").trim()}
      data-tip={tip}
      tabIndex={0}
    >
      {children}
    </span>
  );
}

/** Section header: numbered index + clean Title Case heading + optional meta. */
export function SectionHead(props: {
  n: string;
  title: string;
  filled?: boolean;
  meta?: ReactNode;
  metaAlign?: "right" | "left";
  right?: ReactNode;
  id?: string;
}) {
  const metaLeft = props.metaAlign === "left";
  return (
    <div className="shead">
      <div className="shead-left">
        <h2 id={props.id}>
          <span className={`shead-badge mono ${props.filled === false ? "hollow" : ""}`} aria-hidden>
            {props.n}
          </span>
          <span>{props.title}</span>
        </h2>
        {metaLeft && props.meta && <span className="shead-meta mono">{props.meta}</span>}
      </div>
      {!metaLeft && props.meta && <span className="shead-meta mono">{props.meta}</span>}
      {props.right && <div className="shead-right">{props.right}</div>}
    </div>
  );
}
