/**
 * Practical Byzantine Fault Tolerance (PBFT) consensus engine.
 *
 * Model (aligned with Lec04 slides & Castro–Liskov, OSDI 1999):
 * - N replicas tolerate up to f = floor((N - 1) / 3) Byzantine (arbitrary/malicious)
 *   faults using a quorum of 2f + 1 matching votes (N >= 3f + 1).
 * - Normal-case 3-phase commit:
 *     1. PRE-PREPARE: Primary for view `v` (replica `v mod N`) proposes a block for sequence `seq`.
 *     2. PREPARE: Replicas validate the proposal and broadcast PREPARE to all peers (O(N^2)).
 *        Upon collecting 2f + 1 matching PREPAREs, a replica enters the `prepared` state.
 *     3. COMMIT: Prepared replicas broadcast COMMIT to all peers (O(N^2)).
 *        Upon collecting 2f + 1 matching COMMITs, the block is immediately and
 *        deterministically finalized (zero forks).
 * - View Change: If a primary is crashed, silent, lying, or equivocating and no block commits
 *   before `viewChangeTimeoutMs`, replicas broadcast VIEW-CHANGE for `v + 1`. Once the new
 *   primary collects 2f + 1 VIEW-CHANGE messages, it broadcasts NEW-VIEW and resumes proposals.
 * - Live 3f + 1 Bound Demo: With <= f faulty replicas consensus proceeds via view changes;
 *   with >= f + 1 faulty replicas quorums cannot form and consensus safely stalls.
 */
import { Clock } from "../kernel/clock";
import { merkleRoot, sha256Hex } from "../kernel/hash";
import { SimLog } from "../kernel/log";
import { Metrics } from "../kernel/metrics";
import { Network } from "../kernel/network";
import { Rng } from "../kernel/rng";
import type {
  Block,
  BlockTamperReport,
  ByzantineStrategy,
  TamperTxDiff,
  TamperTxEdit,
  Tx,
} from "../kernel/types";

export interface PbftReplica {
  id: number;
  name?: string;
}

export type PbftPhase = "idle" | "pre-prepared" | "prepared" | "committed" | "view-change";

export interface PbftReplicaSnapshot {
  id: number;
  name: string;
  view: number;
  seq: number;
  phase: PbftPhase;
  committedCount: number;
  inViewChange: boolean;
  isPrimary: boolean;
  online: boolean;
  strategy: ByzantineStrategy;
}

/** Live voting state of one replica's current round (read-only, for the UI). */
export interface PbftRoundStatus {
  view: number;
  seq: number;
  /** Block accepted from the primary for (view, seq), if any. */
  blockId: string | null;
  /** Matching PREPARE / COMMIT votes counted for that block. */
  prepares: number;
  commits: number;
  inViewChange: boolean;
  viewChangeTarget: number;
  /** VIEW-CHANGE votes this replica has seen for its target view. */
  viewChangeVotes: number;
}

export interface PbftConfig {
  seed: number;
  /** Number of replicas (used if `replicas` is omitted). Default: 4. */
  nodeCount?: number;
  /** Explicit replica list (overrides `nodeCount`). */
  replicas?: PbftReplica[];
  /** Delay between consecutive block proposals (virtual ms, e.g. 300). */
  proposalIntervalMs: number;
  /** Timeout before triggering a view change if no commit completes (virtual ms, e.g. 1000). */
  viewChangeTimeoutMs: number;
  /** Mean background transactions per second (0 = quiet). */
  txLambda: number;
  maxBlockTx: number;
  genesisBalances: Record<string, number>;
  /** Network: latency, jitter, drop rate. */
  latencyMs: number;
  jitterMs: number;
  dropRate: number;
  /** When true, record per-message network events in the log. */
  verbose?: boolean;
}

interface PrePrepareMsg {
  view: number;
  seq: number;
  block: Block;
}

interface VoteMsg {
  view: number;
  seq: number;
  blockId: string;
}

interface ViewChangeMsg {
  newView: number;
  lastSeq: number;
}

interface NewViewMsg {
  newView: number;
  seq: number;
}

interface AccountState {
  balances: Map<string, number>;
  nextNonces: Map<string, number>;
}

interface ReplicaState {
  id: number;
  name: string;
  view: number;
  seq: number;
  phase: PbftPhase;
  chain: Block[];
  /** Accepted pre-prepare blocks keyed by `${view}:${seq}`. */
  prePrepares: Map<string, Block>;
  /** Prepare votes keyed by `${view}:${seq}:${blockId}`. */
  prepares: Map<string, Set<number>>;
  /** Commit votes keyed by `${view}:${seq}:${blockId}`. */
  commits: Map<string, Set<number>>;
  /** Guards so an honest replica sends at most one PREPARE / COMMIT per (view, seq). */
  prepareSent: Set<string>;
  commitSent: Set<string>;
  committedSeqs: Set<number>;
  /** View-change bookkeeping. */
  inViewChange: boolean;
  viewChangeTarget: number;
  viewChangeVotes: Map<number, Set<number>>;
  newViewSent: Set<number>;
  /** Monotonic timer token to cancel superseded view-change timers cleanly. */
  timerToken: number;
  /** Proposal guard so a primary only proposes once per (view, seq). */
  proposedKeys: Set<string>;
}

