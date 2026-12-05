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
      // Tight atmospheric halo so the idle cube leaves clean top/bottom breathing room
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const rad = half * (1.04 + Math.random() * 0.14);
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
 * Enlarged, uniform-density 3D particle silhouettes for each hovered module.
 * Uses coprime index permutation so bright/medium/soft particle attributes mix
 * evenly across every feature, plus strict length- and area-proportional sampling
 * so every block, ring, edge, and pillar surface has balanced visual density
 * while staying cleanly inside the Portal stage without overlapping neighbors.
 */
function buildTargetCloud(count: number, mode: PortalMode, base: Float32Array, half: number): Float32Array {
  if (mode === "idle") return base;
  const out = new Float32Array(count * 3);

  // 12 crisp edges of a unit cube/prism
  const unitEdges: [number, number, number, number, number, number][] = [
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

  // 01 PoW: Bold 3-block main chain + 2-block upper secret fork (clean architectural cubes)
  const powBlocks: [number, number, number, number][] = [
    [-1.12, -0.50, 0.0, 0.34],
    [-0.10, -0.50, 0.0, 0.34],
    [0.92, -0.50, 0.0, 0.34],
    [0.34, 0.50, 0.12, 0.33],
    [1.30, 0.50, 0.16, 0.33],
  ];
  const powLinks: [number, number][] = [
    [0, 1],
    [1, 2],
    [1, 3],
    [3, 4],
  ];
  const powLinkLens = powLinks.map(([a, b]) =>
    Math.hypot(
      powBlocks[b][0] - powBlocks[a][0],
      powBlocks[b][1] - powBlocks[a][1],
      powBlocks[b][2] - powBlocks[a][2],
    ),
  );
  const powLinkTotal = powLinkLens.reduce((s, v) => s + v, 0);

  // 03 PBFT: Enlarged 4-replica Byzantine tetrahedron + 6 dense all-to-all beams
  const tetR = half * 1.06;
  const pbftVerts: [number, number, number][] = [
    [0, tetR * 0.88, 0],
    [tetR * 1.04, -tetR * 0.38, 0],
    [-tetR * 0.56, -tetR * 0.38, tetR * 0.86],
    [-tetR * 0.56, -tetR * 0.38, -tetR * 0.86],
  ];
  const pbftEdges: [number, number][] = [
    [0, 1],
    [0, 2],
    [0, 3],
    [1, 2],
    [1, 3],
    [2, 3],
  ];

  // 04 Eval: 3 enlarged architectural pillars with exact length/area-weighted uniform density
  const evalColsX = [-1.08 * half, 0, 1.08 * half];
  const evalHeights = [0.72 * half, 1.30 * half, 1.88 * half];
  const evalBaseY = -0.94 * half;
  const evalPw = 0.30 * half;
  const evalPd = 0.30 * half;
  const evalW = evalPw * 2;
  const evalD = evalPd * 2;
  // Exact total edge length & surface area per pillar for 100% uniform particle density
  const evalEdgeTotals = evalHeights.map((h) => 4 * h + 4 * evalW + 4 * evalD);
  const evalEdgeSum = evalEdgeTotals.reduce((s, v) => s + v, 0);
  const evalFaceTotals = evalHeights.map((h) => 2 * (evalW * h) + 2 * (evalD * h) + 2 * (evalW * evalD));
  const evalFaceSum = evalFaceTotals.reduce((s, v) => s + v, 0);

  for (let i = 0; i < count; i++) {
    // Coprime permutation mixes particle brightness/size evenly across all sub-shapes
    const perm = (i * 7919) % count;
    const r = perm / count;
    const u1 = hash01(i * 1.7 + 1);
    const u2 = hash01(i * 2.3 + 7);
    const u3 = hash01(i * 3.1 + 13);
    const u4 = hash01(i * 4.7 + 19);

    let x = base[i * 3];
    let y = base[i * 3 + 1];
    let z = base[i * 3 + 2];

    if (mode === "pow") {
      // 01 PoW: Bold 3+2 forking chain with crisp 12-edge + 6-face architectural cubes
      if (r < 0.84) {
        const b = powBlocks[perm % powBlocks.length];
        const bh = b[3] * half;
        const cx = b[0] * half;
        const cy = b[1] * half;
        const cz = b[2] * half;
        if (u4 < 0.48) {
          const e = unitEdges[Math.floor(perm / powBlocks.length) % 12];
          const j = 0.016;
          x = cx + (e[0] + (e[3] - e[0]) * u1) * bh + (u2 - 0.5) * j;
          y = cy + (e[1] + (e[4] - e[1]) * u1) * bh + (u3 - 0.5) * j;
          z = cz + (e[2] + (e[5] - e[2]) * u1) * bh + (hash01(i * 5.9) - 0.5) * j;
        } else {
          const face = Math.floor(perm / powBlocks.length) % 6;
          const u = (u1 * 2 - 1) * bh;
          const v = (u2 * 2 - 1) * bh;
          if (face === 0) { x = cx + bh; y = cy + u; z = cz + v; }
          else if (face === 1) { x = cx - bh; y = cy + u; z = cz + v; }
          else if (face === 2) { y = cy + bh; x = cx + u; z = cz + v; }
          else if (face === 3) { y = cy - bh; x = cx + u; z = cz + v; }
          else if (face === 4) { z = cz + bh; x = cx + u; y = cy + v; }
          else { z = cz - bh; x = cx + u; y = cy + v; }
        }
      } else {
        // Length-weighted connecting bridges so every link has identical linear density
        let pick = u4 * powLinkTotal;
        let linkIdx = 0;
        for (let k = 0; k < powLinkLens.length; k++) {
          pick -= powLinkLens[k];
          if (pick <= 0) {
            linkIdx = k;
            break;
          }
        }
        const [aIdx, bIdx] = powLinks[linkIdx];
        const a = powBlocks[aIdx];
        const b = powBlocks[bIdx];
        const j = 0.044;
        x = (a[0] + (b[0] - a[0]) * u1) * half + (u2 - 0.5) * j;
        y = (a[1] + (b[1] - a[1]) * u1) * half + (u3 - 0.5) * j;
        z = (a[2] + (b[2] - a[2]) * u1) * half + (hash01(i * 4.3) - 0.5) * j;
      }
    } else if (mode === "pos") {
      // 02 PoS: Enlarged twin tilted staking rings (circumference-weighted) + airy hollow cube + 6 nodes
      const rOuter = half * 1.14;
      const rInner = half * 1.00;
      const outerFrac = rOuter / (rOuter + rInner);
      if (r < 0.28) {
        const coreH = half * 0.46;
        if (r < 0.21) {
          const e = unitEdges[perm % 12];
          const j = 0.02;
          x = (e[0] + (e[3] - e[0]) * u1) * coreH + (u2 - 0.5) * j;
          y = (e[1] + (e[4] - e[1]) * u1) * coreH + (u3 - 0.5) * j;
          z = (e[2] + (e[5] - e[2]) * u1) * coreH + (hash01(i * 4.1) - 0.5) * j;
        } else {
          const face = perm % 6;
          const u = (u1 * 2 - 1) * coreH;
          const v = (u2 * 2 - 1) * coreH;
          if (face === 0) { x = coreH; y = u; z = v; }
          else if (face === 1) { x = -coreH; y = u; z = v; }
          else if (face === 2) { y = coreH; x = u; z = v; }
          else if (face === 3) { y = -coreH; x = u; z = v; }
          else if (face === 4) { z = coreH; x = u; y = v; }
          else { z = -coreH; x = u; y = v; }
        }
      } else if (r < 0.85) {
        const isOuter = u4 < outerFrac;
        const ang = u1 * Math.PI * 2;
        const rad = (isOuter ? rOuter : rInner) + (u2 - 0.5) * 0.075;
        const rx = Math.cos(ang) * rad;
        const ry = (u3 - 0.5) * 0.042;
        const rz = Math.sin(ang) * rad;
        const tilt = isOuter ? 0.56 : -0.68;
        const ct = Math.cos(tilt);
        const st = Math.sin(tilt);
        if (isOuter) {
          x = rx;
          y = ry * ct - rz * st;
          z = ry * st + rz * ct;
        } else {
          x = rx * ct - ry * st;
          y = rx * st + ry * ct;
          z = rz;
        }
      } else {
        const node = perm % 6;
        const ang = (node / 6) * Math.PI * 2;
        const nx = Math.cos(ang) * rOuter;
        const nz = Math.sin(ang) * rOuter;
        const ct = Math.cos(0.56);
        const st = Math.sin(0.56);
        const cx = nx;
        const cy = -nz * st;
        const cz = nz * ct;
        const theta = u1 * Math.PI * 2;
        const phi = Math.acos(2 * u2 - 1);
        const nr = half * 0.13 * Math.cbrt(u3);
        x = cx + nr * Math.sin(phi) * Math.cos(theta);
        y = cy + nr * Math.sin(phi) * Math.sin(theta);
        z = cz + nr * Math.cos(phi);
      }
    } else if (mode === "pbft") {
      // 03 PBFT: Enlarged 4-replica Byzantine tetrahedron with 6 uniform-density broadcast beams
      if (r < 0.56) {
        const v = pbftVerts[perm % 4];
        const theta = u1 * Math.PI * 2;
        const phi = Math.acos(2 * u2 - 1);
        const shell = u3 < 0.72 ? 1 : Math.cbrt(u3);
        const sr = half * 0.28 * shell;
        x = v[0] + sr * Math.sin(phi) * Math.cos(theta);
        y = v[1] + sr * Math.sin(phi) * Math.sin(theta);
        z = v[2] + sr * Math.cos(phi);
      } else {
        const [aIdx, bIdx] = pbftEdges[perm % 6];
        const a = pbftVerts[aIdx];
        const b = pbftVerts[bIdx];
        const spread = 0.036;
        x = a[0] + (b[0] - a[0]) * u1 + (u2 - 0.5) * spread;
        y = a[1] + (b[1] - a[1]) * u1 + (u3 - 0.5) * spread;
        z = a[2] + (b[2] - a[2]) * u1 + (hash01(i * 4.9) - 0.5) * spread;
      }
    } else if (mode === "eval") {
      // 04 Evaluation: 3 enlarged architectural pillars with exact length/area-proportional density
      if (r < 0.46) {
        // Length-weighted pillar selection & edge selection
        let pickCol = u4 * evalEdgeSum;
        let col = 0;
        for (let k = 0; k < 3; k++) {
          pickCol -= evalEdgeTotals[k];
          if (pickCol <= 0) {
            col = k;
            break;
          }
        }
        const cx = evalColsX[col];
        const h = evalHeights[col];
        let pickEdge = hash01(i * 6.1 + 3) * evalEdgeTotals[col];
        let edgeIdx = 0;
        for (let k = 0; k < 12; k++) {
          const elen = k < 4 ? evalW : k < 8 ? h : evalD;
          pickEdge -= elen;
          if (pickEdge <= 0) {
            edgeIdx = k;
            break;
          }
        }
        const e = unitEdges[edgeIdx];
        const j = 0.016;
        const ex = (e[0] + (e[3] - e[0]) * u1) * evalPw;
        const ey = ((e[1] + (e[4] - e[1]) * u1) * 0.5 + 0.5) * h;
        const ez = (e[2] + (e[5] - e[2]) * u1) * evalPd;
        x = cx + ex + (u2 - 0.5) * j;
        y = evalBaseY + ey + (u3 - 0.5) * j;
        z = ez + (hash01(i * 5.3) - 0.5) * j;
      } else if (r < 0.93) {
        // Area-weighted pillar selection & face selection so short/tall pillars have identical density
        let pickCol = u4 * evalFaceSum;
        let col = 0;
        for (let k = 0; k < 3; k++) {
          pickCol -= evalFaceTotals[k];
          if (pickCol <= 0) {
            col = k;
            break;
          }
        }
        const cx = evalColsX[col];
        const h = evalHeights[col];
        const sideW = evalW * h;
        const sideD = evalD * h;
        const capA = evalW * evalD;
        let pickFace = hash01(i * 6.7 + 5) * evalFaceTotals[col];
        let face = 0;
        const faceAreas = [sideD, sideD, sideW, sideW, capA, capA];
        for (let k = 0; k < 6; k++) {
          pickFace -= faceAreas[k];
          if (pickFace <= 0) {
            face = k;
            break;
          }
        }
        let lx = (u1 * 2 - 1) * evalPw;
        let ly = u2 * h;
        let lz = (u3 * 2 - 1) * evalPd;
        if (face === 0) lx = evalPw;
        else if (face === 1) lx = -evalPw;
        else if (face === 2) lz = evalPd;
        else if (face === 3) lz = -evalPd;
        else if (face === 4) ly = h;
        else ly = 0;
        x = cx + lx;
        y = evalBaseY + ly;
        z = lz;
      } else {
        // Clean horizontal reference axis beneath all 3 pillars
        x = (u1 * 2 - 1) * half * 1.50;
        y = evalBaseY - 0.04 * half + (u2 - 0.5) * 0.024;
        z = (u3 - 0.5) * 0.14 * half;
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
    // Idle cube uses 0.86 * HALF so all 5 states share the exact same unified vertical height
    const IDLE_HALF = HALF * 0.86;
    const base = buildCubePoints(COUNT, IDLE_HALF);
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

    // Subtle hairline inner wireframe matched to IDLE_HALF
    const edgeGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(IDLE_HALF * 2, IDLE_HALF * 2, IDLE_HALF * 2));
    const edgeMat = new THREE.LineBasicMaterial({ color: 0xa78bfa, transparent: true, opacity: 0.16 });
    const wire = new THREE.LineSegments(edgeGeo, edgeMat);
    cloud.add(wire);

    let palette = getComputedStyle(document.documentElement);
    let isDark = document.documentElement.dataset.theme === "dark";
    const syncTheme = () => {
      palette = getComputedStyle(document.documentElement);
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
    document.documentElement.addEventListener("pointerleave", onLeave);
    window.addEventListener("blur", onLeave);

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
              ? Math.max(0.42, Math.min(1.08, worldBox / 3.12))
              : Math.max(0.42, Math.min(1.22, worldBox / 2.86));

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
      const token = m === "pow" ? "--red" : m === "pos" ? "--green" : m === "pbft" ? "--cyan" : "--violet";
      accentTarget.set(palette.getPropertyValue(token).trim());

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

    let reducedResize: ResizeObserver | null = null;
    let reducedTheme: MutationObserver | null = null;
    if (reduced) {
      renderFrame();
      reducedResize = new ResizeObserver(() => renderFrame());
      reducedResize.observe(host);
      reducedTheme = new MutationObserver(() => renderFrame());
      reducedTheme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    } else {
      renderer.setAnimationLoop(renderFrame);
    }

    return () => {
      renderer.setAnimationLoop(null);
      reducedResize?.disconnect();
      reducedTheme?.disconnect();
      timer.dispose();
      mo.disconnect();
      ro.disconnect();
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("blur", onLeave);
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
