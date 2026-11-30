/**
 * Full-page three.js backdrop, behind all content:
 *  - a point grid displaced by sin(x·k + t)·cos(y·k + t) that bends toward
 *    the pointer (the trigonometry motif)
 *  - a few hollow wireframe squares drifting and turning slowly
 *  - a ring ripple when a block is found; a red pulse on a reorg/reversal
 * Very low contrast so it never competes with the content. Static under
 * prefers-reduced-motion, paused while the tab is hidden, skipped
 * entirely without WebGL.
 */
import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { SimController } from "../sim/controller";

const VERT = /* glsl */ `
  uniform float uTime;
  uniform vec2 uMouse;      // world units
  uniform vec3 uRipple;     // x, y, start time (s)
  uniform float uPx;        // device pixel ratio
  varying float vLift;
  void main() {
    vec3 p = position;
    float k = 0.011;
    float wave = sin(p.x * k + uTime * 0.35) * cos(p.y * k * 1.3 + uTime * 0.27);
    // pull gently toward the pointer
    vec2 d = p.xy - uMouse;
    float pull = exp(-dot(d, d) / 26000.0);
    // crisp high-speed ripple ring sweeping across the grid when a block is mined
    float age = uTime - uRipple.z;
    float ring = 0.0;
    if (age > 0.0 && age < 2.1) {
      float r = age * 720.0;
      float dist = length(p.xy - uRipple.xy);
      ring = exp(-pow((dist - r) / 18.0, 2.0)) * (1.0 - age / 2.1);
    }
    vLift = clamp(abs(wave) * 0.5 + pull * 0.8 + ring * 1.35, 0.0, 1.0);
    p.xy -= d * pull * 0.08;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = (1.5 + vLift * 2.8 + ring * 3.4) * uPx;
  }
`;

const FRAG = /* glsl */ `
  uniform vec3 uInk;
  uniform vec3 uRed;
  uniform float uRedAmt;
  uniform float uAlpha;
  varying float vLift;
  void main() {
    // square points: hard edges, no round sprites
    vec3 c = mix(uInk, uRed, uRedAmt * vLift);
    gl_FragColor = vec4(c, uAlpha * (0.18 + vLift * 0.6));
  }
`;

export function Backdrop({ sim }: { sim: SimController }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canvas = document.createElement("canvas");
    canvas.className = "backdrop";
    ref.current!.appendChild(canvas);
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: "low-power" });
    } catch {
      canvas.remove();
      return;
    }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    renderer.setClearColor(0x000000, 0);
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    renderer.setPixelRatio(dpr);

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(0, 1, 0, -1, -100, 100);

    const css = (n: string, fb: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim() || fb;
    const uniforms = {
      uTime: { value: 0 },
      uMouse: { value: new THREE.Vector2(-9999, -9999) },
      uRipple: { value: new THREE.Vector3(0, 0, -10) },
      uPx: { value: dpr },
      uInk: { value: new THREE.Color(css("--ink", "#0b0b0b")) },
      uRed: { value: new THREE.Color(css("--red", "#e10600")) },
      uRedAmt: { value: 0 },
      uAlpha: { value: 0.78 },
    };
    const material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms,
      transparent: true,
      depthTest: false,
    });

    let points: THREE.Points | null = null;
    const squares: THREE.LineSegments[] = [];
    const squareGeo = new THREE.EdgesGeometry(new THREE.PlaneGeometry(1, 1));
    const squareMat = new THREE.LineBasicMaterial({ color: uniforms.uInk.value, transparent: true, opacity: 0.16 });
    let W = 1;
    let H = 1;

    const build = () => {
      W = window.innerWidth;
      H = window.innerHeight;
      renderer.setSize(W, H, false);
      camera.left = 0;
      camera.right = W;
      camera.top = 0;
      camera.bottom = -H;
      camera.updateProjectionMatrix();
      if (points) {
        points.geometry.dispose();
        scene.remove(points);
      }
      const step = 34;
      const pos: number[] = [];
      for (let y = step / 2; y < H; y += step) for (let x = step / 2; x < W; x += step) pos.push(x, -y, 0);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      points = new THREE.Points(geo, material);
      scene.add(points);

      for (const s of squares) scene.remove(s);
      squares.length = 0;
      const n = W < 700 ? 4 : 8;
      for (let i = 0; i < n; i++) {
        const s = new THREE.LineSegments(squareGeo, squareMat);
        const size = 40 + ((i * 53) % 120);
        s.scale.set(size, size, 1);
        s.position.set(((i * 0.618 + 0.11) % 1) * W, -((i * 0.382 + 0.27) % 1) * H, 0);
        s.userData = { vx: ((i % 3) - 1) * 3.2, vy: (((i + 1) % 3) - 1) * 2.2, spin: (i % 2 ? 1 : -1) * (0.025 + i * 0.005) };
        squares.push(s);
        scene.add(s);
      }
    };
    build();
    window.addEventListener("resize", build);

    const onMove = (e: PointerEvent) => uniforms.uMouse.value.set(e.clientX, -e.clientY);
    window.addEventListener("pointermove", onMove, { passive: true });

    const timer = new THREE.Timer();
    timer.connect(document);
    let lastFx = performance.now();
    let redUntil = 0;

    const frame = () => {
      timer.update();
      const t = timer.getElapsed();
      const dt = Math.min(0.05, timer.getDelta());
      uniforms.uTime.value = reduced ? 0 : t;

      // react to new simulation events
      for (const e of sim.fx) {
        if (!("realT" in e) || e.realT <= lastFx) continue;
        lastFx = e.realT;
        if (e.kind === "found" && !e.secret) {
          uniforms.uRipple.value.set(W * 0.42 + Math.random() * W * 0.2, -H * 0.4, t);
        } else if (e.kind === "reversed" || (e.kind === "reorg" && e.depth >= 2)) {
          uniforms.uRipple.value.set(W / 2, -H / 2, t);
          redUntil = t + 2.2;
        }
      }
      uniforms.uRedAmt.value = t < redUntil ? (redUntil - t) / 2.2 : 0;

      if (!reduced) {
        for (const s of squares) {
          const u = s.userData as { vx: number; vy: number; spin: number };
          s.position.x = (s.position.x + u.vx * dt + W + 200) % (W + 200) - 100;
          s.position.y = -(((-s.position.y + u.vy * dt + H + 200) % (H + 200)) - 100);
          s.rotation.z += u.spin * dt;
        }
      }
      renderer.render(scene, camera);
    };

    if (reduced) {
      frame(); // one static frame
    } else {
      renderer.setAnimationLoop(frame);
    }

    // follow theme changes
    const mo = new MutationObserver(() => {
      uniforms.uInk.value.set(css("--ink", "#0b0b0b"));
      uniforms.uRed.value.set(css("--red", "#e10600"));
      squareMat.color.set(css("--ink", "#0b0b0b"));
      if (reduced) frame();
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    return () => {
      renderer.setAnimationLoop(null);
      timer.dispose();
      mo.disconnect();
      window.removeEventListener("resize", build);
      window.removeEventListener("pointermove", onMove);
      points?.geometry.dispose();
      squareGeo.dispose();
      squareMat.dispose();
      material.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    };
  }, [sim]);

  return <div ref={ref} aria-hidden />;
}