export class PbftEngine {
  readonly clock: Clock;
  readonly log: SimLog;
  readonly metrics: Metrics;
  readonly network: Network;
  readonly rng: Rng;

  readonly nodeCount: number;
  /** Maximum Byzantine faults tolerated: f = floor((N - 1) / 3). */
  readonly maxFaults: number;
  /** Quorum size required for prepare, commit, and view-change: 2f + 1 (or N if N < 4). */
  readonly quorumSize: number;
  readonly genesisId: string;
  readonly mempool: Tx[] = [];

  private readonly replicaIds: number[] = [];
  private readonly replicas = new Map<number, ReplicaState>();
  /** Global registry of committed blocks by seq (for partition-heal catch-up & verification). */
  private readonly committedBySeq = new Map<number, Block>();
  /** Views that achieved a valid 2f + 1 VIEW-CHANGE quorum (allows catch-up if NEW-VIEW drops). */
  private readonly validViews = new Set<number>([0]);
  private readonly finalMarked = new Set<number>();

  private readonly genesisBalances = new Map<string, number>();
  private readonly userAccounts: string[] = [];
  private readonly nextNonce = new Map<string, number>();

  private readonly proposalIntervalMs: number;
  private readonly viewChangeTimeoutMs: number;
  private readonly maxBlockTx: number;
  private txLambda: number;
  private txArmed = false;

  constructor(cfg: PbftConfig) {
    const specs: PbftReplica[] =
      cfg.replicas && cfg.replicas.length > 0
        ? cfg.replicas
        : Array.from({ length: cfg.nodeCount ?? 4 }, (_, i) => ({
            id: i,
            name: `replica-${i}`,
          }));
    if (specs.length < 1) {
      throw new Error("PbftEngine requires at least one replica");
    }

    this.nodeCount = specs.length;
    this.maxFaults = Math.floor((this.nodeCount - 1) / 3);
    // N - f guarantees quorum intersection >= f + 1 for all N >= 3f + 1 (equals 2f + 1 when N = 3f + 1).
    this.quorumSize = this.nodeCount < 4 ? this.nodeCount : this.nodeCount - this.maxFaults;

    this.clock = new Clock();
    this.log = new SimLog(this.clock, cfg.verbose ?? false);
    this.metrics = new Metrics();
    this.rng = new Rng(cfg.seed);
    this.proposalIntervalMs = Math.max(10, cfg.proposalIntervalMs);
    this.viewChangeTimeoutMs = Math.max(50, cfg.viewChangeTimeoutMs);
    this.maxBlockTx = cfg.maxBlockTx;
    this.txLambda = cfg.txLambda;

    for (const [addr, bal] of Object.entries(cfg.genesisBalances)) {
      this.genesisBalances.set(addr, bal);
      this.userAccounts.push(addr);
      this.nextNonce.set(addr, 0);
    }

    this.network = new Network(this.clock, this.log, this.rng.derive(1), {
      nodes: specs.map((r) => ({
        id: r.id,
        name: r.name ?? `replica-${r.id}`,
        strategy: "honest",
        online: true,
      })),
      latencyMs: cfg.latencyMs,
      jitterMs: cfg.jitterMs,
      dropRate: cfg.dropRate,
      metrics: this.metrics,
    });
    this.network.setMessageHandler((from, to, kind, payload) =>
      this.handleMessage(from, to, kind, payload),
    );

    const genesis: Block = {
      id: sha256Hex("consensuslab-pbft-genesis", cfg.seed),
      height: 0,
      parent: null,
      creator: "genesis",
      txs: [],
      time: 0,
      extra: { view: 0, seq: 0, primaryId: specs[0].id },
    };
    this.genesisId = genesis.id;
    this.committedBySeq.set(0, genesis);
    this.finalMarked.add(0);

    for (const r of specs) {
      this.replicaIds.push(r.id);
      this.replicas.set(r.id, {
        id: r.id,
        name: r.name ?? `replica-${r.id}`,
        view: 0,
        seq: 1,
        phase: "idle",
        chain: [genesis],
        prePrepares: new Map(),
        prepares: new Map(),
        commits: new Map(),
        prepareSent: new Set(),
        commitSent: new Set(),
        committedSeqs: new Set([0]),
        inViewChange: false,
        viewChangeTarget: 0,
        viewChangeVotes: new Map(),
        newViewSent: new Set(),
        timerToken: 0,
        proposedKeys: new Set(),
      });
    }

    this.log.event("pbft.init", {
      seed: cfg.seed,
      nodes: this.nodeCount,
      f: this.maxFaults,
      quorum: this.quorumSize,
      primary: this.primaryOf(0),
    });

    this.scheduleNextTx();
    // Schedule the first proposal and arm initial view-change timers.
    const initialPrimary = this.primaryOf(0);
    this.scheduleProposal(initialPrimary, 0, 1, this.proposalIntervalMs);
    for (const id of this.replicaIds) {
      this.armViewChangeTimer(id, this.proposalIntervalMs + this.viewChangeTimeoutMs);
    }
  }

