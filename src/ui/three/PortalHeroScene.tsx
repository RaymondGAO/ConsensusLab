/**
 * Translucent 3D Particle Cube centerpiece (inspired by bricelab.dev):
 *   - ~3,000 soft-glow circular shader particles form the 12 crisp edges,
 *     6 airy translucent surface lattices, and glowing inner core of a 3D cube.
 *   - High transparency with depth-softened alpha so it feels light, luminous,
 *     and architectural in both Light and Dark modes.
 *   - Morphs smoothly across modes ("idle" | "pow" | "pos" | "pbft" | "eval")
 *     and responds to `charge` (0..1) by tightening particles, accelerating spin,
 *     and radiating outward when `burst` triggers.
 */
import { useEffect, useRef } from "react";
import * as THREE from "three";

export type PortalMode = "idle" | "pow" | "pos" | "pbft" | "eval";

interface Props {
  mode: PortalMode;
  charge?: number;
  burst?: boolean;
  className?: string;
}

const VERT = /* glsl */ `
  attribute float aScale;
  attribute float aMix;
  attribute float aAlpha;
  uniform float uPx;
  uniform float uCharge;
  varying float vMix;
  varying float vAlpha;
  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPos;
    float depth = clamp(6.5 / max(1.5, -mvPos.z), 0.55, 1.6);
    gl_PointSize = aScale * (1.0 + uCharge * 0.35) * depth * uPx;
    vMix = aMix;
    vAlpha = aAlpha * clamp(depth * 0.85, 0.35, 1.0);
  }
`;

const FRAG = /* glsl */ `
  uniform vec3 uBase;
  uniform vec3 uAccent;
  uniform float uOpacity;
  varying float vMix;
  varying float vAlpha;
  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;
    // Soft luminous radial falloff (BriceLab atmospheric particle feel)
    float soft = pow(1.0 - d * 2.0, 1.65);
    vec3 col = mix(uBase, uAccent, vMix);
    gl_FragColor = vec4(col, soft * vAlpha * uOpacity);
  }
`;

function buildCubePoints(count: number, half: number): {
  pos: Float32Array;
  scale: Float32Array;
  mix: Float32Array;
  alpha: Float32Array;
} {
  const pos = new Float32Array(count * 3);
  const scale = new Float32Array(count);
  const mix = new Float32Array(count);
  const alpha = new Float32Array(count);

  const edges: [number, number, number, number, number, number][] = [
    [-1, -1, -1, 1, -1, -1],
    [-1, 1, -1, 1, 1, -1],
    [-1, -1, 1, 1, -1, 1],
    [-1, 1, 1, 1, 1, 1],
    [-1, -1, -1, -1, 1, -1],
    [1, -1, -1, 1, 1, -1],
    [-1, -1, 1, -1, 1, 1],
    [1, -1, 1, 1, 1, 1],
    [-1, -1, -1, -1, -1, 1],
    [1, -1, -1, 1, -1, 1],
    [-1, 1, -1, -1, 1, 1],
    [1, 1, -1, 1, 1, 1],
  ];

  for (let i = 0; i < count; i++) {
    const r = i / count;
    let x = 0;
    let y = 0;
    let z = 0;
    let sc = 2.4;
    let mx = 0.25;
    let al = 0.55;

    if (r < 0.42) {
      // 12 crisp luminous edges
      const e = edges[i % 12];
      const t = Math.random();
      const jitter = 0.028;
      x = (e[0] + (e[3] - e[0]) * t) * half + (Math.random() - 0.5) * jitter;
      y = (e[1] + (e[4] - e[1]) * t) * half + (Math.random() - 0.5) * jitter;
      z = (e[2] + (e[5] - e[2]) * t) * half + (Math.random() - 0.5) * jitter;
      sc = 2.6 + Math.random() * 1.9;
      mx = 0.45 + Math.random() * 0.45;
      al = 0.58 + Math.random() * 0.3;
    } else if (r < 0.78) {
      // 6 airy translucent surface lattices
      const face = i % 6;
      const u = (Math.random() * 2 - 1) * half;
      const v = (Math.random() * 2 - 1) * half;
      if (face === 0) { x = half; y = u; z = v; }
      else if (face === 1) { x = -half; y = u; z = v; }
      else if (face === 2) { y = half; x = u; z = v; }
      else if (face === 3) { y = -half; x = u; z = v; }
      else if (face === 4) { z = half; x = u; y = v; }
      else { z = -half; x = u; y = v; }
      sc = 1.9 + Math.random() * 1.4;
      mx = 0.15 + Math.random() * 0.35;
      al = 0.22 + Math.random() * 0.24;
    } else if (r < 0.90) {
      // Glowing inner core sub-cube
      const inner = half * 0.36;
      x = (Math.random() * 2 - 1) * inner;
      y = (Math.random() * 2 - 1) * inner;
      z = (Math.random() * 2 - 1) * inner;
      sc = 2.8 + Math.random() * 2.0;
      mx = 0.85 + Math.random() * 0.15;
      al = 0.48 + Math.random() * 0.32;
    } else {
      // Soft atmospheric halo particles drifting around the cube
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const rad = half * (1.45 + Math.random() * 1.15);
      x = rad * Math.sin(phi) * Math.cos(theta);
      y = rad * Math.sin(phi) * Math.sin(theta);
      z = rad * Math.cos(phi);
      sc = 1.6 + Math.random() * 1.6;
      mx = 0.3 + Math.random() * 0.5;
      al = 0.16 + Math.random() * 0.22;
    }

    pos[i * 3] = x;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = z;
    scale[i] = sc;
    mix[i] = mx;
    alpha[i] = al;
  }

  return { pos, scale, mix, alpha };
}

