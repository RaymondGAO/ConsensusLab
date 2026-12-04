/**
 * Drives a PbftEngine in real time for the PBFT lab.
 *
 * Adds the two guided scenarios on top of the engine's own API:
 *   A. Bad leader → view change (`faultLeader`, `restoreAll`).
 *   B. How many traitors? (`setFaulty(k)`: the k highest-numbered replicas lie).
 * Every network send becomes a flying packet (sim-timed, so the speed slider
 * applies), and log events become story lines, round rows and canvas effects.
 */
import type { BlockTamperReport, LogEvent } from "../../engine/kernel/types";
import { PbftEngine, type PbftConfig } from "../../engine/protocols/pbft";
import { narrate, type NarrateContext } from "../narrate";
import { SimLoop } from "./loop";
import { TamperStore } from "./tamper";

export type PbftMsgKind = "pre-prepare" | "prepare" | "commit" | "view-change" | "new-view";
export type LeaderFault = "crash" | "silent" | "lie" | "equivocate";

export interface PbftPacket {
  from: number;
  to: number;
  kind: PbftMsgKind;
  /** Sent by a replica that is not following the protocol. */
  faulty: boolean;
  /** Virtual send and arrival times (ms). */
  sendT: number;
  arriveT: number;
}

export type PbftFx =
  | { kind: "finalized"; seq: number; blockId: string; primary: number; realT: number }
  /** Fullscreen edge burst from a replica (shared MinerBurstLayer). */
  | { kind: "burst"; miner: number; secret: boolean; tone: "green" | "red"; realT: number }
  | { kind: "view-change"; toView: number; primary: number; realT: number };

export interface PbftRound {
  seq: number;
  view: number;
  primary: number;
  blockId: string | null;
  proposedAt: number;
  finalAt: number | null;
  afterMs: number | null;
  /** Leader sent a forged or two-faced proposal for this sequence number. */
  bad: boolean;
  viewChanges: number;
}

export interface LeaderFaultRun {
  replica: number;
  kind: LeaderFault;
  at: number;
  view: number;
  blocks: number;
  /** Virtual time of the first NEW-VIEW after the fault. */
  recoveredAt: number | null;
  newLeader: number | null;
}

/** Background payments per second in the lab. */
export const PBFT_LAB_TX_RATE = 2;

const FX_TTL_MS = 2400;
const MAX_PACKETS = 900;

/**
 * Lab defaults: slowed timings so each message is watchable (a block every
 * ~1.3 s of virtual time; a stuck leader is replaced after ~2.7 s).
 *
 * Jitter stays below 10 ms on purpose: a new leader sends its own PREPARE
 * 10 ms after NEW-VIEW, and the engine drops votes for a view a replica has
 * not entered yet. With more jitter the vote can overtake NEW-VIEW, and at
 * exactly 2f+1 honest replicas (N=4, one silent) every new view times out.
 */
export function makePbftConfig(n: 4 | 7 = 4, txOn = true): PbftConfig {
  return {
    seed: 2730,
    nodeCount: n,
    proposalIntervalMs: 900,
    viewChangeTimeoutMs: 1800,
    txLambda: txOn ? PBFT_LAB_TX_RATE : 0,
    maxBlockTx: 5,
    genesisBalances: { alice: 100, bob: 100, carol: 100 },
    latencyMs: 150,
    jitterMs: 8,
    dropRate: 0,
  };
}

export class PbftSimController extends SimLoop {
  engine: PbftEngine;
  fx: PbftFx[] = [];
  packets: PbftPacket[] = [];
  rounds = new Map<number, PbftRound>();
  /** Virtual time of the latest finalized block (for the stall readout). */
  lastFinalAt = 0;
  /** Scenario A: the current leader fault, if any. */
  leaderFault: LeaderFaultRun | null = null;
  /** Replica the learner chose to watch (null = automatic). */
  focus: number | null = null;
  /** Scenario B: how many replicas are set to lie, since when, and the block count then. */
  faulty = 0;
  faultyAt = 0;
  blocksAtFaulty = 0;
  /** Non-destructive block tamper inspection overlay. */
  readonly tamper = new TamperStore();

  private unsubs: Array<() => void> = [];
  private seenOnce = new Set<string>();

  constructor(public config: PbftConfig) {
    super();
    this.speed = 0.44;
    this.engine = new PbftEngine(config);
    this.attach();
    this.prime();
  }

  get n(): number {
    return this.engine.nodeCount;
  }
  get f(): number {
    return this.engine.maxFaults;
  }
  get quorum(): number {
    return this.engine.quorumSize;
  }
  get blocks(): number {
    return this.engine.metrics.get("pbft.blocks");
  }

  private isHonest(id: number): boolean {
    return this.engine.network.isOnline(id) && (this.engine.network.strategyOf(id) ?? "honest") === "honest";
  }