  // ------------------------------------------------------------- control

  step(): boolean {
    return this.clock.step();
  }

  run(untilMs: number): void {
    this.clock.runUntil(untilMs);
  }

  // ----------------------------------------------------------- scenarios

  setStrategy(id: number, strategy: ByzantineStrategy): void {
    const wasHonest = this.network.isOnline(id) && (this.network.strategyOf(id) ?? "honest") === "honest";
    this.network.setStrategy(id, strategy);
    if (strategy === "crash") {
      this.network.crash(id);
    } else if (!this.network.isOnline(id)) {
      this.network.recover(id);
    }
    if (strategy === "honest" && !wasHonest) {
      const r = this.replicas.get(id);
      if (r) {
        let maxSeq = 0;
        for (const s of this.committedBySeq.keys()) if (s > maxSeq) maxSeq = s;
        if (maxSeq >= r.seq) this.catchUpTo(r, maxSeq + 1);
        const clusterView = this.currentView();
        if (clusterView > r.view && this.validViews.has(clusterView)) {
          r.view = clusterView;
        }
        r.viewChangeTarget = r.view;
        r.inViewChange = false;
        r.phase = "idle";
        this.armViewChangeTimer(id, this.viewChangeTimeoutMs);
      }
    }
    this.log.event("scenario.strategy", { node: id, strategy });
  }

  setTxLambda(lambda: number): void {
    this.txLambda = Math.max(0, lambda);
    this.log.event("scenario.tx-lambda", { lambda: this.txLambda });
    if (this.txLambda > 0 && !this.txArmed) this.scheduleNextTx();
  }

  // ----------------------------------------------------------- inspection

  primaryOf(view: number): number {
    return this.replicaIds[((view % this.nodeCount) + this.nodeCount) % this.nodeCount];
  }

  currentView(): number {
    // Return the highest view among online honest replicas (never a lagging recovered node's stale view).
    let best = -1;
    for (const id of this.replicaIds) {
      if (this.network.isOnline(id) && this.network.strategyOf(id) === "honest") {
        const v = this.replicas.get(id)!.view;
        if (v > best) best = v;
      }
    }
    return best >= 0 ? best : (this.replicas.get(this.replicaIds[0])?.view ?? 0);
  }

  replicaSnapshots(): PbftReplicaSnapshot[] {
    return this.replicaIds.map((id) => {
      const r = this.replicas.get(id)!;
      return {
        id: r.id,
        name: r.name,
        view: r.view,
        seq: r.seq,
        phase: r.phase,
        committedCount: r.chain.length - 1,
        inViewChange: r.inViewChange,
        isPrimary: this.primaryOf(r.view) === r.id,
        online: this.network.isOnline(r.id),
        strategy: this.network.strategyOf(r.id) ?? "honest",
      };
    });
  }

  /** Current round as seen by one replica: proposal, vote counts and view-change state. */
  roundStatus(nodeId: number): PbftRoundStatus | null {
    const r = this.replicas.get(nodeId);
    if (!r) return null;
    const block = r.prePrepares.get(`${r.view}:${r.seq}`) ?? null;
    const key = block ? `${r.view}:${r.seq}:${block.id}` : null;
    return {
      view: r.view,
      seq: r.seq,
      blockId: block?.id ?? null,
      prepares: key ? (r.prepares.get(key)?.size ?? 0) : 0,
      commits: key ? (r.commits.get(key)?.size ?? 0) : 0,
      inViewChange: r.inViewChange,
      viewChangeTarget: r.viewChangeTarget,
      viewChangeVotes: r.viewChangeVotes.get(r.viewChangeTarget)?.size ?? 0,
    };
  }

  /** Replicas that are offline or not following the protocol honestly. */
  faultyCount(): number {
    return this.replicaIds.filter(
      (id) => !this.network.isOnline(id) || (this.network.strategyOf(id) ?? "honest") !== "honest",
    ).length;
  }

  chainOf(nodeId: number): Block[] {
    return [...(this.replicas.get(nodeId)?.chain ?? [])];
  }

  headOf(nodeId: number): Block | undefined {
    const chain = this.replicas.get(nodeId)?.chain;
    return chain && chain.length > 0 ? chain[chain.length - 1] : undefined;
  }

  /** All blocks committed across the cluster (genesis -> latest committed seq). */
  allBlocks(): Block[] {
    return [...this.committedBySeq.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([, block]) => block);
  }

  balancesAt(nodeId: number): Map<string, number> {
    const chain = this.replicas.get(nodeId)?.chain ?? [];
    return this.accountStateForChain(chain).balances;
  }

  /**
   * Safety invariant check: true iff any two honest replicas have committed
   * different block IDs at the same sequence height (must always be false).
   */
  hasSafetyViolation(): boolean {
    const committedAtHeight = new Map<number, string>();
    for (const id of this.replicaIds) {
      if (this.network.strategyOf(id) !== "honest") continue;
      const r = this.replicas.get(id)!;
      for (const b of r.chain) {
        const existing = committedAtHeight.get(b.height);
        if (existing && existing !== b.id) return true;
        committedAtHeight.set(b.height, b.id);
      }
    }
    return false;
  }

