/**
 * High-density Interactive 3D Particle Cube centerpiece (14,000 particles):
 *   - Forms crisp luminous edges, 6 airy translucent surface lattices, a glowing
 *     inner core, and a compact orbital halo with radial-falloff GLSL point sprites.
 *   - Localized tactile cursor physics: projects pointer rays into local space for
 *     focused magnetic repulsion (repRadius = 0.58) so only nearby particles part
 *     while preserving silhouette clarity.
 *   - Supports `fullscreen` persistent-stage mode with smooth Gate <-> Portal flight
 *     during `flightActive` and strict 0ms hard anchor locking once settled so scrolling
 *     produces zero lag and zero overlap with surrounding cards.
 *   - Distinct, bounded 3D particle morph silhouettes for pow / pos / pbft / eval.
 */
import { useEffect, useRef } from "react";
import * as THREE from "three";

export type PortalMode = "idle" | "pow" | "pos" | "pbft" | "eval";

interface Props {
  mode: PortalMode;
  charge?: number;
  pulse?: number;
  assembled?: boolean;
  fullscreen?: boolean;
  stageKind?: "gate" | "portal";
  anchorEl?: HTMLElement | null;
  flightActive?: boolean;
  fading?: boolean;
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
    float depth = clamp(6.6 / max(1.6, -mvPos.z), 0.58, 1.58);
    gl_PointSize = aScale * (1.0 + uCharge * 0.28) * depth * uPx;
    vMix = aMix;
    vAlpha = aAlpha * clamp(depth * 0.9, 0.36, 1.0);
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
    float soft = pow(1.0 - d * 2.0, 1.5);
    vec3 col = mix(uBase, uAccent, vMix);
    gl_FragColor = vec4(col, soft * vAlpha * uOpacity);
  }
