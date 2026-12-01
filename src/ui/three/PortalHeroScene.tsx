/**
 * High-density Interactive 3D Particle Cube centerpiece (~8,400 particles):
 *   - Forms crisp luminous edges, 6 airy translucent surface lattices, a glowing
 *     inner core, and a soft orbital halo with radial-falloff GLSL point sprites.
 *   - Interactive cursor physics: projects pointer rays into the cube's local
 *     space to create tactile magnetic repulsion + elastic spring recovery and
 *     smooth 3D tilt parallax.
 *   - Supports `fullscreen` persistent-stage mode with live `anchorEl` tracking
 *     so a single WebGL cube glides seamlessly from the Gate's center into the
 *     Portal's upper-right hero slot without unmounting or visual seams.
 *   - Cold-load particle assembly (`assembled: false -> true`) swirls particles
 *     from an exploded cosmic nebula into the crisp 3D cube.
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
  anchorEl?: HTMLElement | null;
  flightActive?: boolean;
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
    float depth = clamp(6.6 / max(1.6, -mvPos.z), 0.55, 1.55);
    gl_PointSize = aScale * (1.0 + uCharge * 0.28) * depth * uPx;
    vMix = aMix;
    vAlpha = aAlpha * clamp(depth * 0.88, 0.32, 1.0);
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
    float soft = pow(1.0 - d * 2.0, 1.55);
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
    let sc = 2.1;
    let mx = 0.25;
    let al = 0.5;

    if (r < 0.36) {
      // 12 dense glowing edges
      const e = edges[i % 12];
      const t = Math.random();
      const jitter = 0.032;
      x = (e[0] + (e[3] - e[0]) * t) * half + (Math.random() - 0.5) * jitter;
      y = (e[1] + (e[4] - e[1]) * t) * half + (Math.random() - 0.5) * jitter;
      z = (e[2] + (e[5] - e[2]) * t) * half + (Math.random() - 0.5) * jitter;
      sc = 2.1 + Math.random() * 1.5;
      mx = 0.52 + Math.random() * 0.44;
      al = 0.56 + Math.random() * 0.3;
    } else if (r < 0.80) {
      // 6 airy translucent surface lattices (mix of structured grid + fine dust)
      const face = i % 6;
      let u: number;
      let v: number;
      if (i % 3 === 0) {
        const steps = 14;
        const gx = Math.floor(Math.random() * steps) / (steps - 1);
        const gy = Math.floor(Math.random() * steps) / (steps - 1);
        u = (gx * 2 - 1) * half * 0.96 + (Math.random() - 0.5) * 0.025;
        v = (gy * 2 - 1) * half * 0.96 + (Math.random() - 0.5) * 0.025;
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
      sc = 1.65 + Math.random() * 1.25;
      mx = 0.2 + Math.random() * 0.42;
      al = 0.24 + Math.random() * 0.24;
    } else if (r < 0.92) {
      // Glowing inner core sub-cube
      const inner = half * 0.38;
      x = (Math.random() * 2 - 1) * inner;
      y = (Math.random() * 2 - 1) * inner;
      z = (Math.random() * 2 - 1) * inner;
      sc = 2.3 + Math.random() * 1.7;
      mx = 0.82 + Math.random() * 0.18;
      al = 0.44 + Math.random() * 0.32;
    } else {
      // Soft atmospheric halo particles
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const rad = half * (1.38 + Math.random() * 0.95);
      x = rad * Math.sin(phi) * Math.cos(theta);
      y = rad * Math.sin(phi) * Math.sin(theta);
      z = rad * Math.cos(phi);
      sc = 1.45 + Math.random() * 1.35;
      mx = 0.35 + Math.random() * 0.45;
      al = 0.14 + Math.random() * 0.2;
    }

    pos[i * 3] = x;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = z;

    // Swirled cosmic nebula positions for cold-load assembly
    const angle = Math.atan2(z, x) + 1.4 + Math.random() * 0.9;
    const expand = 2.4 + Math.random() * 2.6;
    const flatR = Math.hypot(x, z) * expand + 0.8;
    exploded[i * 3] = Math.cos(angle) * flatR;
    exploded[i * 3 + 1] = y * expand + (Math.random() - 0.5) * 1.4;
    exploded[i * 3 + 2] = Math.sin(angle) * flatR;

    scale[i] = sc;
    mix[i] = mx;
    alpha[i] = al;
  }

  return { pos, exploded, scale, mix, alpha };
}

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
      if (i % 3 === 0) {
        x = bx * 0.48 + half * 1.12;
        y = by * 0.48 + half * 0.62;
        z = bz * 0.48 - 0.24;
      } else {
        x = bx * 0.84 - half * 0.3;
        y = by * 0.84 - half * 0.12;
        z = bz * 0.84;
      }
    } else if (mode === "pos") {
      if (i % 2 === 0) {
        const ang = (i / count) * Math.PI * 28;
        const rad = half * 1.44 + ((i % 19) / 19 - 0.5) * 0.22;
        x = Math.cos(ang) * rad;
        y = ((i % 13) / 13 - 0.5) * 0.18;
        z = Math.sin(ang) * rad;
      } else {
        x = bx * 0.6;
        y = by * 0.6;
        z = bz * 0.6;
      }
    } else if (mode === "pbft") {
      // 4 replica sub-cubes in a symmetric 3D Byzantine mesh constellation
      const quad = i % 4;
      const ox = quad % 2 === 0 ? -half * 0.8 : half * 0.8;
      const oy = quad < 2 ? half * 0.64 : -half * 0.64;
      const oz = quad === 0 || quad === 3 ? 0.34 : -0.34;
      x = bx * 0.36 + ox;
      y = by * 0.36 + oy;
      z = bz * 0.36 + oz;
    } else if (mode === "eval") {
      const col = i % 3;
      const heights = [0.64, 1.0, 1.32];
      const ox = (col - 1) * half * 0.9;
      x = bx * 0.26 + ox;
      y = (by * 0.5 + half * 0.5) * heights[col] - half * 0.6;
      z = bz * 0.26;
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
  anchorEl = null,
  flightActive = false,
  className = "",
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const modeRef = useRef<PortalMode>(mode);
  const chargeRef = useRef(charge);
  const pulseRef = useRef(pulse);
  const assembledRef = useRef(assembled);
  const anchorRef = useRef<HTMLElement | null>(anchorEl);
  const flightRef = useRef(flightActive);

  modeRef.current = mode;
  chargeRef.current = charge;
  assembledRef.current = assembled;
  anchorRef.current = anchorEl;
  flightRef.current = flightActive;

  // Trigger a brief radial energy pulse whenever `pulse` counter increments
  const lastPulseIdRef = useRef(pulse);
  const pulseEnergyRef = useRef(0);
  if (pulse !== lastPulseIdRef.current) {
    lastPulseIdRef.current = pulse;
    pulseEnergyRef.current = 1;
  }
  pulseRef.current = pulse;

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

    // Subtle hairline inner wireframe for crisp architectural edge definition
    const edgeGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(HALF * 2, HALF * 2, HALF * 2));
    const edgeMat = new THREE.LineBasicMaterial({ color: 0xa78bfa, transparent: true, opacity: 0.15 });
    const wire = new THREE.LineSegments(edgeGeo, edgeMat);
    cloud.add(wire);

    let isDark = document.documentElement.dataset.theme === "dark";
    const syncTheme = () => {
      isDark = document.documentElement.dataset.theme === "dark";
      uniforms.uBase.value.set(isDark ? 0xe6e6f4 : 0x3b3b48);
      uniforms.uOpacity.value = isDark ? 0.78 : 0.64;
      edgeMat.opacity = isDark ? 0.18 : 0.13;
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

    // Pointer tracking in client coordinates for both tilt parallax & local-space magnetic repulsion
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
      pointer.tx = nx * 0.38;
      pointer.ty = ny * 0.28;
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

      const damp = 1 - Math.exp(-dt * 6.0);
      pointer.x += (pointer.tx - pointer.x) * damp;
      pointer.y += (pointer.ty - pointer.y) * damp;
      uniforms.uCharge.value = ch;

      // Assembly progression (exploded nebula -> crisp cube)
      const targetAsm = assembledRef.current ? 1 : 0;
      if (targetAsm === 0) {
        assemblyT = 0;
      } else {
        assemblyT += (1 - assemblyT) * (1 - Math.exp(-dt * 4.4));
        if (assemblyT > 0.996) assemblyT = 1;
      }

      // Decay transition energy pulse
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
        let tgtScale = 0.88;

        if (anchor) {
          const rect = anchor.getBoundingClientRect();
          if (rect.width > 10 && rect.height > 10) {
            const cx = ((rect.left + rect.width * 0.5) / viewW) * 2 - 1;
            const cy = -(((rect.top + rect.height * 0.5) / viewH) * 2 - 1);
            tgtX = cx * (visW * 0.5);
            tgtY = cy * (visH * 0.5);
            // Fit rotating cube diagonal comfortably inside the anchor box with generous clearance
            const boxPx = Math.min(rect.width, rect.height);
            const worldBox = (boxPx / viewH) * visH;
            tgtScale = Math.max(0.32, Math.min(1.06, worldBox / 3.55));
          }
        }

        if (!anchorInitialized) {
          root.position.set(tgtX, tgtY, 0);
          root.scale.setScalar(tgtScale);
          anchorInitialized = true;
        } else {
          // Silky glide during Gate -> Portal flight; crisp tracking during Portal scroll
          const k = flightRef.current ? 4.8 : 16.5;
          const posDamp = 1 - Math.exp(-dt * k);
          root.position.x += (tgtX - root.position.x) * posDamp;
          root.position.y += (tgtY - root.position.y) * posDamp;
          const s = root.scale.x + (tgtScale - root.scale.x) * posDamp;
          root.scale.setScalar(s);
        }
      }

      // Module accent colors: Violet default/Eval, Red PoW, Green PoS, Cyan-Teal PBFT
      if (m === "pow") accentTarget.set(0xff453a);
      else if (m === "pos") accentTarget.set(0x30d158);
      else if (m === "pbft") accentTarget.set(isDark ? 0x22d3ee : 0x0891b2);
      else if (m === "eval") accentTarget.set(0xa78bfa);
      else accentTarget.set(ch > 0.05 ? 0x5227ff : 0xa78bfa);

      uniforms.uAccent.value.lerp(accentTarget, damp);
      edgeMat.color.lerp(accentTarget, damp);
      wire.visible = m === "idle" && assemblyT > 0.82 && pulseBoost < 0.35;

      // Rotate cube & apply cursor tilt before computing local ray hit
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
        if (lx >= -1.05 && lx <= 1.05 && ly >= -1.05 && ly <= 1.05) {
          ndcVec.set(lx, ly);
          raycaster.setFromCamera(ndcVec, camera);
          hitPlane.constant = -root.position.z;
          if (raycaster.ray.intersectPlane(hitPlane, worldHit)) {
            localHit.copy(worldHit);
            cloud.worldToLocal(localHit);
            // Only engage repulsion when pointer is reasonably close to the cube
            if (localHit.lengthSq() < 4.6) {
              hasCursor = true;
            }
          }
        }
      }

      const tgt = targets[m];
      const exp = base.exploded;
      const pull = 1 - ch * 0.22 + pulseBoost * 0.24;
      const morphDamp = 1 - Math.exp(-dt * (assemblyT < 0.99 ? 5.0 : 7.5));
      const repRadius = 0.76;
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
            const force = falloff * falloff * 0.44;
            const inv = 1 / d;
            tx += dx * inv * force - dy * inv * force * 0.22;
            ty += dy * inv * force + dx * inv * force * 0.22;
            tz += dz * inv * force;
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
      className={`portal-gl-host ${fullscreen ? "portal-gl-host--fixed" : ""} ${className}`.trim()}
      aria-hidden
    />
  );
}