  tamper(blockId: string, mutator: (txs: Tx[]) => void): { error: string; valid: boolean } {
    const target = this.allBlocks().find((b) => b.id === blockId);
    if (!target) return { error: "block not found", valid: false };
    const copy: Block = {
      ...target,
      txs: target.txs.map((t) => ({ ...t })),
      extra: { ...target.extra },
    };
    mutator(copy.txs);
    return this.verifyBlock(copy);
  }

  /**
   * Non-destructive tamper audit: apply transaction amount edits (or inject a
   * forged payment on an empty block) on a copy of `blockId`, recompute Merkle
   * root and SHA-256 hash, run `verifyBlock()`, and list broken descendants.
   */
  inspectTamper(blockId: string, edits: readonly TamperTxEdit[]): BlockTamperReport | null {
    const blocks = this.allBlocks();
    const target = blocks.find((b) => b.id === blockId);
    if (!target || target.parent === null) return null;

    const copy: Block = {
      ...target,
      txs: target.txs.map((t) => ({ ...t })),
      extra: { ...target.extra },
    };
    const diffs: TamperTxDiff[] = [];

    if (target.txs.length === 0) {
      const edit = edits.find((e) => e.txIndex === 0 && Number.isFinite(e.amount) && e.amount > 0);
      if (!edit) return null;
      const tamperedTxId = sha256Hex("forged", "attacker", edit.amount, 0);
      copy.txs.push({ id: tamperedTxId, from: "forged", to: "attacker", amount: edit.amount, nonce: 0 });
      diffs.push({
        txIndex: 0,
        from: "forged",
        to: "attacker",
        originalAmount: 0,
        tamperedAmount: edit.amount,
        originalTxId: "",
        tamperedTxId,
      });
    } else {
      const byIndex = new Map<number, number>();
      for (const edit of edits) {
        if (!Number.isInteger(edit.txIndex) || edit.txIndex < 0 || edit.txIndex >= target.txs.length) continue;
        if (!Number.isFinite(edit.amount) || edit.amount < 0) continue;
        const orig = target.txs[edit.txIndex];
        if (edit.amount === orig.amount) {
          byIndex.delete(edit.txIndex);
        } else {
          byIndex.set(edit.txIndex, edit.amount);
        }
      }
      if (byIndex.size === 0) return null;

      for (const [txIndex, amount] of [...byIndex.entries()].sort((a, b) => a[0] - b[0])) {
        const orig = target.txs[txIndex];
        const tamperedTxId = sha256Hex(orig.from, orig.to, amount, orig.nonce);
        copy.txs[txIndex] = { ...orig, amount, id: tamperedTxId };
        diffs.push({
          txIndex,
          from: orig.from,
          to: orig.to,
          originalAmount: orig.amount,
          tamperedAmount: amount,
          originalTxId: orig.id,
          tamperedTxId,
        });
      }
    }

    const originalMerkleRoot =
      (target.extra.merkleRoot as string | undefined) ?? merkleRoot(target.txs.map((t) => t.id));
    const tamperedMerkleRoot = merkleRoot(copy.txs.map((t) => t.id));
    const view = (copy.extra.view as number) ?? 0;
    const seq = (copy.extra.seq as number) ?? 0;
    const primaryId = (copy.extra.primaryId as number) ?? -1;
    const salt = (copy.extra.salt as number) ?? 0;
    const recomputedHash = this.computeBlockHash(
      copy.parent ?? "",
      copy.txs,
      view,
      seq,
      primaryId,
      copy.time,
      copy.height,
      salt,
    );
    const verification = this.verifyBlock(copy);

    const childrenOf = new Map<string, string[]>();
    for (const b of blocks) {
      if (!b.parent) continue;
      const list = childrenOf.get(b.parent) ?? [];
      list.push(b.id);
      childrenOf.set(b.parent, list);
    }
    const brokenDescendants: string[] = [];
    const seen = new Set<string>([blockId]);
    const queue = [...(childrenOf.get(blockId) ?? [])];
    while (queue.length > 0) {
      const id = queue.shift()!;
      if (seen.has(id)) continue;
      seen.add(id);
      brokenDescendants.push(id);
      for (const nextId of childrenOf.get(id) ?? []) {
        if (!seen.has(nextId)) queue.push(nextId);
      }
    }

    return {
      blockId,
      blockHeight: target.height,
      edits: diffs,
      originalMerkleRoot,
      tamperedMerkleRoot,
      originalHash: target.id,
      recomputedHash,
      verification,
      brokenDescendants,
    };
  }

  /** Record a tamper inspection action in the event log without mutating chain state. */
  recordTamperEvent(kind: "tampered" | "restored", data: Record<string, unknown>): void {
    this.log.event(kind === "tampered" ? "scenario.tamper" : "scenario.tamper-restored", data);
  }