  /**
   * The replica whose view the page shows and whose incoming votes are
   * highlighted: the chosen one while it stays honest, otherwise the first
   * honest backup (a backup receives all three kinds of message).
   */
  viewNode(): number {
    if (this.focus !== null && this.focus < this.n && this.isHonest(this.focus)) return this.focus;
    const leader = this.engine.primaryOf(this.engine.currentView());
    for (let id = 0; id < this.n; id++) if (id !== leader && this.isHonest(id)) return id;
    for (let id = 0; id < this.n; id++) if (this.isHonest(id)) return id;
    return 0;
  }

  /** Watch a replica (or the same one again to go back to automatic). */
  watch(id: number | null): void {
    this.focus = id === this.focus ? null : id;
    this.revision++;
  }

  /** Virtual ms since the last block became final. */
  stalledMs(): number {
    return Math.max(0, this.simNow - this.lastFinalAt);
  }

  /** Newest rounds first. */
  recentRounds(count = 6): PbftRound[] {
    return [...this.rounds.values()].sort((a, b) => b.seq - a.seq).slice(0, count);
  }

  reset(config: PbftConfig = this.config): void {
    this.config = config;
    for (const u of this.unsubs) u();
    this.unsubs = [];
    this.engine = new PbftEngine(config);
    this.resetLoopState();
    this.fx = [];
    this.packets = [];
    this.rounds = new Map();
    this.lastFinalAt = 0;
    this.leaderFault = null;
    this.focus = null;
    this.faulty = 0;
    this.faultyAt = 0;
    this.blocksAtFaulty = 0;
    this.tamper.clear();
    this.seenOnce = new Set();
    this.attach();
    this.prime();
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
    this.runTo(Math.max(this.simNow, this.engine.clock.time) + virtualMs);
  }

  /** Run until the next block is final (or 8 s of virtual time pass). */
  stepBlock(): void {
    const before = this.blocks;
    let t = Math.max(this.simNow, this.engine.clock.time);
    const end = t + 8000;
    while (t < end && this.blocks === before) {
      t += 25;
      this.runTo(t);
    }
    // Let the other honest replicas receive the last COMMITs too, so every card agrees.
    const settle = t + 600;
    while (t < settle && !this.allCaughtUp()) {
      t += 25;
      this.runTo(t);
    }
  }

  private allCaughtUp(): boolean {
    const target = this.blocks;
    return this.engine
      .replicaSnapshots()
      .every((s) => !s.online || s.strategy !== "honest" || s.committedCount >= target);
  }

  private runTo(target: number): void {
    this.engine.run(target);
    this.simNow = target;
    this.tamper.refresh(this.engine);
    const now = performance.now();
    this.fx = this.fx.filter((f) => now - f.realT < FX_TTL_MS);
    this.packets = this.packets.filter((p) => p.arriveT > target - 30);
  }

  /** Silently finalize one block so the paused canvas already shows a chain. */
  private prime(): void {
    this.stepBlock();
    this.fx = [];
    this.packets = [];
  }

  setReplicas(n: 4 | 7, txOn: boolean): void {
    this.reset(makePbftConfig(n, txOn));
  }

  setTrading(lambda: number): void {
    this.engine.setTxLambda(lambda);
    this.config = { ...this.config, txLambda: lambda };
    this.revision++;
  }

  // ------------------------------------------------------------ scenarios

  /** Scenario A: the current leader misbehaves in the chosen way. */
  faultLeader(kind: LeaderFault): void {
    this.restoreAll(false);
    const view = this.engine.currentView();
    const replica = this.engine.primaryOf(view);
    this.engine.setStrategy(replica, kind);
    this.faulty = this.engine.faultyCount();
    this.faultyAt = this.simNow;
    this.blocksAtFaulty = this.blocks;
    this.leaderFault = { replica, kind, at: this.simNow, view, blocks: this.blocks, recoveredAt: null, newLeader: null };
    this.fx.push({ kind: "burst", miner: replica, secret: true, tone: "red", realT: performance.now() });
    this.revision++;
  }

  /** Scenario B: make the k highest-numbered replicas lie; the rest are honest. */
  setFaulty(k: number): void {
    const count = Math.max(0, Math.min(this.f + 1, k));
    this.leaderFault = null;
    const realT = performance.now();
    for (let id = 0; id < this.n; id++) {
      const want = id >= this.n - count ? "lie" : "honest";
      const has = this.engine.network.strategyOf(id) ?? "honest";
      if (has === want && this.engine.network.isOnline(id)) continue;
      this.engine.setStrategy(id, want);
      if (want === "lie") this.fx.push({ kind: "burst", miner: id, secret: true, tone: "red", realT });
    }
    this.faulty = count;
    this.faultyAt = this.simNow;
    this.blocksAtFaulty = this.blocks;
    this.revision++;
  }

  /** Make every replica honest and online again. */
  restoreAll(clearRun = true): void {
    for (let id = 0; id < this.n; id++) {
      const has = this.engine.network.strategyOf(id) ?? "honest";
      if (has !== "honest" || !this.engine.network.isOnline(id)) this.engine.setStrategy(id, "honest");
    }
    this.faulty = 0;
    if (clearRun) this.leaderFault = null;
    this.revision++;
  }

