/**
 * Terminal-style controls. Each one is a real native element underneath
 * (button, checkbox, radio group, range) so keyboard and screen readers
 * work as usual; only the look is a terminal.
 */
import { useId, type ButtonHTMLAttributes, type ReactNode } from "react";

type TermButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "default" | "primary" | "danger" | "ghost";
};

export function TermButton({ variant = "default", className = "", children, ...rest }: TermButtonProps) {
  return (
    <button {...rest} className={`tbtn ${variant} ${className}`}>
      <span className="tbtn-label">{children}</span>
    </button>
  );
}

/** `[x] LABEL` checkbox. */
export function TermToggle(props: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  tourId?: string;
}) {
  return (
    <label className="ttoggle" data-tour={props.tourId}>
      <input
        type="checkbox"
        className="sr"
        checked={props.checked}
        onChange={(e) => props.onChange(e.target.checked)}
      />
      <span className="ttoggle-box" aria-hidden>
        [{props.checked ? "x" : " "}]
      </span>
      <span className="ttoggle-label">{props.label}</span>
    </label>
  );
}

/** `> LABEL [▸opt|opt|opt]` radio group; arrow keys move between options. */
export function TermSelect<T extends string | number>(props: {
  label: string;
  options: { value: T; label: string; hint?: string; danger?: boolean }[];
  value: T;
  onChange: (v: T) => void;
  tourId?: string;
}) {
  const name = useId();
  return (
    <fieldset className="tselect" data-tour={props.tourId}>
      <legend>
        <span aria-hidden>&gt; </span>
        {props.label}
      </legend>
      <div className="tselect-opts">
        {props.options.map((o) => (
          <label
            key={String(o.value)}
            className={`tselect-opt ${o.danger ? "danger" : ""}`.trim()}
            title={o.hint}
          >
            <input
              type="radio"
              className="sr"
              name={name}
              checked={o.value === props.value}
              onChange={() => props.onChange(o.value)}
            />
            <span className="tselect-face">
              <span className="caret" aria-hidden>
                {o.value === props.value ? "▸" : " "}
              </span>
              {o.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Range input drawn as a row of cells: ▮▮▮▮▯▯▯▯. */
export function TermMeter(props: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  cells?: number;
  readout: ReactNode;
  onChange: (v: number) => void;
  tourId?: string;
}) {
  const min = props.min ?? 0;
  const max = props.max ?? 100;
  const cells = props.cells ?? 14;
  const on = Math.round(((props.value - min) / (max - min)) * cells);
  return (
    <label className="tmeter" data-tour={props.tourId}>
      <span className="tmeter-label">
        <span aria-hidden>&gt; </span>
        {props.label}
      </span>
      <span className="tmeter-track">
        <span className="tmeter-cells" aria-hidden>
          {Array.from({ length: cells }, (_, i) => (
            <i key={i} className={i < on ? "on" : ""} />
          ))}
        </span>

        <input
          type="range"
          min={min}
          max={max}
          value={props.value}
          onChange={(e) => props.onChange(Number(e.target.value))}
        />
      </span>
      <span className="tmeter-readout mono">{props.readout}</span>
    </label>
  );
}

/** Section header: numbered index + clean Title Case heading + optional meta. */
export function SectionHead(props: {
  n: string;
  title: string;
  filled?: boolean;
  meta?: ReactNode;
  metaAlign?: "right" | "left";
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
    </div>
  );
}