  verifyBlock(block: Block): { error: string; valid: boolean } {
    if (block.id === this.genesisId) return { error: "", valid: true };
    for (const tx of block.txs) {
      const expected = sha256Hex(tx.from, tx.to, tx.amount, tx.nonce);
      if (expected !== tx.id) {
        return { error: "transaction content modified", valid: false };
      }
    }
    const view = (block.extra.view as number) ?? 0;
    const seq = (block.extra.seq as number) ?? 0;
    const primaryId = (block.extra.primaryId as number) ?? -1;
    const salt = (block.extra.salt as number) ?? 0;
    const recomputed = this.computeBlockHash(
      block.parent ?? "",
      block.txs,
      view,
      seq,
      primaryId,
      block.time,
      block.height,
      salt,
    );
    if (recomputed !== block.id) {
      return { error: "hash mismatch: content was modified after proposal", valid: false };
    }
    return { error: "", valid: true };
  }

  // ------------------------------------------------------------ internals

  private scheduleNextTx(): void {
    if (this.txArmed || this.txLambda <= 0) return;
    this.txArmed = true;
    const delay = (-Math.log(1 - this.rng.next()) / this.txLambda) * 1000;
    this.clock.schedule(delay, () => {
      this.txArmed = false;
      if (this.txLambda <= 0) return;
      this.emitTx();
      this.scheduleNextTx();
    });
  }

  private emitTx(): void {
    if (this.userAccounts.length < 2) return;
    const from = this.rng.pick(this.userAccounts)!;
    let to = this.rng.pick(this.userAccounts)!;
    if (to === from) {
      to = this.userAccounts[(this.userAccounts.indexOf(from) + 1) % this.userAccounts.length];
    }
    const amount = 1 + this.rng.int(9);
    const nonce = this.nextNonce.get(from) ?? 0;
    this.nextNonce.set(from, nonce + 1);
    const tx = this.makeTx(from, to, amount, nonce);
    this.mempool.push(tx);
    this.log.event("pbft.tx", { id: tx.id, from, to, amount });
  }

  private makeTx(from: string, to: string, amount: number, nonce: number): Tx {
    return { id: sha256Hex(from, to, amount, nonce), from, to, amount, nonce };
  }

  private scheduleProposal(primaryId: number, view: number, seq: number, delayMs: number): void {
    this.clock.schedule(delayMs, () => {
      const r = this.replicas.get(primaryId);
      if (!r) return;
      if (r.view !== view || r.seq !== seq || r.inViewChange) return;
      if (this.primaryOf(r.view) !== primaryId) return;
      this.propose(primaryId);
    });
  }

  private propose(primaryId: number): void {
    const r = this.replicas.get(primaryId);
    if (!r || !this.network.isOnline(primaryId)) return;
    const strategy = this.network.strategyOf(primaryId) ?? "honest";
    if (strategy === "crash" || strategy === "silent") return;

    const key = `${r.view}:${r.seq}`;
    if (r.proposedKeys.has(key)) return;
    r.proposedKeys.add(key);

    if (strategy === "lie") {
      // Broadcast a forged block whose hash does not match its header.
      const base = this.buildBlock(r, 0);
      const forged: Block = { ...base, id: sha256Hex("pbft-forged", base.id) };
      this.log.event("pbft.pre-prepare", {
        primary: primaryId,
        view: r.view,
        seq: r.seq,
        blockId: forged.id,
        malicious: "lie",
      });
      this.network.broadcast(primaryId, "pbft.pre-prepare", {
        view: r.view,
        seq: r.seq,
        block: forged,
      } satisfies PrePrepareMsg);
      return;
    }

    if (strategy === "equivocate") {
      // Split peers with two conflicting valid blocks for the same (view, seq).
      const blockA = this.buildBlock(r, 0);
      const blockB = this.buildBlock(r, 1);
      this.log.event("pbft.equivocate-proposal", {
        primary: primaryId,
        view: r.view,
        seq: r.seq,
        blockA: blockA.id,
        blockB: blockB.id,
      });
      const peers = this.replicaIds.filter((id) => id !== primaryId);
      for (let i = 0; i < peers.length; i++) {
        const chosen = i % 2 === 0 ? blockA : blockB;
        this.network.send(primaryId, peers[i], "pbft.pre-prepare", {
          view: r.view,
          seq: r.seq,
          block: chosen,
        } satisfies PrePrepareMsg);
      }
      return;
    }

    const block = this.buildBlock(r, 0);
    const msg: PrePrepareMsg = { view: r.view, seq: r.seq, block };
    this.log.event("pbft.pre-prepare", {
      primary: primaryId,
      view: r.view,
      seq: r.seq,
      blockId: block.id,
    });
    this.onPrePrepare(primaryId, primaryId, msg);
    this.network.broadcast(primaryId, "pbft.pre-prepare", msg);
  }

