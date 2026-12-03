/**
 * Drives a PowEngine in real time for the visual page.
 *
 * One requestAnimationFrame loop advances virtual time by
 * `realDt * speed`, then notifies the canvas (every frame) and React
 * panels (throttled by the hook). Engine log events are turned into
 * story lines and short-lived visual effects (flashes, network packets).
 */
import { PowEngine, type PoWConfig } from "../../engine/protocols/pow";
import type { BlockTamperReport, LogEvent, TamperTxEdit } from "../../engine/kernel/types";
import { narrate, type StoryLine } from "../narrate";

export type Fx =
  | { kind: "found"; miner: number; height: number; blockId: string; secret: boolean; realT: number }
  | { kind: "packet"; from: number; to: number; t0: number; t1: number; secret: boolean }
  | { kind: "reorg"; depth: number; realT: number }
  | { kind: "reversed"; realT: number; secretHeight: number; reorgDepth: number; victimBalance: number };

const MAX_STORY = 80;

export class SimController {
  engine: PowEngine;
  /** Virtual ms advanced per real ms. */
  speed = 0.03;
  /** Starts paused so first-time visitors can orient themselves or follow the tour. */
  running = false;
  /** Display time (virtual ms); never behind the engine clock. */
  simNow = 0;
  story: StoryLine[] = [];
  fx: Fx[] = [];
  /** Bumped on reset so components can drop per-engine caches. */
  generation = 0;
  revision = 0;
  /** Non-destructive tamper overlay: blockId -> (txIndex -> edited amount). */
  tamperedEdits = new Map<string, Map<number, number>>();
  private pendingReversal: { depth: number; head: string } | null = null;
  private shownPayment: string | null = null;

  private unsub: (() => void) | null = null;
  private raf = 0;
  private lastReal = 0;
  private frameSubs = new Set<(c: SimController) => void>();
  private forkHeights = new Set<number>();

  constructor(
    public config: PoWConfig,
    readonly victim: string,
  ) {
    this.engine = new PowEngine(config);
    this.attach();
    this.primeBlocks(3);
  }

  /**
   * Silently mine `count` initial blocks so the paused canvas already
   * shows a live chain for the onboarding tour without stale flash effects.
   */
  primeBlocks(count: number): void {
    for (let i = 0; i < count; i++) {
      this.stepBlock();
    }
    this.fx = [];
  }

  // ------------------------------------------------------------ lifecycle

