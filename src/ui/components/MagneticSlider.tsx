/**
 * "Magnetic slider" from transitions.dev adapted for discrete stops:
 *   - Click on track/stop: smoothly glides with overshoot spring (.is-snapping)
 *     from the previous stop to the clicked stop.
 *   - Drag (>= 3px): switches to .is-grabbed (zero transitions) so thumb &
 *     clip-path fill track the pointer 1:1, then snaps magnetically on release.
 *   - First stop (.is-min): collapses the fill cleanly so no rounded cap peeks
 *     out to the left of the thumb.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { NumberPopIn } from "./NumberPopIn";

interface Props {
  label: string;
  stops: { value: number; label: string }[];
  unit?: string;
  valueIndex: number;
  onChange: (index: number) => void;
  tourId?: string;
}

const THUMB_PX = 20;
const INSET_PX = 3;
const DRAG_THRESHOLD_PX = 3;

export function MagneticSlider({ label, stops, unit, valueIndex, onChange, tourId }: Props) {
  const sliderRef = useRef<HTMLDivElement>(null);
  const [trackW, setTrackW] = useState(116);
  const [grabbed, setGrabbed] = useState(false);
  const [snapping, setSnapping] = useState(false);
  const [dragP, setDragP] = useState<number | null>(null);
  const pointerDownRef = useRef<{ active: boolean; startX: number; dragging: boolean }>({
    active: false,
    startX: 0,
    dragging: false,
  });
  const snapTimer = useRef<number | null>(null);

  const maxIdx = Math.max(1, stops.length - 1);
  const committedP = Math.max(0, Math.min(1, valueIndex / maxIdx));
  const activeP = dragP ?? committedP;

  useLayoutEffect(() => {
    const el = sliderRef.current;
    if (!el) return;
    const measure = () => {
      if (el.clientWidth > 0) setTrackW(el.clientWidth);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    return () => {
      if (snapTimer.current !== null) window.clearTimeout(snapTimer.current);
    };
  }, []);

  const triggerSnap = useCallback(() => {
    setSnapping(true);
    if (snapTimer.current !== null) window.clearTimeout(snapTimer.current);
    snapTimer.current = window.setTimeout(() => setSnapping(false), 460);
  }, []);

  const pointerToP = useCallback((clientX: number) => {
    const el = sliderRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const travel = Math.max(1, rect.width - THUMB_PX - INSET_PX * 2);
    const localX = clientX - rect.left - INSET_PX - THUMB_PX / 2;
    return Math.max(0, Math.min(1, localX / travel));
  }, []);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointerDownRef.current = { active: true, startX: e.clientX, dragging: false };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = pointerDownRef.current;
    if (!st.active) return;
    if (!st.dragging && Math.abs(e.clientX - st.startX) >= DRAG_THRESHOLD_PX) {
      st.dragging = true;
      if (snapTimer.current !== null) window.clearTimeout(snapTimer.current);
      setSnapping(false);
      setGrabbed(true);
    }
    if (st.dragging) {
      setDragP(pointerToP(e.clientX));
    }
  };

  const finishPointer = (clientX?: number) => {
    const st = pointerDownRef.current;
    if (!st.active) return;
    const wasDragging = st.dragging;
    pointerDownRef.current = { active: false, startX: 0, dragging: false };

    const finalP = clientX !== undefined ? pointerToP(clientX) : (dragP ?? committedP);
    const nearest = Math.max(0, Math.min(maxIdx, Math.round(finalP * maxIdx)));

    if (wasDragging) {
      setGrabbed(false);
      setDragP(null);
    }
    triggerSnap();
    if (nearest !== valueIndex) onChange(nearest);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    let next = valueIndex;
    if (e.key === "ArrowLeft" || e.key === "ArrowDown") next = Math.max(0, valueIndex - 1);
    else if (e.key === "ArrowRight" || e.key === "ArrowUp") next = Math.min(maxIdx, valueIndex + 1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = maxIdx;
    else return;
    e.preventDefault();
    if (next !== valueIndex) {
      triggerSnap();
      onChange(next);
    }
  };

  const travel = Math.max(0, trackW - THUMB_PX - INSET_PX * 2);
  const xPx = activeP * travel;
  const thumbCenter = INSET_PX + THUMB_PX / 2 + xPx;
  const cutPct = trackW > 0 ? Math.max(0, Math.min(100, ((trackW - thumbCenter) / trackW) * 100)) : 50;
  const isMin = activeP <= 0.001;

  const stopCenters = stops.map((_, i) => INSET_PX + THUMB_PX / 2 + (i / maxIdx) * travel);
  const previewIdx = Math.max(0, Math.min(maxIdx, Math.round(activeP * maxIdx)));
  const activeStop = stops[previewIdx];

  return (
    <div className="tmeter tmeter-magnetic" data-tour={tourId}>
      <span className="tmeter-label">{label}</span>
      <div
        ref={sliderRef}
        className={`t-mslider ${grabbed ? "is-grabbed" : ""} ${snapping ? "is-snapping" : ""} ${isMin ? "is-min" : ""}`.trim()}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={maxIdx}
        aria-valuenow={valueIndex}
        aria-valuetext={`${stops[valueIndex]?.label}${unit ? ` ${unit}` : ""}`}
        style={
          {
            "--x": `${xPx.toFixed(2)}px`,
            "--cut": `${cutPct.toFixed(2)}%`,
          } as CSSProperties
        }
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => finishPointer(e.clientX)}
        onPointerCancel={() => finishPointer()}
        onKeyDown={onKeyDown}
      >
        <div className="t-mslider-track">
          <span className="t-mslider-dots" aria-hidden>
            {stopCenters.map((cx, i) => (
              <i key={i} className="t-mslider-dot" style={{ left: `${cx}px` }} />
            ))}
          </span>
          <span className="t-mslider-fill" aria-hidden />
          <span className="t-mslider-dots t-mslider-dots--on" aria-hidden>
            {stopCenters.map((cx, i) => (
              <i key={i} className="t-mslider-dot" style={{ left: `${cx}px` }} />
            ))}
          </span>
        </div>
        <span className="t-mslider-thumb" aria-hidden />
      </div>
      <span className="tmeter-readout mono">
        <NumberPopIn value={activeStop?.label ?? ""} />
        {unit && <span className="tmeter-unit">{unit}</span>}
      </span>
    </div>
  );
}