  private buildBlock(primary: ReplicaState, salt: number): Block {
    const parent = primary.chain[primary.chain.length - 1];
    const height = parent.height + 1;
    const time = this.clock.time;
    const txs = this.selectTxs(primary.chain);
    const root = merkleRoot(txs.map((t) => t.id));
    const id = this.computeBlockHash(
      parent.id,
      txs,
      primary.view,
      primary.seq,
      primary.id,
      time,
      height,
      salt,
    );
    return {
      id,
      height,
      parent: parent.id,
      creator: `leader-${primary.id}`,
      txs,
      time,
      extra: { view: primary.view, seq: primary.seq, primaryId: primary.id, merkleRoot: root, salt },
    };
  }

  private handleMessage(from: number, to: number, kind: string, payload: unknown): void {
    const r = this.replicas.get(to);
    if (!r || !this.network.isOnline(to)) return;

    if (kind === "pbft.pre-prepare") {
      this.onPrePrepare(from, to, payload as PrePrepareMsg);
    } else if (kind === "pbft.prepare") {
      this.onPrepare(from, to, payload as VoteMsg);
    } else if (kind === "pbft.commit") {
      this.onCommit(from, to, payload as VoteMsg);
    } else if (kind === "pbft.view-change") {
      this.onViewChange(from, to, payload as ViewChangeMsg);
    } else if (kind === "pbft.new-view") {
      this.onNewView(from, to, payload as NewViewMsg);
    }
  }

  private catchUpTo(r: ReplicaState, targetSeq: number): void {
    while (r.seq < targetSeq) {
      const committed = this.committedBySeq.get(r.seq);
      if (!committed) break;
      const tip = r.chain[r.chain.length - 1];
      if (committed.parent !== tip.id) break;
      r.chain.push(committed);
      r.committedSeqs.add(r.seq);
      const bView = (committed.extra.view as number) ?? 0;
      if (bView > r.view) {
        r.view = bView;
        r.viewChangeTarget = bView;
        r.inViewChange = false;
      }
      r.seq++;
    }
  }

  private onPrePrepare(from: number, to: number, msg: PrePrepareMsg): void {
    const r = this.replicas.get(to)!;
    const strategy = this.network.strategyOf(to) ?? "honest";
    if (strategy === "crash" || strategy === "silent") return;
    if (from !== this.primaryOf(msg.view)) return;

    // Catch up committed blocks and view if this replica missed NEW-VIEW or recovered behind.
    if (msg.seq > r.seq) this.catchUpTo(r, msg.seq);
    if (msg.view > r.view && this.validViews.has(msg.view)) {
      r.view = msg.view;
      r.viewChangeTarget = msg.view;
      r.inViewChange = false;
      r.phase = "idle";
      this.armViewChangeTimer(to, this.viewChangeTimeoutMs);
    }
    if (msg.view !== r.view || msg.seq !== r.seq || r.inViewChange) return;

    const { valid, error } = this.verifyBlock(msg.block);
    const tip = r.chain[r.chain.length - 1];
    if (!valid || msg.block.parent !== tip.id || msg.block.height !== msg.seq) {
      this.metrics.inc("pbft.rejected");
      this.log.event("pbft.rejected", {
        node: to,
        from,
        view: msg.view,
        seq: msg.seq,
        reason: valid ? "parent/height mismatch" : error,
      });
      return;
    }

    const key = `${msg.view}:${msg.seq}`;
    const existing = r.prePrepares.get(key);
    if (existing && existing.id !== msg.block.id) {
      // Conflicting pre-prepare from primary for same (view, seq): ignore & let view change fire.
      this.metrics.inc("pbft.equivocations-detected");
      return;
    }
    r.prePrepares.set(key, msg.block);
    if (r.phase === "idle" || r.phase === "committed") {
      r.phase = "pre-prepared";
    }

    if (r.prepareSent.has(key)) return;
    r.prepareSent.add(key);

    if (strategy === "lie") {
      // Send a bogus digest so honest nodes never count it toward the real block.
      const bogus: VoteMsg = {
        view: msg.view,
        seq: msg.seq,
        blockId: sha256Hex("lie-prepare", to, msg.seq),
      };
      this.network.broadcast(to, "pbft.prepare", bogus);
      return;
    }

    if (strategy === "equivocate") {
      // Broadcast two conflicting invalid digests so equivocating backups are discarded by honest quorums.
      const voteA: VoteMsg = {
        view: msg.view,
        seq: msg.seq,
        blockId: sha256Hex("equivocate-prepare-a", to, msg.seq),
      };
      const voteB: VoteMsg = {
        view: msg.view,
        seq: msg.seq,
        blockId: sha256Hex("equivocate-prepare-b", to, msg.seq),
      };
      this.network.broadcast(to, "pbft.prepare", voteA);
      this.network.broadcast(to, "pbft.prepare", voteB);
      return;
    }

    const vote: VoteMsg = { view: msg.view, seq: msg.seq, blockId: msg.block.id };
    this.onPrepare(to, to, vote);
    this.network.broadcast(to, "pbft.prepare", vote);
  }