/** Compute target 3D point cloud for each hover mode so particles morph smoothly! */
function buildTargetCloud(count: number, mode: PortalMode, base: Float32Array, half: number): Float32Array {
  if (mode === "idle") return base;
  const out = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    const bx = base[i * 3];
    const by = base[i * 3 + 1];
    const bz = base[i * 3 + 2];
    let x = bx;
    let y = by;
    let z = bz;

    if (mode === "pow") {
      // Main cube slightly left + competing secret fork cube rising upper-right
      if (i % 3 === 0) {
        x = bx * 0.48 + half * 1.15;
        y = by * 0.48 + half * 0.65;
        z = bz * 0.48 - 0.25;
      } else {
        x = bx * 0.86 - half * 0.32;
        y = by * 0.86 - half * 0.12;
        z = bz * 0.86;
      }
    } else if (mode === "pos") {
      // Validator orbital ring around a compact checkpoint cube
      if (i % 2 === 0) {
        const ang = (i / count) * Math.PI * 24;
        const rad = half * 1.48 + ((i % 17) / 17 - 0.5) * 0.22;
        x = Math.cos(ang) * rad;
        y = ((i % 11) / 11 - 0.5) * 0.18;
        z = Math.sin(ang) * rad;
      } else {
        x = bx * 0.62;
        y = by * 0.62;
        z = bz * 0.62;
      }
    } else if (mode === "pbft") {
      // 4 replica sub-cubes in a symmetric 3D constellation
      const quad = i % 4;
      const ox = quad % 2 === 0 ? -half * 0.82 : half * 0.82;
      const oy = quad < 2 ? half * 0.65 : -half * 0.65;
      const oz = quad === 0 || quad === 3 ? 0.35 : -0.35;
      x = bx * 0.38 + ox;
      y = by * 0.38 + oy;
      z = bz * 0.38 + oz;
    } else if (mode === "eval") {
      // 3 comparative vertical particle pillars
      const col = i % 3;
      const heights = [0.65, 1.0, 1.35];
      const ox = (col - 1) * half * 0.92;
      x = bx * 0.26 + ox;
      y = (by * 0.5 + half * 0.5) * heights[col] - half * 0.62;
      z = bz * 0.26;
    }

    out[i * 3] = x;
    out[i * 3 + 1] = y;
    out[i * 3 + 2] = z;
  }
  return out;
}