  // --------------------------------------------------------------- events

  private attach(): void {
    const ctx: NarrateContext = {
      victim: "",
      viewNode: 0,
      reward: 0,
      protocol: "pbft",
      replicas: this.engine.nodeCount,
      quorum: this.engine.quorumSize,
    };
    this.unsubs.push(
      this.engine.log.onEvent((e) => {
        this.revision++;
        this.track(e);
        if (this.isRepeat(e)) return;
        const line = narrate(e, ctx);
        if (line) this.pushStory(line);
      }),
    );
    this.unsubs.push(
      this.engine.network.observeSends((from, to, kind, delay) => {
        const t = this.engine.clock.time;
        this.packets.push({
          from,
          to,
          kind: kind.replace(/^pbft\./, "") as PbftMsgKind,
          faulty: (this.engine.network.strategyOf(from) ?? "honest") !== "honest",
          sendT: t,
          arriveT: t + delay,
        });
        if (this.packets.length > MAX_PACKETS) this.packets.splice(0, this.packets.length - MAX_PACKETS);
      }),
    );
  }

  /** The engine reports some facts once per replica; narrate them once. */
  private isRepeat(e: LogEvent): boolean {
    const d = (e.data ?? {}) as Record<string, unknown>;
    let key: string | null = null;
    switch (e.type) {
      case "pbft.prepared":
        return d.node !== this.viewNode();
      case "pbft.view-change-start":
        key = `vc:${d.toView}`;
        break;
      case "pbft.rejected":
        key = `rej:${d.view}:${d.seq}:${d.from}`;
        break;
      case "pbft.pre-prepare":
        key = `pp:${d.view}:${d.seq}`;
        break;
      default:
        return false;
    }
    if (this.seenOnce.has(key)) return true;
    this.seenOnce.add(key);
    if (this.seenOnce.size > 500) {
      this.seenOnce = new Set([...this.seenOnce].slice(-250));
    }
    return false;
  }

  private track(e: LogEvent): void {
    const d = (e.data ?? {}) as Record<string, unknown>;
    const realT = performance.now();
    switch (e.type) {
      case "pbft.pre-prepare":
      case "pbft.equivocate-proposal": {
        const seq = Number(d.seq);
        const prev = this.rounds.get(seq);
        if (prev?.finalAt != null) break;
        this.rounds.set(seq, {
          seq,
          view: Number(d.view),
          primary: Number(d.primary),
          blockId: e.type === "pbft.pre-prepare" && !d.malicious ? String(d.blockId) : null,
          proposedAt: e.t,
          finalAt: null,
          afterMs: null,
          bad: e.type === "pbft.equivocate-proposal" || Boolean(d.malicious) || Boolean(prev?.bad),
          viewChanges: prev?.viewChanges ?? 0,
        });
        break;
      }
      case "pbft.new-view": {
        const seq = Number(d.seq);
        const prev = this.rounds.get(seq);
        this.rounds.set(seq, {
          seq,
          view: Number(d.newView),
          primary: Number(d.primary),
          blockId: prev?.blockId ?? null,
          proposedAt: prev?.proposedAt ?? e.t,
          finalAt: prev?.finalAt ?? null,
          afterMs: prev?.afterMs ?? null,
          bad: prev?.bad ?? false,
          viewChanges: (prev?.viewChanges ?? 0) + 1,
        });
        this.fx.push({ kind: "view-change", toView: Number(d.newView), primary: Number(d.primary), realT });
        if (this.leaderFault && this.leaderFault.recoveredAt === null) {
          this.leaderFault.recoveredAt = e.t;
          this.leaderFault.newLeader = Number(d.primary);
          // Snapshot committed blocks at recovery so in-flight commits prior to view change are not miscounted.
          this.leaderFault.blocks = this.blocks;
        }
        break;
      }
      case "pbft.finalized": {
        const seq = Number(d.seq);
        const prev = this.rounds.get(seq);
        const primary = this.engine.primaryOf(Number(d.view));
        this.rounds.set(seq, {
          seq,
          view: Number(d.view),
          primary,
          blockId: String(d.blockId),
          proposedAt: prev?.proposedAt ?? e.t - Number(d.afterMs ?? 0),
          finalAt: e.t,
          afterMs: Number(d.afterMs ?? 0),
          bad: prev?.bad ?? false,
          viewChanges: prev?.viewChanges ?? 0,
        });
        // Keep the table small: drop rounds far behind.
        for (const k of this.rounds.keys()) if (k < seq - 20) this.rounds.delete(k);
        this.lastFinalAt = e.t;
        this.fx.push({ kind: "finalized", seq, blockId: String(d.blockId), primary, realT });
        this.fx.push({ kind: "burst", miner: primary, secret: false, tone: "green", realT });
        break;
      }
    }
  }
}