  private onPrepare(from: number, to: number, msg: VoteMsg): void {
    const r = this.replicas.get(to)!;
    const strategy = this.network.strategyOf(to) ?? "honest";
    if (strategy === "crash" || strategy === "silent") return;
    if (msg.view !== r.view || msg.seq !== r.seq || r.inViewChange) return;

    const voteKey = `${msg.view}:${msg.seq}:${msg.blockId}`;
    let voters = r.prepares.get(voteKey);
    if (!voters) {
      voters = new Set();
      r.prepares.set(voteKey, voters);
    }
    voters.add(from);

    const ppKey = `${msg.view}:${msg.seq}`;
    const block = r.prePrepares.get(ppKey);
    if (!block || block.id !== msg.blockId) return;

    // Need 2f + 1 matching PREPAREs to enter the `prepared` state and broadcast COMMIT.
    if (voters.size >= this.quorumSize && !r.commitSent.has(ppKey)) {
      r.commitSent.add(ppKey);
      r.phase = "prepared";
      this.log.event("pbft.prepared", {
        node: to,
        view: msg.view,
        seq: msg.seq,
        blockId: msg.blockId,
        votes: voters.size,
      });

      if (strategy === "lie" || strategy === "equivocate") {
        this.network.broadcast(to, "pbft.commit", {
          view: msg.view,
          seq: msg.seq,
          blockId: sha256Hex(`${strategy}-commit`, to, msg.seq),
        } satisfies VoteMsg);
        return;
      }

      const commitVote: VoteMsg = { view: msg.view, seq: msg.seq, blockId: msg.blockId };
      this.onCommit(to, to, commitVote);
      this.network.broadcast(to, "pbft.commit", commitVote);
    }
  }

  private onCommit(from: number, to: number, msg: VoteMsg): void {
    const r = this.replicas.get(to)!;
    const strategy = this.network.strategyOf(to) ?? "honest";
    if (strategy === "crash" || strategy === "silent") return;

    if (msg.seq > r.seq) this.catchUpTo(r, msg.seq);
    if (msg.view !== r.view || msg.seq !== r.seq || r.committedSeqs.has(msg.seq)) return;

    const voteKey = `${msg.view}:${msg.seq}:${msg.blockId}`;
    let voters = r.commits.get(voteKey);
    if (!voters) {
      voters = new Set();
      r.commits.set(voteKey, voters);
    }
    voters.add(from);

    const ppKey = `${msg.view}:${msg.seq}`;
    const block = r.prePrepares.get(ppKey);
    if (!block || block.id !== msg.blockId) return;

    // Need 2f + 1 matching COMMITs for immediate deterministic finality.
    if (voters.size >= this.quorumSize) {
      r.committedSeqs.add(msg.seq);
      r.chain.push(block);
      r.phase = "committed";
      r.seq++;
      r.inViewChange = false;

      if (!this.committedBySeq.has(msg.seq)) {
        this.committedBySeq.set(msg.seq, block);
      }

      if (!this.finalMarked.has(msg.seq)) {
        this.finalMarked.add(msg.seq);
        const finalityMs = this.clock.time - block.time;
        this.metrics.inc("pbft.blocks");
        this.metrics.inc("pbft.finalized");
        this.metrics.record("pbft.finality-ms", finalityMs, this.clock.time);
        this.log.event("pbft.finalized", {
          view: msg.view,
          seq: msg.seq,
          blockId: block.id,
          afterMs: Math.round(finalityMs),
        });
      }

      // Schedule next proposal if this replica is the primary, and reset view-change timer.
      if (this.primaryOf(r.view) === to) {
        this.scheduleProposal(to, r.view, r.seq, this.proposalIntervalMs);
      }
      this.armViewChangeTimer(to, this.proposalIntervalMs + this.viewChangeTimeoutMs);
    }
  }

  private armViewChangeTimer(nodeId: number, delayMs: number): void {
    const r = this.replicas.get(nodeId);
    if (!r) return;
    const token = ++r.timerToken;
    const expectedSeq = r.seq;
    this.clock.schedule(delayMs, () => {
      if (r.timerToken !== token) return;
      if (!this.network.isOnline(nodeId)) {
        // Re-check later in case node recovers.
        this.armViewChangeTimer(nodeId, this.viewChangeTimeoutMs);
        return;
      }
      const strategy = this.network.strategyOf(nodeId) ?? "honest";
      if (strategy === "crash" || strategy === "silent" || strategy === "lie" || strategy === "equivocate") return;
      if (r.seq !== expectedSeq) return; // progress already made
      this.startViewChange(nodeId);
    });
  }

  private startViewChange(nodeId: number): void {
    const r = this.replicas.get(nodeId)!;
    const nextView = r.inViewChange ? r.viewChangeTarget + 1 : r.view + 1;
    r.inViewChange = true;
    r.viewChangeTarget = nextView;
    r.phase = "view-change";

    this.log.event("pbft.view-change-start", {
      node: nodeId,
      fromView: r.view,
      toView: nextView,
      seq: r.seq,
    });

    const msg: ViewChangeMsg = { newView: nextView, lastSeq: r.chain.length - 1 };
    this.onViewChange(nodeId, nodeId, msg);
    this.network.broadcast(nodeId, "pbft.view-change", msg);

    // Re-arm timer in case the new primary is also faulty or quorum cannot form.
    this.armViewChangeTimer(nodeId, this.viewChangeTimeoutMs);
  }

