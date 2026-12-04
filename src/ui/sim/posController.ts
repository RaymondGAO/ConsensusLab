/**
 * Drives a PosEngine in real time for the PoS lab.
 *
 * Adds the two guided scenarios on top of the engine's own API:
 *   A. Equivocation → slashing (`doubleVote`).
 *   B. Nothing-at-stake → finality stall (`allowNothingAtStake`, `splitNetwork`,
 *      automatic `heal` after SPLIT_SLOTS slots).
 * Log events become story lines (deduplicated where the engine reports the
 * same fact once per receiving node) and short-lived canvas effects.
 */
import { PosEngine, type PosConfig } from "../../engine/protocols/pos";
import type { BlockTamperReport, LogEvent } from "../../engine/kernel/types";
import { narrate } from "../narrate";
import { SimLoop } from "./loop";
import { TamperStore } from "./tamper";

export type PosFx =
  | { kind: "proposed"; blockId: string; proposer: number; realT: number }
  /** Fullscreen edge burst from a validator card (shared MinerBurstLayer). */
  | { kind: "burst"; miner: number; secret: boolean; tone: "green" | "red"; realT: number }
  | { kind: "justified"; blockId: string; realT: number }
  | { kind: "finalized"; blockId: string; realT: number }
  | { kind: "slashed"; validator: number; realT: number };

/** Slots the scenario-B split lasts before the network reconnects by itself. */
export const SPLIT_SLOTS = 5;
export const SPLIT_GROUPS: number[][] = [
  [0, 1],
  [2, 3],
];

const FX_TTL_MS = 2400;

/** Background payments per second in the lab. */
export const POS_LAB_TX_RATE = 2;

/**
 * Lab defaults: stakes 32/28/24/16 (sum 100, so stake reads as %),
 * seed 2730 (the scenario-B split reliably produces free double votes).
 */
export function makePosConfig(txOn = true): PosConfig {
  return {
    seed: 2730,
    validators: [
      { id: 0, stake: 32, address: "val-0" },
      { id: 1, stake: 28, address: "val-1" },
      { id: 2, stake: 24, address: "val-2" },
      { id: 3, stake: 16, address: "val-3" },
    ],
    slotMs: 500,
    epochSlots: 4,
    txLambda: txOn ? POS_LAB_TX_RATE : 0,
    blockReward: 2,
    maxBlockTx: 5,
    genesisBalances: { alice: 100, bob: 100, carol: 100 },
    latencyMs: 20,
    jitterMs: 10,
    dropRate: 0,
    slashingEnabled: true,
    slashFraction: 0.5,
    nothingAtStake: false,
  };
}


export class PosSimController extends SimLoop {
  engine: PosEngine;
  fx: PosFx[] = [];
  /** Virtual time at which the scenario-B split heals automatically. */
  healAt: number | null = null;
  /** Unpunished double votes seen since the last reset (for scenario B's result line). */
  unpunished = 0;
  /** Finalized epoch at the moment the network split (scenario B). */
  finalizedAtSplit: number | null = null;
  /** Whether a split has happened and healed in this run. */
  healedOnce = false;
  /** Non-destructive block tamper inspection overlay. */
  readonly tamper = new TamperStore();

  private unsub: (() => void) | null = null;
  private seenOnce = new Set<string>();

  constructor(public config: PosConfig) {
    super();
    this.engine = new PosEngine(config);
    this.attach();
    this.primeSlots(3);
  }

  get slotMs(): number {
    return this.engine.slotDurationMs;
  }

  get isSplit(): boolean {
    return this.engine.network.partitions.length > 1;
  }

  /** Silently run `count` slots so the paused canvas already shows a chain. */
  primeSlots(count: number): void {
    for (let i = 0; i < count; i++) this.stepSlot();
    this.fx = [];
  }

  reset(config: PosConfig = this.config): void {
    this.config = config;
    this.unsub?.();
    this.engine = new PosEngine(config);
    this.resetLoopState();
    this.fx = [];
    this.healAt = null;
    this.unpunished = 0;
    this.finalizedAtSplit = null;
    this.healedOnce = false;
    this.doubleVote_ = null;
    this.tamper.clear();
    this.seenOnce = new Set();
    this.attach();
    this.primeSlots(3);
  }

  // -------------------------------------------------------------- tamper

  applyTamper(blockId: string, txIndex: number, amount: number): BlockTamperReport | null {
    const block = this.engine.allBlocks().find((b) => b.id === blockId);
    if (!block) return null;
    this.running = false;
    const report = this.tamper.apply(this.engine, block, txIndex, amount);
    this.revision++;
    return report;
  }

  restoreBlock(blockId: string): void {
    this.tamper.restoreBlock(this.engine, blockId);
    this.revision++;
  }

  restoreAllTampers(): void {
    this.tamper.restoreAll(this.engine);
    this.revision++;
  }

  // ------------------------------------------------------------- controls

  advance(virtualMs: number): void {
    const target = Math.max(this.simNow, this.engine.clock.time) + virtualMs;
    this.runTo(target);
  }

  /** Run through the next slot, past its votes, so one new block is visible. */
  stepSlot(): void {
    const next = (this.engine.slot + 1) * this.slotMs + Math.round(this.slotMs * 0.8);
    this.runTo(Math.max(next, this.simNow));
  }

