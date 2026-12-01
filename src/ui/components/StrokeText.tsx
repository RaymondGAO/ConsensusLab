/**
 * Vector stroke-draw + left-to-right wipe fill typography for "Consensus■Lab".
 * Zero external dependencies: renders crisp SVG outlined glyphs that trace
 * themselves via stroke-dashoffset, then wipe-fill from left to right while
 * lighting up the upright red square block between "Consensus" and "Lab".
 */
import { useEffect, useId, useState, type CSSProperties } from "react";

interface Props {
  /** Large hero size (px) or compact header size. */
  size?: "hero" | "nav";
  strokeWidth?: number;
  drawDuration?: number;
  fillDelay?: number;
  hoverRedraw?: boolean;
  className?: string;
}

export function StrokeText({
  size = "hero",
  strokeWidth = 1.4,
  drawDuration = 1.45,
  fillDelay = 0.25,
  hoverRedraw = false,
  className = "",
}: Props) {
  const clipId = useId();
  const [runKey, setRunKey] = useState(0);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    setReduced(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
  }, []);

  const isHero = size === "hero";
  const vbW = 620;
  const vbH = 92;

  const style = {
    "--st-draw-dur": `${drawDuration}s`,
    "--st-fill-delay": `${drawDuration * 0.55 + fillDelay}s`,
    "--st-sw": `${strokeWidth}`,
  } as CSSProperties;

  const handleEnter = () => {
    if (hoverRedraw && !reduced) {
      setRunKey((k) => k + 1);
    }
  };

  return (
    <span
      className={`stroke-wordmark stroke-wordmark--${size} ${reduced ? "is-reduced" : ""} ${className}`.trim()}
      style={style}
      onMouseEnter={handleEnter}
      aria-label="ConsensusLab"
    >
      <svg
        key={runKey}
        viewBox={`0 0 ${vbW} ${vbH}`}
        className="stroke-wordmark-svg"
        role="img"
        aria-hidden
      >
        <defs>
          <clipPath id={clipId}>
            <rect
              x={0}
              y={0}
              width={vbW}
              height={vbH}
              className="stroke-wipe-rect"
            />
          </clipPath>
        </defs>

        {/* Layer 1: animated vector stroke outline */}
        <g className="stroke-outline-group">
          <text
            x={14}
            y={72}
            className="stroke-glyph stroke-glyph--outline"
            textAnchor="start"
          >
            Consensus
          </text>
          <rect
            x={426}
            y={57}
            width={15}
            height={15}
            rx={1.5}
            className="stroke-dot stroke-dot--outline"
          />
          <text
            x={452}
            y={72}
            className="stroke-glyph stroke-glyph--outline"
            textAnchor="start"
          >
            Lab
          </text>
        </g>

        {/* Layer 2: crisp solid fill wiped smoothly from left to right */}
        <g clipPath={`url(#${clipId})`} className="stroke-fill-group">
          <text
            x={14}
            y={72}
            className="stroke-glyph stroke-glyph--fill"
            textAnchor="start"
          >
            Consensus
          </text>
          <rect
            x={426}
            y={57}
            width={15}
            height={15}
            rx={1.5}
            className="stroke-dot stroke-dot--fill"
          />
          <text
            x={452}
            y={72}
            className="stroke-glyph stroke-glyph--fill"
            textAnchor="start"
          >
            Lab
          </text>
        </g>
      </svg>
      {isHero && <span className="sr">ConsensusLab</span>}
    </span>
  );
}
