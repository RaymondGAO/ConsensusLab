/**
 * Interactive Three.js 3D Consensus Monolith with studio rim lighting &
 * orbiting particles (inspired by bricelab.dev).
 *
 * Used in both:
 *   1. PortalGate (charging 0 → 1 accelerates rotation, pulls particles tight,
 *      intensifies rim light, and bursts on entry).
 *   2. Portal hero centerpiece (morphs smoothly as the user hovers over
 *      01 PoW, 02 PoS, 03 PBFT, or 04 Evaluation).
 */
import { useEffect, useRef } from "react";
import * as THREE from "three";

export type PortalMode = "idle" | "pow" | "pos" | "pbft" | "eval";

interface Props {
  mode: PortalMode;
  /** 0..1 charge progress during the Hold-to-enter gate. */
  charge?: number;
  className?: string;
}

export function PortalHeroScene({ mode, charge = 0, className = "" }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const modeRef = useRef<PortalMode>(mode);
  const chargeRef = useRef(charge);
  modeRef.current = mode;
  chargeRef.current = charge;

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
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
    camera.position.set(0, 0.25, 6.2);

    // ---- Studio lighting (key + cool rim + adaptive accent point light)
    const ambient = new THREE.AmbientLight(0xffffff, 0.55);
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
    keyLight.position.set(4, 5, 5);
    const rimLight = new THREE.DirectionalLight(0xc8d2ff, 0.9);
    rimLight.position.set(-4.5, -2.5, -3.5);
    const accentLight = new THREE.PointLight(0xff3b30, 1.4, 14);
    accentLight.position.set(2.4, 1.8, 3.0);
    scene.add(ambient, keyLight, rimLight, accentLight);

    const root = new THREE.Group();
    scene.add(root);

    // ---- Central Consensus Monolith (faceted matte cube + crisp wireframe shell + inner core)
    const cubeGeo = new THREE.BoxGeometry(1.55, 1.55, 1.55);
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0x242428,
      roughness: 0.28,
      metalness: 0.42,
      transparent: true,
      opacity: 0.92,
    });
    const monolith = new THREE.Mesh(cubeGeo, coreMat);

    const edgeGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.62, 1.62, 1.62));
    const edgeMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 });
    const monolithWire = new THREE.LineSegments(edgeGeo, edgeMat);

    const innerGeo = new THREE.BoxGeometry(0.68, 0.68, 0.68);
    const innerMat = new THREE.MeshStandardMaterial({
      color: 0xff3b30,
      emissive: 0xff3b30,
      emissiveIntensity: 0.45,
      roughness: 0.2,
      metalness: 0.3,
    });
    const innerCore = new THREE.Mesh(innerGeo, innerMat);

    const centerGroup = new THREE.Group();
    centerGroup.add(monolith, monolithWire, innerCore);
    root.add(centerGroup);

    // ---- PoW secret fork sub-blocks (emerge on upper-right when hovering 01 PoW)
    const powGroup = new THREE.Group();
    const smallGeo = new THREE.BoxGeometry(0.56, 0.56, 0.56);
    const smallEdgeGeo = new THREE.EdgesGeometry(smallGeo);
    const redWireMat = new THREE.LineBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.9 });
    const redFillMat = new THREE.MeshStandardMaterial({
      color: 0xff3b30,
      emissive: 0xff3b30,
      emissiveIntensity: 0.35,
      roughness: 0.35,
      metalness: 0.2,
      transparent: true,
      opacity: 0.35,
    });
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Group();
      b.add(new THREE.Mesh(smallGeo, redFillMat), new THREE.LineSegments(smallEdgeGeo, redWireMat));
      b.position.set(1.35 + i * 0.72, 0.88 + i * 0.12, -0.25 * i);
      powGroup.add(b);
    }
    powGroup.scale.setScalar(0.001);
    root.add(powGroup);

    // ---- PoS validator ring & checkpoint halo (emerges when hovering 02 PoS)
    const posGroup = new THREE.Group();
    const torusGeo = new THREE.TorusGeometry(1.75, 0.022, 12, 64);
    const greenMat = new THREE.MeshStandardMaterial({
      color: 0x30d158,
      emissive: 0x30d158,
      emissiveIntensity: 0.55,
      roughness: 0.25,
    });
    const ringMesh = new THREE.Mesh(torusGeo, greenMat);
    ringMesh.rotation.x = Math.PI / 2.6;
    posGroup.add(ringMesh);
    const nodeGeo = new THREE.BoxGeometry(0.24, 0.24, 0.24);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const n = new THREE.Mesh(nodeGeo, greenMat);
      n.position.set(Math.cos(ang) * 1.75, Math.sin(ang) * 1.75 * Math.cos(Math.PI / 2.6), Math.sin(ang) * 1.75 * Math.sin(Math.PI / 2.6));
      posGroup.add(n);
    }
    posGroup.scale.setScalar(0.001);
    root.add(posGroup);

    // ---- PBFT 4-node all-to-all mesh (emerges when hovering 03 PBFT)
    const pbftGroup = new THREE.Group();
    const pbftPositions = [
      new THREE.Vector3(-1.3, 0.9, 0.3),
      new THREE.Vector3(1.3, 0.9, -0.3),
      new THREE.Vector3(-1.3, -0.9, -0.3),
      new THREE.Vector3(1.3, -0.9, 0.3),
    ];
    const meshNodeMat = new THREE.MeshStandardMaterial({
      color: 0x9aa0a6,
      emissive: 0x5865f2,
      emissiveIntensity: 0.22,
      roughness: 0.3,
      metalness: 0.5,
    });
    for (const p of pbftPositions) {
      const m = new THREE.Mesh(smallGeo, meshNodeMat);
      m.position.copy(p);
      m.scale.setScalar(0.76);
      pbftGroup.add(m);
    }
    const linePts: THREE.Vector3[] = [];
    for (let i = 0; i < pbftPositions.length; i++) {
      for (let j = i + 1; j < pbftPositions.length; j++) {
        linePts.push(pbftPositions[i], pbftPositions[j]);
      }
    }
    const meshLineGeo = new THREE.BufferGeometry().setFromPoints(linePts);
    const meshLineMat = new THREE.LineBasicMaterial({ color: 0xa1a1a6, transparent: true, opacity: 0.6 });
    pbftGroup.add(new THREE.LineSegments(meshLineGeo, meshLineMat));
    pbftGroup.scale.setScalar(0.001);
    root.add(pbftGroup);

    // ---- Eval 3-bar comparative monoliths (emerges when hovering 04 Evaluation)
    const evalGroup = new THREE.Group();
    const barHeights = [1.05, 1.65, 2.2];
    const barColors = [0xff3b30, 0x30d158, 0x8e8e93];
    for (let i = 0; i < 3; i++) {
      const g = new THREE.BoxGeometry(0.46, barHeights[i], 0.46);
      const m = new THREE.MeshStandardMaterial({
        color: barColors[i],
        emissive: barColors[i],
        emissiveIntensity: 0.24,
        roughness: 0.3,
        metalness: 0.35,
      });
      const bar = new THREE.Mesh(g, m);
      bar.position.set((i - 1) * 0.95, barHeights[i] / 2 - 1.0, 0);
      evalGroup.add(bar);
    }
    evalGroup.scale.setScalar(0.001);
    root.add(evalGroup);

    // ---- Orbiting 3D particle halo
    const pCount = 180;
    const basePositions = new Float32Array(pCount * 3);
    const curPositions = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i++) {
      const u = Math.random();
      const v = Math.random();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = 1.9 + Math.random() * 1.45;
      const x = r * Math.sin(phi) * Math.cos(theta);
      const y = r * Math.sin(phi) * Math.sin(theta);
      const z = r * Math.cos(phi);
      basePositions[i * 3] = x;
      basePositions[i * 3 + 1] = y;
      basePositions[i * 3 + 2] = z;
      curPositions[i * 3] = x;
      curPositions[i * 3 + 1] = y;
      curPositions[i * 3 + 2] = z;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(curPositions, 3));
    const pMat = new THREE.PointsMaterial({
      color: 0x8e8e93,
      size: 0.048,
      transparent: true,
      opacity: 0.72,
      sizeAttenuation: true,
    });
    const particles = new THREE.Points(pGeo, pMat);
    root.add(particles);

    // ---- Sync theme colors (Light vs Dark)
    const syncTheme = () => {
      const dark = document.documentElement.dataset.theme === "dark";
      coreMat.color.set(dark ? 0x2c2c30 : 0x1d1d1f);
      edgeMat.color.set(dark ? 0xf5f5f7 : 0x6e6e73);
      edgeMat.opacity = dark ? 0.52 : 0.42;
      pMat.color.set(dark ? 0xc7c7cc : 0x48484a);
      meshLineMat.color.set(dark ? 0xd1d1d6 : 0x3a3a3c);
      ambient.intensity = dark ? 0.6 : 0.85;
    };
    syncTheme();
    const mo = new MutationObserver(syncTheme);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    // ---- Resize & pointer parallax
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
      pointer.tx = nx * 0.36;
      pointer.ty = ny * 0.28;
    };
    window.addEventListener("pointermove", onMove, { passive: true });

    // ---- Smooth animation state
    let sCenter = 1;
    let sPow = 0.001;
    let sPos = 0.001;
    let sPbft = 0.001;
    let sEval = 0.001;
    const accentTarget = new THREE.Color(0xff3b30);

    const timer = new THREE.Timer();
    timer.connect(document);

    const renderFrame = () => {
      timer.update();
      const dt = Math.min(0.05, timer.getDelta());
      const t = timer.getElapsed();
      const m = modeRef.current;
      const ch = chargeRef.current;

      const damp = 1 - Math.exp(-dt * 6.5);
      pointer.x += (pointer.tx - pointer.x) * damp;
      pointer.y += (pointer.ty - pointer.y) * damp;

      // Target scale for each morph layer
      const tCenter = m === "pbft" || m === "eval" ? 0.42 : 1 + ch * 0.14;
      const tPow = m === "pow" ? 1 : 0.001;
      const tPos = m === "pos" ? 1 : 0.001;
      const tPbft = m === "pbft" ? 1 : 0.001;
      const tEval = m === "eval" ? 1 : 0.001;

      sCenter += (tCenter - sCenter) * damp;
      sPow += (tPow - sPow) * damp;
      sPos += (tPos - sPos) * damp;
      sPbft += (tPbft - sPbft) * damp;
      sEval += (tEval - sEval) * damp;

      centerGroup.scale.setScalar(sCenter);
      powGroup.scale.setScalar(sPow);
      posGroup.scale.setScalar(sPos);
      pbftGroup.scale.setScalar(sPbft);
      evalGroup.scale.setScalar(sEval);

      // Adaptive accent light color per mode
      if (m === "pos") accentTarget.set(0x30d158);
      else if (m === "pbft") accentTarget.set(0x6478ff);
      else if (m === "eval") accentTarget.set(0xf5f5f7);
      else accentTarget.set(0xff3b30);
      accentLight.color.lerp(accentTarget, damp);
      accentLight.intensity = 1.35 + ch * 2.4;
      innerMat.color.lerp(accentTarget, damp);
      innerMat.emissive.lerp(accentTarget, damp);
      innerMat.emissiveIntensity = 0.4 + ch * 1.4;

      if (!reduced) {
        const spinBoost = 1 + ch * 4.5;
        centerGroup.rotation.y += dt * 0.38 * spinBoost;
        centerGroup.rotation.x = Math.sin(t * 0.45) * 0.22 + 0.35;
        innerCore.rotation.y -= dt * 0.7 * spinBoost;
        innerCore.rotation.z += dt * 0.45 * spinBoost;
        posGroup.rotation.y += dt * 0.55;
        pbftGroup.rotation.y += dt * 0.32;
        evalGroup.rotation.y = Math.sin(t * 0.6) * 0.26;

        // Pull orbiting particles inward slightly as charge rises
        const pull = 1 - ch * 0.38;
        const posAttr = pGeo.getAttribute("position") as THREE.BufferAttribute;
        for (let i = 0; i < pCount; i++) {
          const bx = basePositions[i * 3];
          const by = basePositions[i * 3 + 1];
          const bz = basePositions[i * 3 + 2];
          const wave = 1 + Math.sin(t * 1.2 + i * 0.37) * 0.04;
          posAttr.setXYZ(i, bx * pull * wave, by * pull * wave, bz * pull * wave);
        }
        posAttr.needsUpdate = true;
        particles.rotation.y += dt * (0.12 + ch * 1.1);
        particles.rotation.x = Math.sin(t * 0.2) * 0.14;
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
      cubeGeo.dispose();
      coreMat.dispose();
      edgeGeo.dispose();
      edgeMat.dispose();
      innerGeo.dispose();
      innerMat.dispose();
      smallGeo.dispose();
      smallEdgeGeo.dispose();
      redWireMat.dispose();
      redFillMat.dispose();
      torusGeo.dispose();
      greenMat.dispose();
      nodeGeo.dispose();
      meshNodeMat.dispose();
      meshLineGeo.dispose();
      meshLineMat.dispose();
      pGeo.dispose();
      pMat.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    };
  }, []);

  return <div ref={hostRef} className={`portal-gl-host ${className}`.trim()} aria-hidden />;
}