`;

function buildCubePoints(count: number, half: number): {
  pos: Float32Array;
  exploded: Float32Array;
  scale: Float32Array;
  mix: Float32Array;
  alpha: Float32Array;
} {
  const pos = new Float32Array(count * 3);
  const exploded = new Float32Array(count * 3);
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
    let sc = 2.15;
    let mx = 0.28;
    let al = 0.52;

    if (r < 0.40) {
      // 12 crisp luminous edges
      const e = edges[i % 12];
      const t = Math.random();
      const jitter = 0.03;
      x = (e[0] + (e[3] - e[0]) * t) * half + (Math.random() - 0.5) * jitter;
      y = (e[1] + (e[4] - e[1]) * t) * half + (Math.random() - 0.5) * jitter;
      z = (e[2] + (e[5] - e[2]) * t) * half + (Math.random() - 0.5) * jitter;
      sc = 2.2 + Math.random() * 1.45;
      mx = 0.55 + Math.random() * 0.42;
      al = 0.60 + Math.random() * 0.30;
    } else if (r < 0.82) {
      // 6 airy translucent surface lattices
      const face = i % 6;
      let u: number;
      let v: number;
      if (i % 3 === 0) {
        const steps = 14;
        const gx = Math.floor(Math.random() * steps) / (steps - 1);
        const gy = Math.floor(Math.random() * steps) / (steps - 1);
        u = (gx * 2 - 1) * half * 0.96 + (Math.random() - 0.5) * 0.024;
        v = (gy * 2 - 1) * half * 0.96 + (Math.random() - 0.5) * 0.024;
      } else {
        u = (Math.random() * 2 - 1) * half;
        v = (Math.random() * 2 - 1) * half;
      }
      if (face === 0) { x = half; y = u; z = v; }
      else if (face === 1) { x = -half; y = u; z = v; }
      else if (face === 2) { y = half; x = u; z = v; }
      else if (face === 3) { y = -half; x = u; z = v; }
      else if (face === 4) { z = half; x = u; y = v; }
      else { z = -half; x = u; y = v; }
      sc = 1.7 + Math.random() * 1.2;
      mx = 0.22 + Math.random() * 0.42;
      al = 0.26 + Math.random() * 0.25;
    } else if (r < 0.94) {
      // Glowing inner core sub-cube
      const inner = half * 0.38;
      x = (Math.random() * 2 - 1) * inner;
      y = (Math.random() * 2 - 1) * inner;
      z = (Math.random() * 2 - 1) * inner;
      sc = 2.35 + Math.random() * 1.65;
      mx = 0.84 + Math.random() * 0.16;
      al = 0.48 + Math.random() * 0.32;
    } else {
      // Compact atmospheric halo
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const rad = half * (1.12 + Math.random() * 0.26);
      x = rad * Math.sin(phi) * Math.cos(theta);
      y = rad * Math.sin(phi) * Math.sin(theta);
      z = rad * Math.cos(phi);
      sc = 1.45 + Math.random() * 1.2;
      mx = 0.35 + Math.random() * 0.45;
      al = 0.16 + Math.random() * 0.18;
    }

    pos[i * 3] = x;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = z;

    // Swirled cosmic nebula positions for cold-load assembly
    const angle = Math.atan2(z, x) + 1.4 + Math.random() * 0.9;
    const expand = 2.3 + Math.random() * 2.4;
    const flatR = Math.hypot(x, z) * expand + 0.75;
    exploded[i * 3] = Math.cos(angle) * flatR;
    exploded[i * 3 + 1] = y * expand + (Math.random() - 0.5) * 1.3;
    exploded[i * 3 + 2] = Math.sin(angle) * flatR;

    scale[i] = sc;
    mix[i] = mx;
    alpha[i] = al;
  }

  return { pos, exploded, scale, mix, alpha };
}

/** Deterministic pseudo-random in [0, 1) for clean, repeatable morph geometry. */
function hash01(seed: number): number {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Distinct, iconic 3D particle silhouettes for each hovered protocol module.
 * All extents remain strictly within [-1.08*half, +1.08*half] so every shape
 * stays complete, legible, and centered inside the Portal stage.
 */
function buildTargetCloud(count: number, mode: PortalMode, base: Float32Array, half: number): Float32Array {
  if (mode === "idle") return base;
  const out = new Float32Array(count * 3);

  // Precomputed geometries for PBFT tetrahedron & PoW forking chain
  const powBlocks: [number, number, number, number][] = [
    // Main canonical chain (4 blocks)
    [-0.84, -0.32, 0.0, 0.18],
    [-0.30, -0.32, 0.0, 0.18],
    [0.24, -0.32, 0.0, 0.18],
    [0.78, -0.32, 0.0, 0.18],
    // Competing secret attacker fork (3 blocks overtaking upper-right)
    [0.08, 0.14, 0.16, 0.17],
    [0.52, 0.44, 0.24, 0.17],
    [0.94, 0.56, 0.28, 0.17],
  ];
  const powLinks: [number, number][] = [
    [0, 1],
    [1, 2],
    [2, 3],
    [1, 4],
    [4, 5],
    [5, 6],
  ];

  // Regular tetrahedron vertices scaled neatly inside 0.86 * half
  const tetR = half * 0.86;
  const pbftVerts: [number, number, number][] = [
    [0, tetR, 0],
    [tetR * 0.9428, -tetR * 0.3333, 0],
    [-tetR * 0.4714, -tetR * 0.3333, tetR * 0.8165],
    [-tetR * 0.4714, -tetR * 0.3333, -tetR * 0.8165],
  ];
  const pbftEdges: [number, number][] = [
    [0, 1],
    [0, 2],
    [0, 3],
    [1, 2],
    [1, 3],
    [2, 3],
  ];

  // 3D tri-axis evaluation prism vertices (120 degrees apart)
  const evalAngles = [Math.PI * 0.5, Math.PI * 0.5 + (Math.PI * 2) / 3, Math.PI * 0.5 + (Math.PI * 4) / 3];
  const evalRad = half * 0.72;
  const evalHeights = [half * 0.58, half * 0.92, half * 1.24];
  const evalBaseY = -half * 0.56;

  for (let i = 0; i < count; i++) {
    const r = i / count;
    const bx = base[i * 3];
    const by = base[i * 3 + 1];
    const bz = base[i * 3 + 2];
    const u1 = hash01(i * 1.7 + 1);
    const u2 = hash01(i * 2.3 + 7);
    const u3 = hash01(i * 3.1 + 13);

    let x = bx;
    let y = by;
    let z = bz;

    if (mode === "pow") {
      // 01 PoW: Horizontal canonical chain + rising competing secret fork
      if (r < 0.78) {
        const b = powBlocks[i % powBlocks.length];
        const s = b[3];
        x = b[0] * half + bx * s;
        y = b[1] * half + by * s;
        z = b[2] * half + bz * s;
      } else {
        const [aIdx, bIdx] = powLinks[i % powLinks.length];
        const a = powBlocks[aIdx];
        const b = powBlocks[bIdx];
        const t = u1;
        const j = 0.032;
        x = (a[0] + (b[0] - a[0]) * t) * half + (u2 - 0.5) * j;
        y = (a[1] + (b[1] - a[1]) * t) * half + (u3 - 0.5) * j;
        z = (a[2] + (b[2] - a[2]) * t) * half + (hash01(i * 4.3) - 0.5) * j;
      }
    } else if (mode === "pos") {
      // 02 PoS: Finalized octahedral checkpoint core + twin tilted validator staking rings
      if (r < 0.34) {
        // Central octahedral crystal (|x| + |y| + |z| = coreR)
        const coreR = half * 0.44;
        const sx = u1 < 0.5 ? -1 : 1;
        const sy = u2 < 0.5 ? -1 : 1;
        const sz = u3 < 0.5 ? -1 : 1;
        let a = hash01(i * 5.1);
        let b = hash01(i * 6.7);
        if (a + b > 1) {
          a = 1 - a;
          b = 1 - b;
        }
        const c = 1 - a - b;
        const shell = 0.86 + hash01(i * 7.9) * 0.14;
        x = sx * a * coreR * shell;
        y = sy * b * coreR * shell;
        z = sz * c * coreR * shell;
      } else if (r < 0.84) {
        // Two intersecting tilted staking rings
        const ring = i % 2;
        const ang = u1 * Math.PI * 2;
        const rad = half * (ring === 0 ? 0.94 : 0.82) + (u2 - 0.5) * 0.07;
        const rx = Math.cos(ang) * rad;
        const ry = (u3 - 0.5) * 0.05;
        const rz = Math.sin(ang) * rad;
        const tilt = ring === 0 ? 0.54 : -0.62;
        const ct = Math.cos(tilt);
        const st = Math.sin(tilt);
        if (ring === 0) {
          x = rx;
          y = ry * ct - rz * st;
          z = ry * st + rz * ct;
        } else {
          x = rx * ct - ry * st;
          y = rx * st + ry * ct;
          z = rz;
        }
      } else {
        // 6 validator node clusters seated on the outer staking ring
        const node = i % 6;
        const ang = (node / 6) * Math.PI * 2;
        const rad = half * 0.94;
        const nx = Math.cos(ang) * rad;
        const nz = Math.sin(ang) * rad;
        const ct = Math.cos(0.54);
        const st = Math.sin(0.54);
        const cx = nx;
        const cy = -nz * st;
        const cz = nz * ct;
        const theta = u1 * Math.PI * 2;
        const phi = Math.acos(2 * u2 - 1);
        const nr = half * 0.11 * Math.cbrt(u3);
        x = cx + nr * Math.sin(phi) * Math.cos(theta);
        y = cy + nr * Math.sin(phi) * Math.sin(theta);
        z = cz + nr * Math.cos(phi);
      }
    } else if (mode === "pbft") {
      // 03 PBFT: 4-replica Byzantine tetrahedron with 6 all-to-all broadcast edges
      if (r < 0.58) {
        const v = pbftVerts[i % 4];
        const theta = u1 * Math.PI * 2;
        const phi = Math.acos(2 * u2 - 1);
        const shell = u3 < 0.72 ? 1 : Math.cbrt(u3);
        const sr = half * 0.24 * shell;
        x = v[0] + sr * Math.sin(phi) * Math.cos(theta);
        y = v[1] + sr * Math.sin(phi) * Math.sin(theta);
        z = v[2] + sr * Math.cos(phi);
      } else {
        const [aIdx, bIdx] = pbftEdges[i % 6];
        const a = pbftVerts[aIdx];
        const b = pbftVerts[bIdx];
        const t = u1;
        const spread = 0.032;
        x = a[0] + (b[0] - a[0]) * t + (u2 - 0.5) * spread;
        y = a[1] + (b[1] - a[1]) * t + (u3 - 0.5) * spread;
        z = a[2] + (b[2] - a[2]) * t + (hash01(i * 4.9) - 0.5) * spread;
      }
    } else if (mode === "eval") {
      // 04 Evaluation: 3D tri-axis radar base ring + 3 radial comparative pillars + peak triangle
      if (r < 0.56) {
        const col = i % 3;
        const ang = evalAngles[col];
        const cx = Math.cos(ang) * evalRad * 0.78;
        const cz = Math.sin(ang) * evalRad * 0.78;
        const h = evalHeights[col];
        x = cx + bx * 0.19;
        y = evalBaseY + (by / (half * 2) + 0.5) * h;
        z = cz + bz * 0.19;
      } else if (r < 0.80) {
        // Horizontal calibration base ring
        const ang = u1 * Math.PI * 2;
        const rad = half * 0.92 + (u2 - 0.5) * 0.045;
        x = Math.cos(ang) * rad;
        y = evalBaseY + (u3 - 0.5) * 0.03;
        z = Math.sin(ang) * rad;
      } else {
        // Upper triangular radar contour linking the 3 pillar peaks
        const seg = i % 3;
        const nextSeg = (seg + 1) % 3;
        const ax = Math.cos(evalAngles[seg]) * evalRad * 0.78;
        const az = Math.sin(evalAngles[seg]) * evalRad * 0.78;
        const ay = evalBaseY + evalHeights[seg];
        const cx = Math.cos(evalAngles[nextSeg]) * evalRad * 0.78;
        const cz = Math.sin(evalAngles[nextSeg]) * evalRad * 0.78;
        const cy = evalBaseY + evalHeights[nextSeg];
        const t = u1;
        x = ax + (cx - ax) * t + (u2 - 0.5) * 0.025;
        y = ay + (cy - ay) * t + (u3 - 0.5) * 0.025;
        z = az + (cz - az) * t + (hash01(i * 5.7) - 0.5) * 0.025;
      }
    }

    out[i * 3] = x;
    out[i * 3 + 1] = y;
    out[i * 3 + 2] = z;
  }
  return out;
}

export function PortalHeroScene({
  mode,
  charge = 0,
  pulse = 0,
  assembled = true,
  fullscreen = false,
  stageKind = "gate",
  anchorEl = null,
  flightActive = false,
  fading = false,
  className = "",
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const modeRef = useRef<PortalMode>(mode);
  const chargeRef = useRef(charge);
  const assembledRef = useRef(assembled);
  const stageKindRef = useRef(stageKind);
  const anchorRef = useRef<HTMLElement | null>(anchorEl);
  const flightRef = useRef(flightActive);

  modeRef.current = mode;
  chargeRef.current = charge;
  assembledRef.current = assembled;
  stageKindRef.current = stageKind;
  anchorRef.current = anchorEl;
  flightRef.current = flightActive;

  const lastPulseIdRef = useRef(pulse);
  const pulseEnergyRef = useRef(0);
  if (pulse !== lastPulseIdRef.current) {
    lastPulseIdRef.current = pulse;
    pulseEnergyRef.current = 1;
  }

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const canvas = document.createElement("canvas");
    canvas.className = "portal-gl-canvas";
    host.appendChild(canvas);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: "high-performance",
      });
    } catch {
      canvas.remove();
      return;
    }

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(dpr);

    const scene = new THREE.Scene();
    const CAM_Z = 5.6;
    const FOV = 35;
    const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
    camera.position.set(0, 0, CAM_Z);

    const COUNT = 14000;
    const HALF = 0.96;
    const base = buildCubePoints(COUNT, HALF);
    const targets: Record<PortalMode, Float32Array> = {
      idle: base.pos,
      pow: buildTargetCloud(COUNT, "pow", base.pos, HALF),
      pos: buildTargetCloud(COUNT, "pos", base.pos, HALF),
      pbft: buildTargetCloud(COUNT, "pbft", base.pos, HALF),
      eval: buildTargetCloud(COUNT, "eval", base.pos, HALF),
    };

    const currentPos = new Float32Array(assembledRef.current ? base.pos : base.exploded);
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
      uOpacity: { value: 0.74 },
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

    // Subtle hairline inner wireframe for crisp architectural edge definition
    const edgeGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(HALF * 2, HALF * 2, HALF * 2));
    const edgeMat = new THREE.LineBasicMaterial({ color: 0xa78bfa, transparent: true, opacity: 0.16 });
    const wire = new THREE.LineSegments(edgeGeo, edgeMat);
    cloud.add(wire);

    let isDark = document.documentElement.dataset.theme === "dark";
    const syncTheme = () => {
      isDark = document.documentElement.dataset.theme === "dark";
      uniforms.uBase.value.set(isDark ? 0xe6e6f4 : 0x3b3b48);
      uniforms.uOpacity.value = isDark ? 0.80 : 0.68;
      edgeMat.opacity = isDark ? 0.20 : 0.15;
    };
    syncTheme();
    const mo = new MutationObserver(syncTheme);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    let viewW = 1;
    let viewH = 1;
    const resize = () => {
      viewW = Math.max(1, host.clientWidth);
      viewH = Math.max(1, host.clientHeight);
      camera.aspect = viewW / viewH;
      camera.updateProjectionMatrix();
      renderer.setSize(viewW, viewH, false);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    // Pointer tracking for 3D tilt parallax & focused local magnetic repulsion
    const pointer = {
      clientX: -9999,
      clientY: -9999,
      active: false,
      tx: 0,
      ty: 0,
      x: 0,
      y: 0,
    };
    const onMove = (e: PointerEvent) => {
      pointer.clientX = e.clientX;
      pointer.clientY = e.clientY;
      pointer.active = true;
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      pointer.tx = nx * 0.44;
      pointer.ty = ny * 0.32;
    };
    const onLeave = () => {
      pointer.active = false;
      pointer.tx = 0;
      pointer.ty = 0;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerleave", onLeave);

    const raycaster = new THREE.Raycaster();
    const ndcVec = new THREE.Vector2();
    const hitPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    const worldHit = new THREE.Vector3();
    const localHit = new THREE.Vector3();
    const accentTarget = new THREE.Color(0xa78bfa);

    let assemblyT = assembledRef.current ? 1 : 0;
    let anchorInitialized = false;
    const timer = new THREE.Timer();
    timer.connect(document);

    const renderFrame = () => {
      timer.update();
      const dt = Math.min(0.05, timer.getDelta());
      const t = timer.getElapsed();
      const m = modeRef.current;
      const ch = chargeRef.current;

      const damp = 1 - Math.exp(-dt * 6.8);
      pointer.x += (pointer.tx - pointer.x) * damp;
      pointer.y += (pointer.ty - pointer.y) * damp;
      uniforms.uCharge.value = ch;

      const targetAsm = assembledRef.current ? 1 : 0;
      if (targetAsm === 0) {
        assemblyT = 0;
      } else {
        assemblyT += (1 - assemblyT) * (1 - Math.exp(-dt * 4.4));
        if (assemblyT > 0.996) assemblyT = 1;
      }

      if (pulseEnergyRef.current > 0.001) {
        pulseEnergyRef.current *= Math.exp(-dt * 3.8);
      } else {
        pulseEnergyRef.current = 0;
      }
      const pulseBoost = pulseEnergyRef.current;

      // Live anchor tracking: smooth glide ONLY during Gate <-> Portal flight;
      // strict 0ms hard lock once settled so scrolling never lags or overlaps cards.
      if (fullscreen) {
        const anchor = anchorRef.current;
        const visH = 2 * Math.tan(THREE.MathUtils.degToRad(FOV * 0.5)) * CAM_Z;
        const visW = visH * (viewW / viewH);
        let tgtX = 0;
        let tgtY = 0;
        let tgtScale = 0.92;

        if (anchor) {
          const rect = anchor.getBoundingClientRect();
          if (rect.width > 10 && rect.height > 10) {
            const isPortal = stageKindRef.current === "portal";
            const boxPx = Math.min(rect.width, rect.height);
            const worldBox = (boxPx / viewH) * visH;
            tgtScale = isPortal
              ? Math.max(0.40, Math.min(1.08, worldBox / 3.22))
              : Math.max(0.38, Math.min(1.16, worldBox / 3.16));

            const centerX = rect.left + rect.width * 0.5;
            const centerY = rect.top + rect.height * 0.5;

            const cx = (centerX / viewW) * 2 - 1;
            const cy = -((centerY / viewH) * 2 - 1);
            tgtX = cx * (visW * 0.5);
            tgtY = cy * (visH * 0.5);
          }
        }

        if (!anchorInitialized || !flightRef.current) {
          root.position.set(tgtX, tgtY, 0);
          root.scale.setScalar(tgtScale);
          anchorInitialized = true;
        } else {
          const posDamp = 1 - Math.exp(-dt * 5.2);
          root.position.x += (tgtX - root.position.x) * posDamp;
          root.position.y += (tgtY - root.position.y) * posDamp;
          const s = root.scale.x + (tgtScale - root.scale.x) * posDamp;
          root.scale.setScalar(s);
        }
      }

      // Module accent colors: Violet default/Eval, Red PoW, Green PoS, Cyan-Teal PBFT
      if (m === "pow") accentTarget.set(0xe10600);
      else if (m === "pos") accentTarget.set(isDark ? 0x40916c : 0x2d6a4f);
      else if (m === "pbft") accentTarget.set(isDark ? 0x22d3ee : 0x0e7490);
      else if (m === "eval") accentTarget.set(0xa78bfa);
      else accentTarget.set(ch > 0.05 ? 0x5227ff : 0xa78bfa);

      uniforms.uAccent.value.lerp(accentTarget, damp);
      edgeMat.color.lerp(accentTarget, damp);
      wire.visible = m === "idle" && assemblyT > 0.82 && pulseBoost < 0.35;

      if (!reduced) {
        const spin = 1 + ch * 3.8 + pulseBoost * 2.2;
        cloud.rotation.y += dt * 0.26 * spin;
        cloud.rotation.x = 0.34 + Math.sin(t * 0.42) * 0.13;
      }
      root.rotation.y = pointer.x;
      root.rotation.x = pointer.y;
      root.updateMatrixWorld(true);

      // Compute cursor interaction point in cloud's local coordinate space
      let hasCursor = false;
      if (pointer.active && !reduced && assemblyT > 0.7) {
        const hostRect = host.getBoundingClientRect();
        const lx = ((pointer.clientX - hostRect.left) / Math.max(1, hostRect.width)) * 2 - 1;
        const ly = -(((pointer.clientY - hostRect.top) / Math.max(1, hostRect.height)) * 2 - 1);
        if (lx >= -1.08 && lx <= 1.08 && ly >= -1.08 && ly <= 1.08) {
          ndcVec.set(lx, ly);
          raycaster.setFromCamera(ndcVec, camera);
          hitPlane.constant = -root.position.z;
          if (raycaster.ray.intersectPlane(hitPlane, worldHit)) {
            localHit.copy(worldHit);
            cloud.worldToLocal(localHit);
            if (localHit.lengthSq() < 3.6) {
              hasCursor = true;
            }
          }
        }
      }

      const tgt = targets[m];
      const exp = base.exploded;
      const pull = 1 - ch * 0.22 + pulseBoost * 0.24;
      const morphDamp = 1 - Math.exp(-dt * (assemblyT < 0.99 ? 5.0 : 8.5));
      const repRadius = 0.58;
      const repRadiusSq = repRadius * repRadius;
      const lhx = localHit.x;
      const lhy = localHit.y;
      const lhz = localHit.z;

      const posAttr = geo.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < COUNT; i++) {
        const i3 = i * 3;
        const breathe = reduced ? 1 : 1 + Math.sin(t * 1.15 + i * 0.013) * 0.018;
        const bx = tgt[i3] * pull * breathe;
        const by = tgt[i3 + 1] * pull * breathe;
        const bz = tgt[i3 + 2] * pull * breathe;

        let tx = exp[i3] + (bx - exp[i3]) * assemblyT;
        let ty = exp[i3 + 1] + (by - exp[i3 + 1]) * assemblyT;
        let tz = exp[i3 + 2] + (bz - exp[i3 + 2]) * assemblyT;

        if (hasCursor) {
          const dx = tx - lhx;
          const dy = ty - lhy;
          const dz = tz - lhz;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < repRadiusSq && d2 > 0.0001) {
            const d = Math.sqrt(d2);
            const falloff = 1 - d / repRadius;
            const force = falloff * falloff * 0.60;
            const inv = 1 / d;
            tx += dx * inv * force - dy * inv * force * 0.24;
            ty += dy * inv * force + dx * inv * force * 0.24;
            tz += dz * inv * force * 0.78;
          }
        }

        currentPos[i3] += (tx - currentPos[i3]) * morphDamp;
        currentPos[i3 + 1] += (ty - currentPos[i3 + 1]) * morphDamp;
        currentPos[i3 + 2] += (tz - currentPos[i3 + 2]) * morphDamp;
      }
      posAttr.needsUpdate = true;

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
      window.removeEventListener("pointerleave", onLeave);
      geo.dispose();
      mat.dispose();
      edgeGeo.dispose();
      edgeMat.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    };
  }, [fullscreen]);

  return (
    <div
      ref={hostRef}
      className={`portal-gl-host ${fullscreen ? "portal-gl-host--fixed" : ""} ${fading ? "is-fading" : ""} ${className}`.trim()}
      aria-hidden
    />
  );
}
