/**
 * Shared three-layer canvas stack for the PoS and PBFT labs:
 * a 2D background canvas, a WebGL ChainScene host and a 2D top canvas
 * (text + pointer events), all sized to the wrapper's width and a fixed height.
 * Falls back to 2D-only (glRef stays null) when WebGL is unavailable.
 */
import { useEffect, useRef } from "react";
import { readTheme, type Theme } from "../colors";
import { ChainScene } from "../three/ChainScene";

export function useLayeredCanvas(height: number) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null); // top: text + pointer events
  const bgRef = useRef<HTMLCanvasElement>(null); // bottom: bodies, links, cards
  const glHostRef = useRef<HTMLDivElement>(null); // middle: three.js scene
  const glRef = useRef<ChainScene | null>(null);
  const widthRef = useRef(800);
  const themeRef = useRef<Theme | null>(null);

  // Theme: read once and on every data-theme change.
  useEffect(() => {
    const read = () => {
      if (wrapRef.current) themeRef.current = readTheme(wrapRef.current);
    };
    read();
    const mo = new MutationObserver(read);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => mo.disconnect();
  }, []);

  // Layers: a fresh WebGL canvas per mount (a released context can't be reused).
  useEffect(() => {
    const wrap = wrapRef.current;
    const top = canvasRef.current;
    const bgc = bgRef.current;
    const host = glHostRef.current;
    if (!wrap || !top || !bgc || !host) return;
    const glCanvas = document.createElement("canvas");
    glCanvas.className = "layer";
    glCanvas.setAttribute("aria-hidden", "true");
    host.appendChild(glCanvas);
    try {
      glRef.current = new ChainScene(glCanvas);
    } catch {
      glRef.current = null; // no WebGL: the 2D painters draw bodies and cubes instead
      glCanvas.style.display = "none";
    }
    const fit = () => {
      if (!wrap.clientWidth) return;
      const w = Math.max(320, wrap.clientWidth);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      widthRef.current = w;
      for (const c of [top, bgc]) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(height * dpr);
        c.style.width = `${w}px`;
        c.style.height = `${height}px`;
      }
      glCanvas.style.width = `${w}px`;
      glCanvas.style.height = `${height}px`;
      wrap.style.height = `${height}px`;
      glRef.current?.resize(w, height, dpr, w, height);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(wrap);
    return () => {
      ro.disconnect();
      glRef.current?.dispose();
      glRef.current = null;
      glCanvas.remove();
    };
  }, [height]);

  /** 2D contexts scaled to logical px, or null if a layer isn't mounted yet. */
  const contexts = (): { fg: CanvasRenderingContext2D; bg: CanvasRenderingContext2D } | null => {
    const fg = canvasRef.current?.getContext("2d");
    const bg = bgRef.current?.getContext("2d");
    if (!fg || !bg || !canvasRef.current) return null;
    const dpr = canvasRef.current.width / widthRef.current;
    for (const c of [fg, bg]) c.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { fg, bg };
  };

  return { wrapRef, canvasRef, bgRef, glHostRef, glRef, widthRef, themeRef, contexts };
}
