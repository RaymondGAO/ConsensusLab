/**
 * High-density Interactive 3D Particle Cube centerpiece (~8,400 particles):
 *   - Forms crisp luminous edges, 6 airy translucent surface lattices, a glowing
 *     inner core, and a soft orbital halo with radial-falloff GLSL point sprites.
 *   - Tactile cursor physics: projects pointer rays into the cube's local space
 *     for responsive magnetic repulsion + swirl + elastic recovery and 3D tilt.
 *   - Supports `fullscreen` persistent-stage mode with live `anchorEl` tracking
 *     so a single WebGL cube glides seamlessly from Gate center into Portal's
 *     upper-right hero slot, with top-edge viewport clamping so it never clips
 *     even on shorter screens.
 *   - Compact, complete particle morph targets for idle / pow / pos / pbft / eval.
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
      // Compact atmospheric halo (tightened so it stays neatly inside the stage)
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const rad = half * (1.16 + Math.random() * 0.34);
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

/**
 * Compact, self-contained 3D particle morph targets for each hovered module.
 * All extents are bounded cleanly inside [-1.18*half, +1.18*half] so every
 * silhouette stays 100% complete and crisp inside the Portal stage.
 */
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
      // Main canonical block + compact competing secret fork block upper-right
      if (i % 3 === 0) {
        x = bx * 0.44 + half * 0.68;
        y = by * 0.44 + half * 0.44;
        z = bz * 0.44 - 0.16;
      } else {
        x = bx * 0.72 - half * 0.24;
        y = by * 0.72 - half * 0.14;
        z = bz * 0.72;
      }
    } else if (mode === "pos") {
      // Dense validator orbital ring around a crisp finalized checkpoint cube
      if (i % 2 === 0) {
        const ang = (i / count) * Math.PI * 30;
        const rad = half * 1.12 + ((i % 19) / 19 - 0.5) * 0.16;
        x = Math.cos(ang) * rad;
        y = ((i % 13) / 13 - 0.5) * 0.14;
        z = Math.sin(ang) * rad;
      } else {
        x = bx * 0.56;
        y = by * 0.56;
        z = bz * 0.56;
      }
    } else if (mode === "pbft") {
      // 4 dense replica sub-cubes in a balanced 3D Byzantine constellation
      const quad = i % 4;
      const ox = quad % 2 === 0 ? -half * 0.58 : half * 0.58;
      const oy = quad < 2 ? half * 0.48 : -half * 0.48;
      const oz = quad === 0 || quad === 3 ? 0.26 : -0.26;
      x = bx * 0.36 + ox;
      y = by * 0.36 + oy;
      z = bz * 0.36 + oz;
    } else if (mode === "eval") {
      // 3 crisp comparative vertical benchmark pillars (PoW / PoS / PBFT)
      const col = i % 3;
      const heights = [0.62, 0.94, 1.24];
      const ox = (col - 1) * half * 0.66;
      x = bx * 0.24 + ox;
      y = (by * 0.48 + half * 0.48) * heights[col] - half * 0.54;
      z = bz * 0.24;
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

    const COUNT = 8400;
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

    // Responsive pointer tracking for both stronger 3D tilt parallax & local magnetic repulsion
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
      pointer.tx = nx * 0.56;
      pointer.ty = ny * 0.40;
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

      // Live anchor tracking for seamless fullscreen Gate -> Portal spatial flight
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
            // Generous sculptural presence in Portal while keeping clean clearance in Gate
            tgtScale = isPortal
              ? Math.max(0.45, Math.min(1.34, worldBox / 2.62))
              : Math.max(0.36, Math.min(1.12, worldBox / 3.24));

            const centerX = rect.left + rect.width * 0.5;
            let centerY = rect.top + rect.height * 0.5;
            // Clamp top edge in Portal so scrolling down to 04 never clips the 3D display
            if (isPortal) {
              const minSafeY = Math.min(viewH * 0.34, Math.max(148, boxPx * 0.54 + 54));
              centerY = Math.max(minSafeY, centerY);
            }

            const cx = (centerX / viewW) * 2 - 1;
            const cy = -((centerY / viewH) * 2 - 1);
            tgtX = cx * (visW * 0.5);
            tgtY = cy * (visH * 0.5);
          }
        }

        if (!anchorInitialized) {
          root.position.set(tgtX, tgtY, 0);
          root.scale.setScalar(tgtScale);
          anchorInitialized = true;
        } else {
          const k = flightRef.current ? 4.8 : 16.5;
          const posDamp = 1 - Math.exp(-dt * k);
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
            if (localHit.lengthSq() < 7.2) {
              hasCursor = true;
            }
          }
        }
      }

      const tgt = targets[m];
      const exp = base.exploded;
      const pull = 1 - ch * 0.22 + pulseBoost * 0.24;
      const morphDamp = 1 - Math.exp(-dt * (assemblyT < 0.99 ? 5.0 : 8.2));
      const repRadius = 1.22;
      const repRadiusSq = repRadius * repRadius;
      const lhx = localHit.x;
      const lhy = localHit.y;
      const lhz = localHit.z;

      const posAttr = geo.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < COUNT; i++) {
        const i3 = i * 3;
        const breathe = reduced ? 1 : 1 + Math.sin(t * 1.15 + i * 0.013) * 0.02;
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
            const force = falloff * falloff * 0.96;
            const inv = 1 / d;
            tx += dx * inv * force - dy * inv * force * 0.32;
            ty += dy * inv * force + dx * inv * force * 0.32;
            tz += dz * inv * force * 1.15;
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
