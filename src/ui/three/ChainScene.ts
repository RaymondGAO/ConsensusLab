/**
 * WebGL layer of the chain canvas (three.js).
 *
 * Draws block bodies (paper face, ink border, hard ink shadow; ink when
 * final; red dashed when secret; hollow dashed when orphaned), the
 * spinning wireframe cube of the block being mined, one small cube per
 * miner card, and broadcast packets. Text stays on the 2D overlay.
 *
 * The orthographic camera maps one world unit to one logical pixel with
 * y pointing down on screen (world y = -screen y), so positions are the
 * same numbers the 2D painters use.
 */
import * as THREE from "three";
import type { Theme } from "../colors";
import { blockLook, type Ghost, type SceneBlock } from "../canvas/drawChain";
import type { MinerCube, Packet } from "../canvas/drawMiners";

interface BlockObj {
  group: THREE.Group;
  key: string;
}

const PLANE = new THREE.PlaneGeometry(1, 1);
const CUBE_EDGES = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));

export class ChainScene {
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(0, 1, 0, -1, -1000, 1000);
  private blocks = new Map<string, BlockObj>();
  private ghosts = new Map<string, THREE.Group>();
  private minerCubes = new Map<number, THREE.LineSegments>();
  private packets: THREE.Mesh[] = [];
  private mats = new Map<string, THREE.Material>();
  private themeKey = "";
  private reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