  /** Advance to `target`, healing a scenario-B split exactly on schedule. */
  private runTo(target: number): void {
    if (this.healAt !== null && target >= this.healAt) {
      this.engine.run(this.healAt);
      this.heal();
    }
    this.engine.run(target);
    this.simNow = target;
    this.tamper.refresh(this.engine);
    this.fx = this.fx.filter((f) => performance.now() - f.realT < FX_TTL_MS);
  }

  // ------------------------------------------------------------ scenarios

  setSlashing(on: boolean): void {
    this.engine.setSlashingEnabled(on);
    this.revision++;
  }

  setNothingAtStake(on: boolean): void {
    this.engine.setNothingAtStake(on);
    this.revision++;
  }

  setTrading(lambda: number): void {
    this.engine.setTxLambda(lambda);
    this.config = { ...this.config, txLambda: lambda };
    this.revision++;
  }

  /** Scenario A: `validatorId` signs two conflicting checkpoint votes now. */
  doubleVote(validatorId: number): boolean {
    const ok = this.engine.triggerEquivocation(validatorId);
    if (ok) {
      this.doubleVote_ = {
        validator: validatorId,
        slashingOn: this.engine.isSlashingEnabled,
        finalizedBefore: this.engine.finalizedCheckpoint(0).epoch,
      };
    }
    this.revision++;
    return ok;
  }

  /** Last scenario-A double vote, if any (for the result line). */
  get lastDoubleVote(): { validator: number; slashingOn: boolean; finalizedBefore: number } | null {
    return this.doubleVote_;
  }
  private doubleVote_: { validator: number; slashingOn: boolean; finalizedBefore: number } | null = null;

  /** Scenario B epilogue: restore the penalty and single-branch voting. */
  restoreSlashing(): void {
    this.engine.setNothingAtStake(false);
    this.engine.setSlashingEnabled(true);
    this.revision++;
  }

  /** Scenario B step 1: switch slashing off and let validators back every branch. */
  allowNothingAtStake(): void {
    this.engine.setSlashingEnabled(false);
    this.engine.setNothingAtStake(true);
    this.revision++;
  }

  /** Scenario B step 2: split 60% | 40% stake; reconnects after SPLIT_SLOTS slots. */
  splitNetwork(): void {
    if (this.isSplit) return;
    this.finalizedAtSplit = this.engine.finalizedCheckpoint(0).epoch;
    this.engine.network.partition(SPLIT_GROUPS);
    this.healAt = Math.max(this.simNow, this.engine.clock.time) + SPLIT_SLOTS * this.slotMs;
    this.revision++;
  }

  heal(): void {
    if (!this.isSplit) return;
    this.engine.network.heal();
    this.healAt = null;
    this.healedOnce = true;
    this.revision++;
  }

  /** Slots left before an active split heals itself. */
  slotsUntilHeal(): number | null {
    if (this.healAt === null) return null;
    return Math.max(0, Math.ceil((this.healAt - this.simNow) / this.slotMs));
  }

  // --------------------------------------------------------------- events

  private attach(): void {
    const ctx = { victim: "", viewNode: 0, reward: this.config.blockReward };
    this.unsub = this.engine.log.onEvent((e) => {
      this.revision++;
      if (this.isRepeat(e)) return;
      const line = narrate(e, ctx);
      if (line) this.pushStory(line);
      this.effectsFor(e);
    });
  }

  /** The engine reports some facts once per receiving node; narrate them once. */
  private isRepeat(e: LogEvent): boolean {
    const d = (e.data ?? {}) as Record<string, unknown>;
    let key: string | null = null;
    if (e.type === "pos.equivocation-unpunished") {
      key = `unpunished:${d.validator}:${d.epoch ?? d.slot}`;
      if (!this.seenOnce.has(key)) this.unpunished++;
    } else if (e.type === "pos.fork-observed") {
      // Only deduplicate node 0's observation so other nodes cannot swallow it.
      if (d.node !== 0) return false;
      key = `fork:${d.height}`;
    }
    if (key === null) return false;
    if (this.seenOnce.has(key)) return true;
    this.seenOnce.add(key);
    if (this.seenOnce.size > 500) {
      const keep = [...this.seenOnce].slice(-250);
      this.seenOnce = new Set(keep);
    }
    return false;
  }

  private effectsFor(e: LogEvent): void {
    const d = (e.data ?? {}) as Record<string, unknown>;
    const realT = performance.now();
    switch (e.type) {
      case "pos.block-proposed":
        if (!d.malicious) {
          this.fx.push({ kind: "proposed", blockId: String(d.id), proposer: Number(d.proposer), realT });
          this.fx.push({ kind: "burst", miner: Number(d.proposer), secret: false, tone: "green", realT });
        }
        break;
      case "pos.checkpoint-justified":
        if (d.node === 0) this.fx.push({ kind: "justified", blockId: String(d.blockId), realT });
        break;
      case "pos.checkpoint-finalized":
        if (d.node === 0) this.fx.push({ kind: "finalized", blockId: String(d.blockId), realT });
        break;
      case "pos.slashed":
        this.fx.push({ kind: "slashed", validator: Number(d.validator), realT });
        this.fx.push({ kind: "burst", miner: Number(d.validator), secret: true, tone: "red", realT });
        break;
    }
  }
}