  private onViewChange(from: number, to: number, msg: ViewChangeMsg): void {
    const r = this.replicas.get(to)!;
    const strategy = this.network.strategyOf(to) ?? "honest";
    if (strategy === "crash" || strategy === "silent" || strategy === "lie" || strategy === "equivocate") return;
    const senderStrategy = this.network.strategyOf(from) ?? "honest";
    if (senderStrategy === "crash" || senderStrategy === "silent" || senderStrategy === "lie" || senderStrategy === "equivocate") return;
    if (msg.newView <= r.view) return;

    let voters = r.viewChangeVotes.get(msg.newView);
    if (!voters) {
      voters = new Set();
      r.viewChangeVotes.set(msg.newView, voters);
    }
    voters.add(from);

    // Castro-Liskov view-change amplification: upon seeing f + 1 VIEW-CHANGE votes
    // for a higher view, immediately join that view so all honest replicas synchronize.
    const ampThreshold = Math.max(1, this.maxFaults + 1);
    if (voters.size >= ampThreshold && msg.newView > r.viewChangeTarget) {
      r.inViewChange = true;
      r.viewChangeTarget = msg.newView;
      r.phase = "view-change";
      voters.add(to);
      const joinMsg: ViewChangeMsg = { newView: msg.newView, lastSeq: r.chain.length - 1 };
      this.network.broadcast(to, "pbft.view-change", joinMsg);
      this.armViewChangeTimer(to, this.viewChangeTimeoutMs);
    }

    // If this replica is the new primary and has collected 2f + 1 VIEW-CHANGE messages,
    // broadcast NEW-VIEW and take over as leader.
    if (
      this.primaryOf(msg.newView) === to &&
      voters.size >= this.quorumSize &&
      !r.newViewSent.has(msg.newView)
    ) {
      r.newViewSent.add(msg.newView);
      this.validViews.add(msg.newView);
      // Carry forward the highest committed sequence across the quorum (models Castro-Liskov P-set).
      let maxCommitted = msg.lastSeq;
      for (const s of this.committedBySeq.keys()) if (s > maxCommitted) maxCommitted = s;
      if (maxCommitted + 1 > r.seq) this.catchUpTo(r, maxCommitted + 1);
      const nv: NewViewMsg = { newView: msg.newView, seq: r.seq };
      this.metrics.inc("pbft.view-changes");
      this.log.event("pbft.new-view", {
        primary: to,
        newView: msg.newView,
        seq: r.seq,
        votes: voters.size,
      });
      this.onNewView(to, to, nv);
      this.network.broadcast(to, "pbft.new-view", nv);
    }
  }

  private onNewView(from: number, to: number, msg: NewViewMsg): void {
    const r = this.replicas.get(to)!;
    const strategy = this.network.strategyOf(to) ?? "honest";
    if (strategy === "crash" || strategy === "silent") return;
    if (from !== this.primaryOf(msg.newView)) return;
    if (msg.newView <= r.view) return;

    if (msg.seq > r.seq) this.catchUpTo(r, msg.seq);
    r.view = msg.newView;
    r.inViewChange = false;
    r.viewChangeTarget = msg.newView;
    r.phase = "idle";

    this.armViewChangeTimer(to, this.viewChangeTimeoutMs);
    if (this.primaryOf(r.view) === to) {
      // New primary proposes promptly to restore liveness.
      this.scheduleProposal(to, r.view, r.seq, 10);
    }
  }

  private selectTxs(chain: Block[]): Tx[] {
    const account = this.accountStateForChain(chain);
    const balances = account.balances;
    const nextNonces = account.nextNonces;
    const chosen: Tx[] = [];

    for (const tx of this.mempool) {
      if (chosen.length >= this.maxBlockTx) break;
      if (chosen.some((c) => c.id === tx.id)) continue;
      const next = nextNonces.get(tx.from) ?? 0;
      if (tx.nonce !== next) continue;
      if ((balances.get(tx.from) ?? 0) < tx.amount) continue;
      chosen.push(tx);
      balances.set(tx.from, (balances.get(tx.from) ?? 0) - tx.amount);
      nextNonces.set(tx.from, tx.nonce + 1);
    }
    return chosen;
  }

  private accountStateForChain(chain: Block[]): AccountState {
    const balances = new Map(this.genesisBalances);
    const nextNonces = new Map<string, number>();
    for (const b of chain) {
      for (const tx of b.txs) {
        balances.set(tx.to, (balances.get(tx.to) ?? 0) + tx.amount);
        balances.set(tx.from, (balances.get(tx.from) ?? 0) - tx.amount);
        nextNonces.set(tx.from, tx.nonce + 1);
      }
    }
    return { balances, nextNonces };
  }

  private computeBlockHash(
    parentId: string,
    txs: Tx[],
    view: number,
    seq: number,
    primaryId: number,
    time: number,
    height: number,
    salt: number,
  ): string {
    const root = merkleRoot(txs.map((t) => t.id));
    return sha256Hex(parentId, root, view, seq, primaryId, time, height, salt);
  }
}