export function PortalHeroScene({ mode, charge = 0, burst = false, className = "" }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const modeRef = useRef<PortalMode>(mode);
  const chargeRef = useRef(charge);
  const burstRef = useRef(burst);
  modeRef.current = mode;
  chargeRef.current = charge;
  burstRef.current = burst;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const canvas = document.createElement("canvas");
    canvas.className = "portal-gl-canvas";
    host.appendChild(canvas);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
    } catch {
      canvas.remove();
      return;
    }

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(dpr);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
    camera.position.set(0, 0.12, 5.4);

    const COUNT = 3000;
    const HALF = 1.05;
    const base = buildCubePoints(COUNT, HALF);
    const targets: Record<PortalMode, Float32Array> = {
      idle: base.pos,
      pow: buildTargetCloud(COUNT, "pow", base.pos, HALF),
      pos: buildTargetCloud(COUNT, "pos", base.pos, HALF),
      pbft: buildTargetCloud(COUNT, "pbft", base.pos, HALF),
      eval: buildTargetCloud(COUNT, "eval", base.pos, HALF),
    };

    const currentPos = new Float32Array(base.pos);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(currentPos, 3));
    geo.setAttribute("aScale", new THREE.BufferAttribute(base.scale, 1));
    geo.setAttribute("aMix", new THREE.BufferAttribute(base.mix, 1));
    geo.setAttribute("aAlpha", new THREE.BufferAttribute(base.alpha, 1));

    const uniforms = {
      uPx: { value: dpr },
      uCharge: { value: 0 },
      uBase: { value: new THREE.Color(0xd8d8e6) },
      uAccent: { value: new THREE.Color(0xa78bfa) },
      uOpacity: { value: 0.72 },
    };

    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    const cloud = new THREE.Points(geo, mat);
    const root = new THREE.Group();
    root.add(cloud);
    scene.add(root);

    // Subtle hairline wireframe inside the particle cube for crisp architectural depth
    const edgeGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(HALF * 2, HALF * 2, HALF * 2));
    const edgeMat = new THREE.LineBasicMaterial({ color: 0xa78bfa, transparent: true, opacity: 0.16 });
    const wire = new THREE.LineSegments(edgeGeo, edgeMat);
    cloud.add(wire);

    const syncTheme = () => {
      const dark = document.documentElement.dataset.theme === "dark";
      uniforms.uBase.value.set(dark ? 0xe5e5f2 : 0x3a3a46);
      uniforms.uOpacity.value = dark ? 0.76 : 0.62;
      edgeMat.opacity = dark ? 0.18 : 0.14;
    };
    syncTheme();
    const mo = new MutationObserver(syncTheme);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    const resize = () => {
      const w = Math.max(1, host.clientWidth);
      const h = Math.max(1, host.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    const pointer = { tx: 0, ty: 0, x: 0, y: 0 };
    const onMove = (e: PointerEvent) => {
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      pointer.tx = nx * 0.42;
      pointer.ty = ny * 0.32;
    };
    window.addEventListener("pointermove", onMove, { passive: true });

    const accentTarget = new THREE.Color(0xa78bfa);
    let burstAmt = 0;
    const timer = new THREE.Timer();
    timer.connect(document);

    const renderFrame = () => {
      timer.update();
      const dt = Math.min(0.05, timer.getDelta());
      const t = timer.getElapsed();
      const m = modeRef.current;
      const ch = chargeRef.current;

      const damp = 1 - Math.exp(-dt * 5.2);
      pointer.x += (pointer.tx - pointer.x) * damp;
      pointer.y += (pointer.ty - pointer.y) * damp;
      uniforms.uCharge.value = ch;

      if (burstRef.current) {
        burstAmt = Math.min(1, burstAmt + dt * 2.4);
      } else {
        burstAmt = Math.max(0, burstAmt - dt * 3);
      }

      // Harmonious accent tint per hover mode (violet default, red PoW, green PoS, indigo PBFT, silver Eval)
      if (m === "pow") accentTarget.set(0xff453a);
      else if (m === "pos") accentTarget.set(0x30d158);
      else if (m === "pbft") accentTarget.set(0x7c6cff);
      else if (m === "eval") accentTarget.set(0xa78bfa);
      else accentTarget.set(ch > 0.05 ? 0x5227ff : 0xa78bfa);

      uniforms.uAccent.value.lerp(accentTarget, damp);
      edgeMat.color.lerp(accentTarget, damp);
      wire.visible = m === "idle" && burstAmt < 0.15;

      // Smoothly morph particle coordinates toward active target + charge pull / burst bloom
      const tgt = targets[m];
      const pull = 1 - ch * 0.24 + burstAmt * 2.6;
      const posAttr = geo.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < COUNT; i++) {
        const i3 = i * 3;
        const breathe = reduced ? 1 : 1 + Math.sin(t * 1.15 + i * 0.017) * 0.025;
        const tx = tgt[i3] * pull * breathe;
        const ty = tgt[i3 + 1] * pull * breathe;
        const tz = tgt[i3 + 2] * pull * breathe;
        currentPos[i3] += (tx - currentPos[i3]) * damp;
        currentPos[i3 + 1] += (ty - currentPos[i3 + 1]) * damp;
        currentPos[i3 + 2] += (tz - currentPos[i3 + 2]) * damp;
      }
      posAttr.needsUpdate = true;

      if (!reduced) {
        const spin = 1 + ch * 4.2;
        cloud.rotation.y += dt * 0.28 * spin;
        cloud.rotation.x = 0.34 + Math.sin(t * 0.42) * 0.14;
      }

      root.rotation.y = pointer.x;
      root.rotation.x = pointer.y;

      renderer.render(scene, camera);
    };

    if (reduced) {
      renderFrame();
    } else {
      renderer.setAnimationLoop(renderFrame);
    }

    return () => {
      renderer.setAnimationLoop(null);
      timer.dispose();
      mo.disconnect();
      ro.disconnect();
      window.removeEventListener("pointermove", onMove);
      geo.dispose();
      mat.dispose();
      edgeGeo.dispose();
      edgeMat.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    };
  }, []);

  return <div ref={hostRef} className={`portal-gl-host ${className}`.trim()} aria-hidden />;
}