  start(): void {
    if (this.raf) return;
    this.lastReal = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(100, now - this.lastReal);
      this.lastReal = now;
      this.raf = requestAnimationFrame(loop); // schedule first: an error below can't stop the loop
      if (this.running) this.advance(dt * this.speed);
      for (const f of this.frameSubs) {
        try {
          f(this);
        } catch (err) {
          console.error(err);
        }
      }
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  onFrame(f: (c: SimController) => void): () => void {
    this.frameSubs.add(f);
    return () => this.frameSubs.delete(f);
  }

  reset(config: PoWConfig = this.config): void {
    this.config = config;
    this.unsub?.();
    this.engine = new PowEngine(this.config);
    this.simNow = 0;
    this.story = [];
    this.fx = [];
    this.forkHeights = new Set();
    this.tamperedEdits = new Map();
    this.generation++;
    this.revision++;
    this.pendingReversal = null;
    this.shownPayment = null;
    this.attach();
  }

  // ------------------------------------------------------- tamper overlay

  get tamperedCount(): number {
    return this.tamperedEdits.size;
  }

  editsFor(blockId: string): TamperTxEdit[] {
    const map = this.tamperedEdits.get(blockId);
    if (!map) return [];
    return [...map.entries()].map(([txIndex, amount]) => ({ txIndex, amount }));
  }

  tamperReport(blockId: string): BlockTamperReport | null {
    const edits = this.editsFor(blockId);
    if (edits.length === 0) return null;
    return this.engine.inspectTamper(blockId, edits);
  }

  tamperSummary(): { tamperedCount: number; brokenCount: number } {
    const broken = new Set<string>();
    for (const blockId of this.tamperedEdits.keys()) {
      const report = this.tamperReport(blockId);
      if (!report) continue;
      for (const id of report.brokenDescendants) {
        if (!this.tamperedEdits.has(id)) broken.add(id);
      }
    }
    return { tamperedCount: this.tamperedEdits.size, brokenCount: broken.size };
  }

  /**
   * Apply a non-destructive transaction amount edit to `blockId`.
   * Pauses live playback so the user can inspect the hash mismatch and broken
   * descendants without the camera scrolling away.
   */
  applyTamper(blockId: string, txIndex: number, newAmount: number): BlockTamperReport | null {
    const node = this.engine.tree.get(blockId);
    if (!node || node.block.parent === null) return null;
    if (!Number.isInteger(txIndex) || txIndex < 0 || txIndex >= node.block.txs.length) return null;
    if (!Number.isFinite(newAmount) || newAmount < 0) return null;

    const orig = node.block.txs[txIndex];
    const existing = this.tamperedEdits.get(blockId);

    if (newAmount === orig.amount) {
      if (!existing || !existing.has(txIndex)) return this.tamperReport(blockId);
      existing.delete(txIndex);
      if (existing.size === 0) {
        this.tamperedEdits.delete(blockId);
        this.engine.recordTamperEvent("restored", { blockId, height: node.block.height });
        return null;
      }
      this.revision++;
      return this.tamperReport(blockId);
    }

    const blockEdits = existing ?? new Map<number, number>();
    blockEdits.set(txIndex, newAmount);
    this.tamperedEdits.set(blockId, blockEdits);
    this.running = false;

    const report = this.tamperReport(blockId);
    this.engine.recordTamperEvent("tampered", {
      blockId,
      height: node.block.height,
      txIndex,
      originalAmount: orig.amount,
      tamperedAmount: newAmount,
      brokenDescendants: report?.brokenDescendants.length ?? 0,
    });
    return report;
  }

  restoreBlock(blockId: string): boolean {
    if (!this.tamperedEdits.has(blockId)) return false;
    this.tamperedEdits.delete(blockId);
    const height = this.engine.tree.get(blockId)?.block.height ?? 0;
    this.engine.recordTamperEvent("restored", { blockId, height });
    return true;
  }

  restoreAllTampers(): boolean {
    if (this.tamperedEdits.size === 0) return false;
    this.tamperedEdits.clear();
    this.engine.recordTamperEvent("restored", { all: true });
    return true;
  }

  // ------------------------------------------------------------- controls

  advance(virtualMs: number): void {
    const target = Math.max(this.simNow, this.engine.clock.time) + virtualMs;
    this.engine.run(target);
    this.simNow = target;
    this.settleReversal();
  }

  /** Run until exactly one more block is found (public or secret). */
  stepBlock(): void {
    const m = this.engine.metrics;
    const count = () => m.get("pow.blocks") + m.get("pow.attacker.withheld");
    const before = count();
    for (let i = 0; i < 200_000 && count() === before; i++) {
      if (!this.engine.step()) break;
    }
    this.simNow = Math.max(this.simNow, this.engine.clock.time);
    this.settleReversal();
  }

  private settleReversal(): void {
    const pending = this.pendingReversal;
    const status = this.engine.attackStatus();
    if (!pending || status.stage === "idle" || this.shownPayment === status.paymentTxId) return;
    const chain = this.engine.chainOf(0);
    if (!chain.some(block => block.id === pending.head)) return;
    this.fx.push({
      kind: "reversed", realT: performance.now(),
      secretHeight: this.engine.headOf(0)?.height ?? 0,
      reorgDepth: pending.depth,
      victimBalance: this.engine.balancesAt(0).get(this.victim) ?? 0,
    });
    this.shownPayment = status.paymentTxId;
    this.pendingReversal = null;
    this.running = false;
    this.revision++;
  }

  // -------------------------------------------------------------- events

  private attach(): void {
    const ctx = { victim: this.victim, viewNode: 0, reward: this.engine.reward };
    this.unsub = this.engine.log.onEvent((e) => {
      this.revision++;
      const line = narrate(e, ctx);
      // A fork at one height is logged once per delivered copy; say it once.
      if (e.type === "pow.fork-observed") {
        const h = Number((e.data as { height?: number })?.height);
        if (this.forkHeights.has(h)) return;
        this.forkHeights.add(h);
      }
      if (line) {
        this.story.unshift(line);
        if (this.story.length > MAX_STORY) this.story.length = MAX_STORY;
      }
      this.effectsFor(e);
    });
  }

  private effectsFor(e: LogEvent): void {
    const d = (e.data ?? {}) as Record<string, number | string>;
    const realT = performance.now();
    const ids = this.config.miners.map((m) => m.id);
    const hop = this.config.latencyMs + this.config.jitterMs / 2;

    const broadcast = (from: number, secret: boolean) => {
      for (const to of ids) {
        if (to !== from) this.fx.push({ kind: "packet", from, to, t0: e.t, t1: e.t + hop, secret });
      }
    };

    switch (e.type) {
      case "pow.block-mined":
        this.fx.push({
          kind: "found",
          miner: Number(d.miner),
          height: Number(d.height),
          blockId: String(d.id),
          secret: false,
          realT,
        });
        broadcast(Number(d.miner), false);
        break;
      case "pow.selfish-block":
        this.fx.push({
          kind: "found",
          miner: Number(d.miner),
          height: Number(d.height),
          blockId: String(d.id),
          secret: true,
          realT,
        });
        break;
      case "pow.attack-released":
        broadcast(Number(d.miner), true);
        break;

      case "pow.reorg":
        if (Number(d.node) === 0) {
          this.fx.push({ kind: "reorg", depth: Number(d.depth), realT });
          const status = this.engine.attackStatus();
          let block = this.engine.tree.get(String(d.newHead))?.block;
          while (block && status.stage !== "idle") {
            if (block.txs.some(tx => tx.id === status.secretTxId)) {
              this.pendingReversal = { depth: Number(d.depth), head: String(d.newHead) };
              break;
            }
            block = block.parent ? this.engine.tree.get(block.parent)?.block : undefined;
          }
        }
        break;
    }
    // Drop finished effects.
    this.fx = this.fx.filter((f) =>
      f.kind === "packet" ? f.t1 >= this.simNow - 1 : realT - f.realT < 4000,
    );
  }
}
