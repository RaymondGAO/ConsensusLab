/**
 * True per-character vector StrokeText with left-to-right wipe fill:
 *   - Measures exact glyph x-positions on an offscreen canvas so letterSpacing
 *     (-4px at 128px scale) and the upright red square block align precisely.
 *   - Traces every character's outline with `stagger` (default 0.05s) over
 *     `drawDuration` (default 1.6s) using power2.out easing.
 *   - After `fillDelay` (default 0.2s), smoothly wipes the solid fill from
 *     left to right (`wipeFrom="left"`).
 *   - Supports `hoverRedraw` to replay cleanly on hover.
 */
import { useEffect, useId, useMemo, useState, type CSSProperties } from "react";

interface Props {
  size?: "hero" | "nav";
  strokeColor?: string;
  strokeWidth?: number;
  drawDuration?: number;
  fillDelay?: number;
  stagger?: number;
  fontSize?: number;
  fontWeight?: number;
  letterSpacing?: number;
  hoverRedraw?: boolean;
  className?: string;
}

interface PositionedItem {
  kind: "char" | "dot";
  char: string;
  x: number;
  width: number;
  index: number;
}

function measureWordmarkLayout(
  fontSize: number,
  fontWeight: number,
  letterSpacing: number,
): { items: PositionedItem[]; totalWidth: number; baselineY: number; viewBoxH: number; dotSize: number } {
  const leftWord = "Consensus";
  const rightWord = "Lab";
  const font = `${fontWeight} ${fontSize}px "Geist", -apple-system, BlinkMacSystemFont, system-ui, sans-serif`;

  let ctx: CanvasRenderingContext2D | null = null;
  if (typeof document !== "undefined") {
    const c = document.createElement("canvas");
    ctx = c.getContext("2d");
    if (ctx) ctx.font = font;
  }

  const measureChar = (ch: string) => {
    if (!ctx) return fontSize * 0.58;
    return ctx.measureText(ch).width;
  };

  const items: PositionedItem[] = [];
  let cursor = 12;
  let idx = 0;

  for (let i = 0; i < leftWord.length; i++) {
    const ch = leftWord[i];
    const w = measureChar(ch);
    items.push({ kind: "char", char: ch, x: cursor, width: w, index: idx++ });
    cursor += w + (i < leftWord.length - 1 ? letterSpacing : 0);
  }

  const dotSize = Math.round(fontSize * 0.19);
  const gapBeforeDot = Math.max(4, fontSize * 0.055);
  const gapAfterDot = Math.max(5, fontSize * 0.07);
  cursor += gapBeforeDot;
  items.push({ kind: "dot", char: "■", x: cursor, width: dotSize, index: idx++ });
  cursor += dotSize + gapAfterDot;

  for (let i = 0; i < rightWord.length; i++) {
    const ch = rightWord[i];
    const w = measureChar(ch);
    items.push({ kind: "char", char: ch, x: cursor, width: w, index: idx++ });
    cursor += w + (i < rightWord.length - 1 ? letterSpacing : 0);
  }

  const totalWidth = Math.ceil(cursor + 14);
  const baselineY = Math.round(fontSize * 0.88);
  const viewBoxH = Math.round(fontSize * 1.14);

  return { items, totalWidth, baselineY, viewBoxH, dotSize };
}

export function StrokeText({
  size = "hero",
  strokeColor = "#A78BFA",
  strokeWidth = 1.4,
  drawDuration = 1.6,
  fillDelay = 0.2,
  stagger = 0.05,
  fontSize = 128,
  fontWeight = 800,
  letterSpacing = -4,
  hoverRedraw = true,
  className = "",
}: Props) {
  const clipId = useId();
  const [runKey, setRunKey] = useState(0);
  const [reduced, setReduced] = useState(false);
  const [fontsEpoch, setFontsEpoch] = useState(0);

  useEffect(() => {
    setReduced(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
    let active = true;
    document.fonts?.ready.then(() => {
      if (active) setFontsEpoch((n) => n + 1);
    });
    return () => {
      active = false;
    };
  }, []);

  const layout = useMemo(
    () => measureWordmarkLayout(fontSize, fontWeight, letterSpacing),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fontSize, fontWeight, letterSpacing, fontsEpoch],
  );

  // Start the left-to-right wipe after the stroke finishes most of its staggered draw + fillDelay.
  const totalDrawSpan = drawDuration + (layout.items.length - 1) * stagger;
  const wipeDelay = Math.max(0.4, totalDrawSpan * 0.56 + fillDelay);
  const dashLen = Math.round(fontSize * 4.8);

  const rootStyle = {
    "--st-stroke": strokeColor,
    "--st-sw": `${strokeWidth}`,
    "--st-draw-dur": `${drawDuration}s`,
    "--st-wipe-delay": `${wipeDelay.toFixed(2)}s`,
    "--st-dash": `${dashLen}`,
    "--st-fs": `${fontSize}px`,
    "--st-fw": `${fontWeight}`,
  } as CSSProperties;

  const handleEnter = () => {
    if (hoverRedraw && !reduced) {
      setRunKey((k) => k + 1);
    }
  };

  return (
    <span
      className={`stroke-wordmark stroke-wordmark--${size} ${reduced ? "is-reduced" : ""} ${className}`.trim()}
      style={rootStyle}
      onMouseEnter={handleEnter}
      aria-label="ConsensusLab"
    >
      <svg
        key={runKey}
        viewBox={`0 0 ${layout.totalWidth} ${layout.viewBoxH}`}
        className="stroke-wordmark-svg"
        role="img"
        aria-hidden
      >
        <defs>
          <clipPath id={clipId}>
            <rect
              x={0}
              y={0}
              width={layout.totalWidth}
              height={layout.viewBoxH}
              className="stroke-wipe-rect"
            />
          </clipPath>
        </defs>

        {/* Layer 1: Staggered per-character vector stroke outlines */}
        <g className="stroke-outline-group">
          {layout.items.map((item) => {
            const delay = `${(item.index * stagger).toFixed(3)}s`;
            if (item.kind === "dot") {
              return (
                <rect
                  key={`o-${item.index}`}
                  x={item.x}
                  y={layout.baselineY - layout.dotSize}
                  width={layout.dotSize}
                  height={layout.dotSize}
                  rx={0}
                  className="stroke-dot stroke-dot--outline"
                  style={{ animationDelay: delay }}
                />
              );
            }
            return (
              <text
                key={`o-${item.index}`}
                x={item.x}
                y={layout.baselineY}
                className="stroke-glyph stroke-glyph--outline"
                style={{ animationDelay: delay }}
              >
                {item.char}
              </text>
            );
          })}
        </g>

        {/* Layer 2: Solid fill wiped smoothly from left to right */}
        <g clipPath={`url(#${clipId})`} className="stroke-fill-group">
          {layout.items.map((item) => {
            if (item.kind === "dot") {
              return (
                <rect
                  key={`f-${item.index}`}
                  x={item.x}
                  y={layout.baselineY - layout.dotSize}
                  width={layout.dotSize}
                  height={layout.dotSize}
                  rx={0}
                  className="stroke-dot stroke-dot--fill"
                />
              );
            }
            return (
              <text
                key={`f-${item.index}`}
                x={item.x}
                y={layout.baselineY}
                className="stroke-glyph stroke-glyph--fill"
              >
                {item.char}
              </text>
            );
          })}
        </g>
      </svg>
      <span className="sr">ConsensusLab</span>
    </span>
  );
}
