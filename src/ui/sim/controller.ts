/**
 * Drives a PowEngine in real time for the visual page.
 *
 * The shared SimLoop advances virtual time every animation frame; this
 * class turns PoW log events into story lines and short-lived visual
 * effects (flashes, bursts, reversal).
 */
import { PowEngine, type PoWConfig } from "../../engine/protocols/pow";
import type { LogEvent } from "../../engine/kernel/types";
import { narrate } from "../narrate";
import { SimLoop } from "./loop";

export type Fx =
  | { kind: "found"; miner: number; height: number; blockId: string; secret: boolean; realT: number }
  | { kind: "burst"; miner: number; realT: number; secret: boolean }
  | { kind: "reorg"; depth: number; realT: number }
  | { kind: "reversed"; realT: number; secretHeight: number; reorgDepth: number; victimBalance: number };

export class SimController extends SimLoop {
  engine: PowEngine;
  fx: Fx[] = [];
  private pendingReversal: { depth: number; head: string } | null = null;
  private shownPayment: string | null = null;

  private unsub: (() => void) | null = null;
  private forkHeights = new Set<number>();

  constructor(
    public config: PoWConfig,
    readonly victim: string,
  ) {
    super();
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

  reset(config: PoWConfig = this.config): void {
    this.config = config;
    this.unsub?.();
    this.engine = new PowEngine(this.config);
    this.resetLoopState();
    this.fx = [];
    this.forkHeights = new Set();
    this.pendingReversal = null;
    this.shownPayment = null;
    this.attach();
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
      if (line) this.pushStory(line);
      this.effectsFor(e);
    });
  }

  private effectsFor(e: LogEvent): void {
    const d = (e.data ?? {}) as Record<string, number | string>;
    const realT = performance.now();

    const emitBurst = (miner: number, secret: boolean) => {
      this.fx.push({ kind: "burst", miner, realT, secret });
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
        emitBurst(Number(d.miner), false);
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
        emitBurst(Number(d.miner), true);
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
    this.fx = this.fx.filter((f) => realT - f.realT < 4000);
  }
}