  /** Throws when WebGL is unavailable; the caller then falls back to 2D. */
  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" });
    this.renderer.setClearColor(0x000000, 0);
    this.camera.position.z = 500;
  }

  resize(cssW: number, cssH: number, dpr: number, logicalW: number, logicalH: number): void {
    this.renderer.setPixelRatio(Math.min(dpr, 2));
    this.renderer.setSize(cssW, cssH, false);
    this.camera.left = 0;
    this.camera.right = logicalW;
    this.camera.top = 0;
    this.camera.bottom = -logicalH;
    this.camera.updateProjectionMatrix();
  }

  render(
    theme: Theme,
    blocks: SceneBlock[],
    ghosts: Ghost[],
    cubes: MinerCube[],
    packets: Packet[],
    realNow: number,
  ): void {
    const tk = `${theme.ink}|${theme.paper}|${theme.card}|${theme.cardFinal}|${theme.green}|${theme.red}|${theme.shadow}`;
    if (tk !== this.themeKey) {
      this.themeKey = tk;
      this.clearAll();
    }
    this.syncBlocks(theme, blocks);
    this.syncGhosts(theme, ghosts, realNow);
    this.syncMinerCubes(theme, cubes, realNow);
    this.syncPackets(theme, packets, realNow);
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.clearAll();
    for (const m of this.mats.values()) m.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  // ------------------------------------------------------------ helpers

  private basic(color: string): THREE.MeshBasicMaterial {
    const key = `b:${color}`;
    let m = this.mats.get(key) as THREE.MeshBasicMaterial | undefined;
    if (!m) {
      m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color), depthTest: false, depthWrite: false });
      this.mats.set(key, m);
    }
    return m;
  }

  private line(color: string, dashed: boolean): THREE.LineBasicMaterial {
    const key = `${dashed ? "d" : "l"}:${color}`;
    let m = this.mats.get(key) as THREE.LineBasicMaterial | undefined;
    if (!m) {
      m = dashed
        ? new THREE.LineDashedMaterial({ color: new THREE.Color(color), dashSize: 5, gapSize: 4, depthTest: false })
        : new THREE.LineBasicMaterial({ color: new THREE.Color(color), depthTest: false });
      this.mats.set(key, m);
    }
    return m;
  }

  private rect(color: string, w: number, h: number, x: number, y: number, order: number): THREE.Mesh {
    const mesh = new THREE.Mesh(PLANE, this.basic(color));
    mesh.scale.set(w, h, 1);
    mesh.position.set(x, y, 0);
    mesh.renderOrder = order;
    return mesh;
  }

  private dashedOutline(color: string, w: number, h: number): THREE.Line {
    const g = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-w / 2, h / 2, 0),
      new THREE.Vector3(w / 2, h / 2, 0),
      new THREE.Vector3(w / 2, -h / 2, 0),
      new THREE.Vector3(-w / 2, -h / 2, 0),
      new THREE.Vector3(-w / 2, h / 2, 0),
    ]);
    const l = new THREE.Line(g, this.line(color, true));
    l.computeLineDistances();
    l.renderOrder = 3;
    return l;
  }

  /** 2px corner brackets drawn as thin planes (WebGL lines are 1px). */
  private brackets(color: string, w: number, h: number): THREE.Group {
    const g = new THREE.Group();
    const k = 10;
    const t = 2;
    const W2 = w / 2;
    const H2 = h / 2;
    for (const [sx, sy] of [
      [-1, 1],
      [1, 1],
      [1, -1],
      [-1, -1],
    ]) {
      g.add(this.rect(color, k, t, sx * (W2 - k / 2), sy * (H2 - t / 2), 4));
      g.add(this.rect(color, t, k, sx * (W2 - t / 2), sy * (H2 - k / 2), 4));
    }
    return g;
  }

  private disposeGroup(obj: THREE.Object3D): void {
    obj.traverse((o) => {
      if ((o as THREE.Line).isLine && (o as THREE.Line).geometry !== CUBE_EDGES) (o as THREE.Line).geometry.dispose();
    });
    obj.removeFromParent();
  }

  private clearAll(): void {
    for (const b of this.blocks.values()) this.disposeGroup(b.group);
    for (const g of this.ghosts.values()) this.disposeGroup(g);
    for (const c of this.minerCubes.values()) c.removeFromParent();
    for (const p of this.packets) {
      (p.material as THREE.Material).dispose();
      p.removeFromParent();
    }
    this.blocks.clear();
    this.ghosts.clear();
    this.minerCubes.clear();
    this.packets = [];
    for (const m of this.mats.values()) m.dispose();
    this.mats.clear();
  }

  // ------------------------------------------------------------- blocks

  private buildBlock(theme: Theme, b: SceneBlock): THREE.Group {
    const look = blockLook(b, theme);
    const g = new THREE.Group();
    const lw = look.lineWidth;
    if (look.shadow) g.add(this.rect(theme.shadow, b.w, b.h, 4, -4, 0));
    if (look.dashed) {
      if (look.fill) g.add(this.rect(look.fill, b.w, b.h, 0, 0, 2));
      g.add(this.dashedOutline(look.stroke, b.w - 1, b.h - 1));
    } else {
      g.add(this.rect(look.stroke, b.w, b.h, 0, 0, 1));
      if (look.fill && look.fill !== look.stroke) g.add(this.rect(look.fill, b.w - 2 * lw, b.h - 2 * lw, 0, 0, 2));
    }
    if (look.topBar) {
      const barH = b.h >= 100 ? 5 : 4;
      g.add(this.rect(look.topBar, b.w, barH, 0, b.h / 2 - barH / 2, 3));
    }
    if (b.payment || b.secretTx) g.add(this.brackets(b.secretTx ? theme.red : theme.ink, b.w + 14, b.h + 14));
    return g;
  }

  private syncBlocks(theme: Theme, list: SceneBlock[]): void {
    const seen = new Set<string>();
    for (const b of list) {
      seen.add(b.id);
      const key = `${b.kind}|${b.final}|${b.tamper}|${b.payment}|${b.secretTx}|${b.selected}|${b.w}x${b.h}`;
      let obj = this.blocks.get(b.id);
      if (!obj || obj.key !== key) {
        if (obj) this.disposeGroup(obj.group);
        obj = { group: this.buildBlock(theme, b), key };
        this.scene.add(obj.group);
        this.blocks.set(b.id, obj);
      }
      // drop-in: gentle quartic ease-out onto the lane (hidden until stagger start)
      if (!this.reduced && b.age < 0) {
        obj.group.visible = false;
        continue;
      }
      obj.group.visible = true;
      const t = this.reduced ? 1 : Math.max(0, Math.min(1, b.age / 520));
      const e = 1 - Math.pow(1 - t, 4);
      obj.group.position.set(b.x, -b.y + (1 - e) * 24, 0);
      obj.group.rotation.x = (1 - e) * (-Math.PI / 2.4);
      obj.group.scale.setScalar(0.88 + 0.12 * e);
    }
    for (const [id, obj] of this.blocks) {
      if (!seen.has(id)) {
        this.disposeGroup(obj.group);
        this.blocks.delete(id);
      }
    }
  }

  // ------------------------------------------------------------- ghosts

  private syncGhosts(theme: Theme, list: Ghost[], realNow: number): void {
    const seen = new Set<string>();
    for (const g of list) {
      seen.add(g.key);
      let grp = this.ghosts.get(g.key);
      const color = g.secret ? theme.red : theme.ink;
      if (!grp || grp.userData.color !== color) {
        if (grp) this.disposeGroup(grp);
        grp = new THREE.Group();
        const outer = new THREE.LineSegments(CUBE_EDGES, this.line(color, false));
        outer.scale.setScalar(34);
        const inner = new THREE.LineSegments(CUBE_EDGES, this.line(color, false));
        inner.scale.setScalar(16);
        grp.add(outer, inner);
        grp.userData.color = color;
        this.scene.add(grp);
        this.ghosts.set(g.key, grp);
      }
      grp.position.set(g.x, -(g.y - 10), 10);
      const spin = this.reduced ? 0 : realNow / 1000;
      const speed = 0.5 + g.miners.length * 0.25;
      const [outer, inner] = grp.children;
      outer.rotation.set(spin * 0.7 * speed + 0.5, spin * speed + 0.6, 0);
      inner.rotation.set(-spin * 1.3 * speed, -spin * 0.9 * speed, spin * 0.4);
    }
    for (const [k, grp] of this.ghosts) {
      if (!seen.has(k)) {
        this.disposeGroup(grp);
        this.ghosts.delete(k);
      }
    }
  }

  // --------------------------------------------------------- miner cubes

  private syncMinerCubes(theme: Theme, list: MinerCube[], realNow: number): void {
    const seen = new Set<number>();
    for (const c of list) {
      seen.add(c.id);
      let cube = this.minerCubes.get(c.id);
      if (!cube) {
        cube = new THREE.LineSegments(CUBE_EDGES, this.line(theme.ink, false));
        cube.renderOrder = 5;
        this.scene.add(cube);
        this.minerCubes.set(c.id, cube);
      }
      const color = c.secret ? theme.red : c.flash > 0 ? (c.id === 3 ? theme.red : theme.green) : theme.ink;
      cube.material = this.line(color, false);
      cube.position.set(c.x, -c.y, 20);
      cube.scale.setScalar(c.size * 0.62 * (1 + 0.35 * c.flash));
      if (!c.offline && !this.reduced) {
        const w = 0.6 + c.share * 6; // rad/s: faster miners spin faster
        const t = realNow / 1000;
        cube.rotation.set(t * w * 0.6 + 0.4, t * w, 0);
      }
    }
    for (const [id, cube] of this.minerCubes) {
      if (!seen.has(id)) {
        cube.removeFromParent();
        this.minerCubes.delete(id);
      }
    }
  }

  // ------------------------------------------------------------- radial bursts

  private syncPackets(theme: Theme, list: Packet[], _realNow: number): void {
    while (this.packets.length < list.length) {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(theme.green),
        transparent: true,
        opacity: 1,
        depthTest: false,
        depthWrite: false,
      });
      const m = new THREE.Mesh(PLANE, mat);
      m.renderOrder = 6;
      this.scene.add(m);
      this.packets.push(m);
    }
    this.packets.forEach((m, i) => {
      const p = list[i];
      const visible = !!p && p.alpha > 0.01 && !this.reduced;
      m.visible = visible;
      if (!p || !visible) return;
      const mat = m.material as THREE.MeshBasicMaterial;
      const hex = p.color === "red" ? theme.red : p.color === "green" ? theme.green : theme.ink;
      mat.color.set(hex);
      mat.opacity = p.alpha;
      m.position.set(p.x, -p.y, 30);
      m.scale.setScalar(p.size);
      m.rotation.z = p.rot;
    });
  }
}
