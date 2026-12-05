/**
 * Proof-of-Stake (Casper-lite) consensus engine.
 *
 * Model (aligned with Lec04, Buterin & Griffith "Casper FFG", Kiayias et al. "Ouroboros"):
 * - Time is divided into fixed-length slots grouped into epochs (`epochSlots` per epoch).
 * - Each slot deterministically selects one proposer weighted by active (non-slashed) stake.
 * - Validators attest to their preferred branch (LMD-GHOST-lite fork choice) and cast
 *   Casper FFG checkpoint votes `(sourceEpoch -> targetEpoch)` for epoch boundary blocks.
 * - A checkpoint receiving >= 2/3 of total active stake becomes JUSTIFIED; when two
 *   consecutive epochs are justified via a supermajority link (targetEpoch === sourceEpoch + 1),
 *   the source checkpoint and all its ancestors become FINALIZED (irreversible).
 * - Slashing: equivocating validators (double-proposing in the same slot or double-voting
 *   for conflicting targets in the same epoch) have their stake burned and are ejected from
 *   the active validator set when `slashingEnabled` is true.
 * - Nothing-at-Stake: when `nothingAtStake` is enabled and slashing is off, validators vote
 *   on all competing fork tips simultaneously, amplifying fork persistence and delaying finality.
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

export interface PosValidator {
  id: number;
  /** Initial staked coins (determines proposer probability & voting weight). */
  stake: number;
  /** Account address that receives block rewards. */
  address: string;
}

export interface PosValidatorState {
  id: number;
  address: string;
  initialStake: number;
  stake: number;
  slashed: boolean;
  slashedReason?: string;
}

export interface PosCheckpoint {
  epoch: number;
  blockId: string;
  height: number;
}

export interface PosAttestation {
  validatorId: number;
  slot: number;
  blockId: string;
  sourceEpoch: number;
  sourceId: string;
  targetEpoch: number;
  targetId: string;
  /** Cast while penalties were off under nothing-at-stake (must not retroactively slash honest validators). */
  noPenalty?: boolean;
  /** Explicit malicious equivocation attempt (always slashable when slashing is enabled). */
  malicious?: boolean;
}

export interface PosCheckpointStatus {
  epoch: number;
  /** Checkpoint block (first block of the epoch on the viewed chain); null if the epoch has none yet. */
  blockId: string | null;
  height: number | null;
  justified: boolean;
  finalized: boolean;
  /** Largest active stake that voted a supermajority link into this checkpoint. */
  votedStake: number;
  totalStake: number;
}

export interface PosConfig {
  seed: number;
  validators: PosValidator[];
  /** Virtual time per slot in ms (e.g. 500). */
  slotMs: number;
  /** Number of slots per epoch (e.g. 4). */
  epochSlots: number;
  /** Mean background transactions per second (0 = quiet). */
  txLambda: number;
  blockReward: number;
  maxBlockTx: number;
  genesisBalances: Record<string, number>;
  /** Network: latency, jitter, drop rate. */
  latencyMs: number;
  jitterMs: number;
  dropRate: number;
  /** Enforce slashing for equivocation (double-proposal / double-vote). Default: true. */
  slashingEnabled?: boolean;
  /** Fraction of stake burned on slashing (0..1). Default: 0.5. */
  slashFraction?: number;
  /**
   * When true (and slashingEnabled is false), validators vote on all competing
   * fork tips at the current frontier instead of committing to a single branch.
   */
  nothingAtStake?: boolean;
  /** When true, record per-message network events in the log. */
  verbose?: boolean;
}

interface ChainNode {
  block: Block;
  children: string[];
}

interface AccountState {
  balances: Map<string, number>;
  nextNonces: Map<string, number>;
}

interface ValidatorView {
  head: string;
  /** Known valid block ids received by this validator. */
  knownBlocks: Set<string>;
  /** Latest attested block id per validator (for LMD-GHOST fork choice). */
  latestVotes: Map<number, string>;
  /** Highest justified checkpoint known to this validator. */
  justified: PosCheckpoint;
  /** Highest finalized checkpoint known to this validator. */
  finalized: PosCheckpoint;
  /** All justified checkpoints keyed by epoch -> Set<blockId>. */
  justifiedByEpoch: Map<number, Set<string>>;
  /**
   * Casper FFG votes seen: key = `${sourceEpoch}:${sourceId}->${targetEpoch}:${targetId}`,
   * value = Set of validator IDs.
   */
  ffgVotes: Map<string, Set<number>>;
  /**
   * Track each validator's vote per targetEpoch to detect double-voting:
   * key = `${validatorId}:${targetEpoch}` -> targetId.
   */
  seenTargetVotes: Map<string, string>;
  /**
   * Track proposals per slot to detect double-proposing:
   * key = `${proposerId}:${slot}` -> blockId.
   */
  seenProposals: Map<string, string>;
  /** Whether this validator already voted for a target in `targetEpoch` (honest guard). */
  ownEpochVote: Map<number, string>;
}

const COINBASE = "COINBASE";

export class PosEngine {
  readonly clock: Clock;
  readonly log: SimLog;
  readonly metrics: Metrics;
  readonly network: Network;
  readonly rng: Rng;

  /** Block tree: id -> { block, children }. */
  readonly tree = new Map<string, ChainNode>();
  readonly genesisId: string;
  readonly mempool: Tx[] = [];

  private readonly validatorStates = new Map<number, PosValidatorState>();
  private readonly validatorOrder: number[] = [];
  private readonly views = new Map<number, ValidatorView>();
  private readonly finalMarked = new Set<string>();
  private readonly noPenaltyVotes = new Set<string>();
  private readonly genesisBalances = new Map<string, number>();
  private readonly userAccounts: string[] = [];
  private readonly nextNonce = new Map<string, number>();

  private readonly slotMs: number;
  private readonly epochSlots: number;
  private readonly blockReward: number;
  private readonly maxBlockTx: number;
  private readonly slashFraction: number;
  private txLambda: number;
  private txArmed = false;
  private slashingEnabled: boolean;
  private nothingAtStake: boolean;
  private currentSlot = 0;

  constructor(cfg: PosConfig) {
    if (cfg.validators.length === 0) {
      throw new Error("PosEngine requires at least one validator");
    }
    this.clock = new Clock();
    this.log = new SimLog(this.clock, cfg.verbose ?? false);
    this.metrics = new Metrics();
    this.rng = new Rng(cfg.seed);
    this.slotMs = Math.max(10, cfg.slotMs);
    this.epochSlots = Math.max(1, cfg.epochSlots);
    this.blockReward = cfg.blockReward;
    this.maxBlockTx = cfg.maxBlockTx;
    this.txLambda = cfg.txLambda;
    this.slashingEnabled = cfg.slashingEnabled ?? true;
    this.slashFraction = Math.min(1, Math.max(0, cfg.slashFraction ?? 0.5));
    this.nothingAtStake = cfg.nothingAtStake ?? false;

    for (const [addr, bal] of Object.entries(cfg.genesisBalances)) {
      this.genesisBalances.set(addr, bal);
      this.userAccounts.push(addr);
      this.nextNonce.set(addr, 0);
    }
    for (const v of cfg.validators) {
      this.validatorStates.set(v.id, {
        id: v.id,
        address: v.address,
        initialStake: v.stake,
        stake: v.stake,
        slashed: false,
      });
      this.validatorOrder.push(v.id);
      if (!this.nextNonce.has(v.address)) this.nextNonce.set(v.address, 0);
    }

    this.network = new Network(this.clock, this.log, this.rng.derive(1), {
      nodes: cfg.validators.map((v) => ({
        id: v.id,
        name: `val-${v.id}`,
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
      id: sha256Hex("consensuslab-pos-genesis", cfg.seed),
      height: 0,
      parent: null,
      creator: "genesis",
      txs: [],
      time: 0,
      extra: { slot: 0, epoch: 0, proposerId: -1 },
    };
    this.tree.set(genesis.id, { block: genesis, children: [] });
    this.genesisId = genesis.id;
    this.finalMarked.add(genesis.id);

    const genesisCp: PosCheckpoint = { epoch: 0, blockId: genesis.id, height: 0 };
    for (const v of cfg.validators) {
      const justifiedByEpoch = new Map<number, Set<string>>();
      justifiedByEpoch.set(0, new Set([genesis.id]));
      this.views.set(v.id, {
        head: genesis.id,
        knownBlocks: new Set([genesis.id]),
        latestVotes: new Map(),
        justified: { ...genesisCp },
        finalized: { ...genesisCp },
        justifiedByEpoch,
        ffgVotes: new Map(),
        seenTargetVotes: new Map(),
        seenProposals: new Map(),
        ownEpochVote: new Map(),
      });
    }

    this.log.event("pos.init", {
      seed: cfg.seed,
      validators: cfg.validators.length,
      slotMs: this.slotMs,
      epochSlots: this.epochSlots,
      slashingEnabled: this.slashingEnabled,
      nothingAtStake: this.nothingAtStake,
    });

    this.scheduleNextTx();
    this.scheduleNextSlot();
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
    this.network.setStrategy(id, strategy);
    if (strategy === "crash") {
      this.network.crash(id);
    } else if (!this.network.isOnline(id)) {
      this.network.recover(id);
    }
    this.log.event("scenario.strategy", { node: id, strategy });
  }

  setTxLambda(lambda: number): void {
    this.txLambda = Math.max(0, lambda);
    this.log.event("scenario.tx-lambda", { lambda: this.txLambda });
    if (this.txLambda > 0 && !this.txArmed) this.scheduleNextTx();
  }

  setSlashingEnabled(enabled: boolean): void {
    this.slashingEnabled = enabled;
    this.log.event("scenario.slashing", { enabled });
  }

  setNothingAtStake(enabled: boolean): void {
    this.nothingAtStake = enabled;
    this.log.event("scenario.nothing-at-stake", { enabled });
  }

  /**
   * Immediately trigger a double-vote equivocation by `validatorId` in the
   * current epoch (handy for one-click UI attack playground demos and tests).
   */
  triggerEquivocation(validatorId: number): boolean {
    const st = this.validatorStates.get(validatorId);
    const view = this.views.get(validatorId);
    if (!st || !view || st.slashed || !this.network.isOnline(validatorId)) return false;

    const epoch = Math.max(1, this.epochOfSlot(Math.max(1, this.currentSlot)));
    const targetA = this.checkpointForEpoch(view.head, epoch) ?? view.head;
    const fakeTargetB = sha256Hex("equivocate-fork", validatorId, epoch, this.clock.time);

    const noPenalty = !this.slashingEnabled;
    if (noPenalty) this.noPenaltyVotes.add(`${validatorId}:${epoch}`);

    const voteA: PosAttestation = {
      validatorId,
      slot: Math.max(1, this.currentSlot),
      blockId: view.head,
      sourceEpoch: view.justified.epoch,
      sourceId: view.justified.blockId,
      targetEpoch: epoch,
      targetId: targetA,
      noPenalty,
      malicious: !noPenalty,
    };
    const voteB: PosAttestation = {
      validatorId,
      slot: Math.max(1, this.currentSlot),
      blockId: fakeTargetB,
      sourceEpoch: view.justified.epoch,
      sourceId: view.justified.blockId,
      targetEpoch: epoch,
      targetId: fakeTargetB,
      noPenalty,
      malicious: !noPenalty,
    };

    this.log.event("pos.equivocation-attempt", {
      validator: validatorId,
      epoch,
      targetA,
      targetB: fakeTargetB,
    });
    this.network.broadcast(validatorId, "pos.attestation", voteA);
    this.network.broadcast(validatorId, "pos.attestation", voteB);
    return true;
  }

  // ----------------------------------------------------------- inspection

  get slot(): number {
    return this.currentSlot;
  }

  get epoch(): number {
    return this.epochOfSlot(this.currentSlot);
  }

  epochOfSlot(slot: number): number {
    return slot <= 0 ? 0 : Math.floor((slot - 1) / this.epochSlots) + 1;
  }

  /** Virtual milliseconds per slot. */
  get slotDurationMs(): number {
    return this.slotMs;
  }

  /** Slots per epoch. */
  get slotsPerEpoch(): number {
    return this.epochSlots;
  }

  get isSlashingEnabled(): boolean {
    return this.slashingEnabled;
  }

  get isNothingAtStake(): boolean {
    return this.nothingAtStake;
  }

  /** True once `blockId` lies at or below some finalized checkpoint. */
  isFinal(blockId: string): boolean {
    return this.finalMarked.has(blockId);
  }

  /**
   * Read-only Casper FFG summary for `nodeId`'s view: for each epoch on its
   * current chain, the checkpoint block, whether it is justified or finalized,
   * and the best supermajority-link stake that voted for it.
   */
  checkpointStatus(nodeId = this.validatorOrder[0]): PosCheckpointStatus[] {
    const view = this.views.get(nodeId);
    if (!view) return [];
    const totalStake = this.totalActiveStake();
    const out: PosCheckpointStatus[] = [];
    const lastEpoch = this.epochOfSlot(this.currentSlot);
    for (let epoch = 1; epoch <= lastEpoch; epoch++) {
      const blockId = this.checkpointForEpoch(view.head, epoch);
      if (!blockId) {
        out.push({ epoch, blockId: null, height: null, justified: false, finalized: false, votedStake: 0, totalStake });
        continue;
      }
      let votedStake = 0;
      for (const [key, voters] of view.ffgVotes) {
        if (!key.endsWith(`->${epoch}:${blockId}`)) continue;
        let s = 0;
        for (const vid of voters) {
          const vs = this.validatorStates.get(vid);
          if (vs && !vs.slashed && vs.stake > 0) s += vs.stake;
        }
        votedStake = Math.max(votedStake, s);
      }
      out.push({
        epoch,
        blockId,
        height: this.tree.get(blockId)?.block.height ?? null,
        justified: view.justifiedByEpoch.get(epoch)?.has(blockId) ?? false,
        finalized: view.finalized.epoch >= epoch && this.finalMarked.has(blockId),
        votedStake,
        totalStake,
      });
    }
    return out;
  }

  validators(): PosValidatorState[] {
    return this.validatorOrder.map((id) => ({ ...this.validatorStates.get(id)! }));
  }

  totalActiveStake(): number {
    let sum = 0;
    for (const v of this.validatorStates.values()) {
      if (!v.slashed && v.stake > 0) sum += v.stake;
    }
    return sum;
  }

  justifiedCheckpoint(nodeId = this.validatorOrder[0]): PosCheckpoint {
    return { ...(this.views.get(nodeId)?.justified ?? { epoch: 0, blockId: this.genesisId, height: 0 }) };
  }

  finalizedCheckpoint(nodeId = this.validatorOrder[0]): PosCheckpoint {
    return { ...(this.views.get(nodeId)?.finalized ?? { epoch: 0, blockId: this.genesisId, height: 0 }) };
  }

  chainOf(nodeId: number): Block[] {
    const head = this.views.get(nodeId)?.head ?? this.genesisId;
    const out: Block[] = [];
    let cur = this.tree.get(head);
    while (cur) {
      out.push(cur.block);
      cur = cur.block.parent ? this.tree.get(cur.block.parent) : undefined;
    }
    return out.reverse();
  }

  headOf(nodeId: number): Block | undefined {
    const head = this.views.get(nodeId)?.head;
    return head ? this.tree.get(head)?.block : undefined;
  }

  balancesAt(nodeId: number): Map<string, number> {
    return this.accountStateAt(this.views.get(nodeId)?.head ?? this.genesisId).balances;
  }

  allBlocks(): Block[] {
    return [...this.tree.values()].map((n) => n.block).sort((a, b) => a.height - b.height);
  }

  /** Tamper demo: mutate a copy of a block and verify hash integrity. */
  tamper(blockId: string, mutator: (txs: Tx[]) => void): { error: string; valid: boolean } {
    const node = this.tree.get(blockId);
    if (!node) return { error: "block not found", valid: false };
    const copy: Block = {
      ...node.block,
      txs: node.block.txs.map((t) => ({ ...t })),
      extra: { ...node.block.extra },
    };
    mutator(copy.txs);
    return this.verifyBlock(copy);
  }

  /**
   * Non-destructive tamper audit: apply one or more transaction amount edits on
   * a copy of `blockId`, recompute Merkle root and SHA-256 block hash, run
   * `verifyBlock()`, and list all descendant blocks invalidated by the broken
   * parent hash link.
   */
  inspectTamper(blockId: string, edits: readonly TamperTxEdit[]): BlockTamperReport | null {
    const node = this.tree.get(blockId);
    if (!node || node.block.parent === null) return null;

    const byIndex = new Map<number, number>();
    for (const edit of edits) {
      if (!Number.isInteger(edit.txIndex) || edit.txIndex < 0 || edit.txIndex >= node.block.txs.length) continue;
      if (!Number.isFinite(edit.amount) || edit.amount < 0) continue;
      const orig = node.block.txs[edit.txIndex];
      if (edit.amount === orig.amount) {
        byIndex.delete(edit.txIndex);
      } else {
        byIndex.set(edit.txIndex, edit.amount);
      }
    }
    if (byIndex.size === 0) return null;

    const copy: Block = {
      ...node.block,
      txs: node.block.txs.map((t) => ({ ...t })),
      extra: { ...node.block.extra },
    };
    const diffs: TamperTxDiff[] = [];
    for (const [txIndex, amount] of [...byIndex.entries()].sort((a, b) => a[0] - b[0])) {
      const orig = node.block.txs[txIndex];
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

    const originalMerkleRoot =
      (node.block.extra.merkleRoot as string | undefined) ?? merkleRoot(node.block.txs.map((t) => t.id));
    const tamperedMerkleRoot = merkleRoot(copy.txs.map((t) => t.id));
    const slot = (copy.extra.slot as number) ?? 0;
    const epoch = (copy.extra.epoch as number) ?? 0;
    const proposerId = (copy.extra.proposerId as number) ?? -1;
    const salt = (copy.extra.salt as number) ?? 0;
    const recomputedHash = this.computeBlockHash(
      copy.parent ?? "",
      copy.txs,
      slot,
      epoch,
      proposerId,
      copy.time,
      copy.height,
      salt,
    );
    const verification = this.verifyBlock(copy);

    const brokenDescendants: string[] = [];
    const seen = new Set<string>([blockId]);
    const queue = [...node.children];
    while (queue.length > 0) {
      const id = queue.shift()!;
      if (seen.has(id)) continue;
      seen.add(id);
      brokenDescendants.push(id);
      const childNode = this.tree.get(id);
      if (childNode) {
        for (const nextId of childNode.children) {
          if (!seen.has(nextId)) queue.push(nextId);
        }
      }
    }

    return {
      blockId,
      blockHeight: node.block.height,
      edits: diffs,
      originalMerkleRoot,
      tamperedMerkleRoot,
      originalHash: node.block.id,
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
    const slot = (block.extra.slot as number) ?? 0;
    const epoch = (block.extra.epoch as number) ?? 0;
    const proposerId = (block.extra.proposerId as number) ?? -1;
    const salt = (block.extra.salt as number) ?? 0;
    const recomputed = this.computeBlockHash(
      block.parent ?? "",
      block.txs,
      slot,
      epoch,
      proposerId,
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
    this.log.event("pos.tx", { id: tx.id, from, to, amount });
  }

  private makeTx(from: string, to: string, amount: number, nonce: number): Tx {
    return { id: sha256Hex(from, to, amount, nonce), from, to, amount, nonce };
  }

  private scheduleNextSlot(): void {
    this.clock.schedule(this.slotMs, () => {
      this.runSlot();
      this.scheduleNextSlot();
    });
  }

  private selectProposer(slot: number): number | null {
    const active: PosValidatorState[] = [];
    for (const id of this.validatorOrder) {
      const st = this.validatorStates.get(id)!;
      if (!st.slashed && st.stake > 0) active.push(st);
    }
    if (active.length === 0) return null;
    const slotRng = this.rng.derive(100, slot);
    const idx = slotRng.weightedIndex(active.map((v) => v.stake));
    return active[idx].id;
  }

  private runSlot(): void {
    this.currentSlot++;
    const slot = this.currentSlot;
    const epoch = this.epochOfSlot(slot);
    const proposerId = this.selectProposer(slot);
    if (proposerId === null) {
      this.metrics.inc("pos.missed-slots");
      this.log.event("pos.slot-missed", { slot, epoch, reason: "no-active-validators" });
      return;
    }

    const strategy = this.network.strategyOf(proposerId) ?? "honest";
    const online = this.network.isOnline(proposerId);

    if (!online || strategy === "crash" || strategy === "silent") {
      this.metrics.inc("pos.missed-slots");
      this.log.event("pos.slot-missed", { slot, epoch, proposer: proposerId, reason: strategy });
    } else if (strategy === "lie") {
      // Broadcast a corrupted block that fails verification.
      const fake = this.buildBlock(proposerId, slot, epoch, 0);
      const corrupted: Block = { ...fake, id: sha256Hex("forged", fake.id) };
      this.log.event("pos.block-proposed", {
        proposer: proposerId,
        slot,
        epoch,
        height: corrupted.height,
        id: corrupted.id,
        malicious: "lie",
      });
      this.network.broadcast(proposerId, "pos.block", corrupted);
    } else if (strategy === "equivocate") {
      // Double-propose: two distinct valid blocks at the same slot sent to different peers.
      const blockA = this.buildBlock(proposerId, slot, epoch, 0);
      const blockB = this.buildBlock(proposerId, slot, epoch, 1);
      this.insertBlock(blockA);
      this.insertBlock(blockB);
      this.metrics.inc("pos.blocks", 2);
      this.log.event("pos.equivocation-proposal", {
        proposer: proposerId,
        slot,
        epoch,
        blockA: blockA.id,
        blockB: blockB.id,
      });
      this.acceptBlockLocally(proposerId, blockA);
      // Send both blocks (split first, then cross-gossip) so honest peers detect double-proposal.
      const peers = this.validatorOrder.filter((id) => id !== proposerId);
      for (let i = 0; i < peers.length; i++) {
        this.network.send(proposerId, peers[i], "pos.block", i % 2 === 0 ? blockA : blockB);
        this.network.send(proposerId, peers[i], "pos.block", i % 2 === 0 ? blockB : blockA);
      }
    } else {
      const block = this.buildBlock(proposerId, slot, epoch, 0);
      this.insertBlock(block);
      this.metrics.inc("pos.blocks");
      this.log.event("pos.block-proposed", {
        proposer: proposerId,
        slot,
        epoch,
        height: block.height,
        id: block.id,
      });
      this.acceptBlockLocally(proposerId, block);
      this.network.broadcast(proposerId, "pos.block", block);
    }

    // Schedule attestations halfway through the slot so the proposal has time to propagate.
    const attestDelay = Math.min(Math.floor(this.slotMs * 0.45), Math.max(10, this.slotMs - 10));
    this.clock.schedule(attestDelay, () => this.runAttestations(slot, epoch));
  }

  private buildBlock(proposerId: number, slot: number, epoch: number, salt: number): Block {
    const view = this.views.get(proposerId)!;
    const tipId = view.head;
    const parent = this.tree.get(tipId)!.block;
    const height = parent.height + 1;
    const time = this.clock.time;
    const txs = this.selectTxs(proposerId, tipId, height);
    const root = merkleRoot(txs.map((t) => t.id));
    const id = this.computeBlockHash(tipId, txs, slot, epoch, proposerId, time, height, salt);
    const st = this.validatorStates.get(proposerId)!;
    return {
      id,
      height,
      parent: tipId,
      creator: st.address,
      txs,
      time,
      extra: { slot, epoch, proposerId, merkleRoot: root, salt },
    };
  }

  private insertBlock(block: Block): void {
    if (this.tree.has(block.id)) return;
    this.tree.set(block.id, { block, children: [] });
    if (block.parent) {
      this.tree.get(block.parent)?.children.push(block.id);
    }
  }

  private runAttestations(slot: number, epoch: number): void {
    for (const id of this.validatorOrder) {
      const st = this.validatorStates.get(id)!;
      if (st.slashed || st.stake <= 0 || !this.network.isOnline(id)) continue;
      const strategy = this.network.strategyOf(id) ?? "honest";
      if (strategy === "crash" || strategy === "silent") continue;

      const view = this.views.get(id)!;

      // Nothing-at-stake mode (when slashing is disabled): vote on ALL competing frontier tips.
      if (this.nothingAtStake && !this.slashingEnabled) {
        const tips = this.competingTipsFor(id);
        if (tips.length > 1) {
          this.metrics.inc("pos.nothing-at-stake.votes", tips.length);
          this.noPenaltyVotes.add(`${id}:${epoch}`);
          for (const tipId of tips) {
            const targetId = this.checkpointForEpoch(tipId, epoch) ?? tipId;
            if (!view.ownEpochVote.has(epoch)) view.ownEpochVote.set(epoch, targetId);
            const att: PosAttestation = {
              validatorId: id,
              slot,
              blockId: tipId,
              sourceEpoch: view.justified.epoch,
              sourceId: view.justified.blockId,
              targetEpoch: epoch,
              targetId,
              noPenalty: true,
            };
            this.processAttestation(id, att);
            this.network.broadcast(id, "pos.attestation", att);
          }
          continue;
        }
      }

      // Equivocating validator intentionally double-votes on a conflicting target in the same epoch.
      if (strategy === "equivocate") {
        const targetA = this.checkpointForEpoch(view.head, epoch) ?? view.head;
        const fakeTargetB = sha256Hex("double-vote", id, epoch, slot);
        const attA: PosAttestation = {
          validatorId: id,
          slot,
          blockId: view.head,
          sourceEpoch: view.justified.epoch,
          sourceId: view.justified.blockId,
          targetEpoch: epoch,
          targetId: targetA,
          malicious: true,
        };
        const attB: PosAttestation = {
          validatorId: id,
          slot,
          blockId: fakeTargetB,
          sourceEpoch: view.justified.epoch,
          sourceId: view.justified.blockId,
          targetEpoch: epoch,
          targetId: fakeTargetB,
          malicious: true,
        };
        this.processAttestation(id, attA);
        this.network.broadcast(id, "pos.attestation", attA);
        this.network.broadcast(id, "pos.attestation", attB);
        continue;
      }

      // Honest validator: pick single canonical target for this epoch and never double-vote.
      const candidateTarget = this.checkpointForEpoch(view.head, epoch);
      if (!candidateTarget) continue; // no block yet in this epoch

      const previousTarget = view.ownEpochVote.get(epoch) ?? view.seenTargetVotes.get(`${id}:${epoch}`);
      // Honest Casper guard: if we already voted for a target in this epoch, keep voting for it
      // (never slash ourselves by switching target mid-epoch).
      const targetId = previousTarget ?? candidateTarget;
      view.ownEpochVote.set(epoch, targetId);

      const att: PosAttestation = {
        validatorId: id,
        slot,
        blockId: view.head,
        sourceEpoch: view.justified.epoch,
        sourceId: view.justified.blockId,
        targetEpoch: epoch,
        targetId,
      };
      this.processAttestation(id, att);
      this.network.broadcast(id, "pos.attestation", att);
    }
  }

  /**
   * Checkpoint block for `epoch` along the chain ending at `tipId`:
   * the earliest (lowest-height) block on that chain whose `extra.epoch === epoch`.
   */
  private checkpointForEpoch(tipId: string, epoch: number): string | null {
    let cur = this.tree.get(tipId);
    let found: string | null = null;
    while (cur) {
      const bEpoch = (cur.block.extra.epoch as number) ?? 0;
      if (bEpoch === epoch) {
        found = cur.block.id;
      } else if (bEpoch < epoch) {
        break;
      }
      cur = cur.block.parent ? this.tree.get(cur.block.parent) : undefined;
    }
    return found;
  }

  /** Frontier tips known to validator `id` that descend from its finalized checkpoint. */
  private competingTipsFor(nodeId: number): string[] {
    const view = this.views.get(nodeId)!;
    const finalizedId = view.finalized.blockId;
    const tips: string[] = [];
    let maxHeight = 0;
    for (const blockId of view.knownBlocks) {
      const node = this.tree.get(blockId);
      if (!node) continue;
      // Only leaf blocks in this validator's known set that descend from finalized.
      const hasKnownChild = node.children.some((c) => view.knownBlocks.has(c));
      if (hasKnownChild) continue;
      if (!this.isDescendant(blockId, finalizedId)) continue;
      tips.push(blockId);
      if (node.block.height > maxHeight) maxHeight = node.block.height;
    }
    // Return tips within one epoch of maxHeight so competing forks both receive votes.
    return tips.filter(
      (id) => (this.tree.get(id)?.block.height ?? 0) >= Math.max(1, maxHeight - this.epochSlots),
    );
  }

  private handleMessage(from: number, to: number, kind: string, payload: unknown): void {
    // Sync Casper checkpoint certificates between reachable peers (e.g. after partition heal).
    this.syncCheckpointsFromPeer(from, to);
    if (kind === "pos.block") {
      this.receiveBlock(from, to, payload as Block);
    } else if (kind === "pos.attestation") {
      this.processAttestation(to, payload as PosAttestation);
    }
  }

  private syncCheckpointsFromPeer(from: number, to: number): void {
    const src = this.views.get(from);
    const dst = this.views.get(to);
    if (!src || !dst) return;
    let advanced = false;
    if (
      src.justified.epoch > dst.justified.epoch &&
      this.isDescendant(src.justified.blockId, dst.finalized.blockId)
    ) {
      dst.justified = { ...src.justified };
      let set = dst.justifiedByEpoch.get(src.justified.epoch);
      if (!set) {
        set = new Set();
        dst.justifiedByEpoch.set(src.justified.epoch, set);
      }
      set.add(src.justified.blockId);
      this.markAncestorsKnown(dst, src.justified.blockId);
      advanced = true;
    }
    if (
      src.finalized.epoch > dst.finalized.epoch &&
      this.isDescendant(src.finalized.blockId, dst.finalized.blockId)
    ) {
      dst.finalized = { ...src.finalized };
      let set = dst.justifiedByEpoch.get(src.finalized.epoch);
      if (!set) {
        set = new Set();
        dst.justifiedByEpoch.set(src.finalized.epoch, set);
      }
      set.add(src.finalized.blockId);
      this.markAncestorsKnown(dst, src.finalized.blockId);
      advanced = true;
    }
    if (advanced) {
      this.updateForkChoice(to);
    }
  }

  private markAncestorsKnown(view: ValidatorView, blockId: string): void {
    let cur = this.tree.get(blockId);
    while (cur && !view.knownBlocks.has(cur.block.id)) {
      view.knownBlocks.add(cur.block.id);
      cur = cur.block.parent ? this.tree.get(cur.block.parent) : undefined;
    }
  }

  private receiveBlock(from: number, to: number, block: Block): void {
    const { valid, error } = this.verifyBlock(block);
    if (!valid) {
      this.metrics.inc("pos.rejected");
      this.log.event("pos.block-rejected", { from, to, id: block.id, reason: error });
      return;
    }
    if (!this.tree.has(block.id)) {
      this.insertBlock(block);
    }
    const view = this.views.get(to);
    if (!view) return;

    // Detect proposer equivocation: two distinct valid blocks from the same proposer at the same slot.
    const proposerId = block.extra.proposerId as number;
    const slot = block.extra.slot as number;
    const propKey = `${proposerId}:${slot}`;
    const prevProp = view.seenProposals.get(propKey);
    if (prevProp && prevProp !== block.id) {
      this.handleEquivocationDetected(proposerId, "double-proposal", {
        slot,
        blockA: prevProp,
        blockB: block.id,
        detectedBy: to,
      });
    } else {
      view.seenProposals.set(propKey, block.id);
    }

    this.acceptBlockLocally(to, block);
  }

  private acceptBlockLocally(nodeId: number, block: Block): void {
    const view = this.views.get(nodeId);
    if (!view) return;

    // Also ensure all ancestors of `block` are marked known (simulates block sync on partition heal).
    let cur: ChainNode | undefined = this.tree.get(block.id);
    while (cur && !view.knownBlocks.has(cur.block.id)) {
      view.knownBlocks.add(cur.block.id);
      cur = cur.block.parent ? this.tree.get(cur.block.parent) : undefined;
    }

    // Record fork observation if another known block exists at the same height.
    const headBlock = this.tree.get(view.head)?.block;
    if (headBlock && block.height === headBlock.height && block.id !== headBlock.id) {
      this.metrics.inc("pos.forks");
      this.log.event("pos.fork-observed", {
        node: nodeId,
        height: block.height,
        a: headBlock.id,
        b: block.id,
      });
    }

    this.updateForkChoice(nodeId);
  }

  private processAttestation(nodeId: number, att: PosAttestation): void {
    const view = this.views.get(nodeId);
    const voter = this.validatorStates.get(att.validatorId);
    if (!view || !voter || voter.slashed || voter.stake <= 0) return;

    this.metrics.inc("pos.attestations");

    // Casper FFG Slashing Condition 1: double-voting for two distinct targets in the same epoch.
    const voteKey = `${att.validatorId}:${att.targetEpoch}`;
    const prevTarget = view.seenTargetVotes.get(voteKey);
    if (prevTarget && prevTarget !== att.targetId) {
      const wasNoPenalty = Boolean(att.noPenalty) || this.noPenaltyVotes.has(voteKey);
      const isHonest = (this.network.strategyOf(att.validatorId) ?? "honest") === "honest";
      if (this.slashingEnabled && wasNoPenalty && isHonest && !att.malicious) {
        return;
      }
      this.handleEquivocationDetected(att.validatorId, "double-vote", {
        epoch: att.targetEpoch,
        targetA: prevTarget,
        targetB: att.targetId,
        detectedBy: nodeId,
      });
      if (this.slashingEnabled) return;
    } else {
      view.seenTargetVotes.set(voteKey, att.targetId);
    }

    // Update LMD-GHOST latest vote only if this validator has received the block.
    if (view.knownBlocks.has(att.blockId)) {
      view.latestVotes.set(att.validatorId, att.blockId);
      this.updateForkChoice(nodeId);
    }

    // Record FFG supermajority link vote only if target block is known locally and source is justified.
    if (!view.knownBlocks.has(att.targetId)) return;
    if (att.targetEpoch <= att.sourceEpoch) return;
    const justifiedAtSource = view.justifiedByEpoch.get(att.sourceEpoch);
    if (!justifiedAtSource || !justifiedAtSource.has(att.sourceId)) return;
    if (!this.isDescendant(att.targetId, att.sourceId)) return;

    const linkKey = `${att.sourceEpoch}:${att.sourceId}->${att.targetEpoch}:${att.targetId}`;
    let voters = view.ffgVotes.get(linkKey);
    if (!voters) {
      voters = new Set();
      view.ffgVotes.set(linkKey, voters);
    }
    voters.add(att.validatorId);

    // Check 2/3 supermajority of total active stake: 3 * voteStake >= 2 * totalActiveStake.
    const totalStake = this.totalActiveStake();
    if (totalStake <= 0) return;
    let votedStake = 0;
    for (const vid of voters) {
      const vs = this.validatorStates.get(vid);
      if (vs && !vs.slashed && vs.stake > 0) votedStake += vs.stake;
    }

    if (votedStake * 3 >= totalStake * 2) {
      // Target checkpoint is JUSTIFIED.
      let set = view.justifiedByEpoch.get(att.targetEpoch);
      if (!set) {
        set = new Set();
        view.justifiedByEpoch.set(att.targetEpoch, set);
      }
      const newlyJustified = !set.has(att.targetId);
      set.add(att.targetId);

      const targetBlock = this.tree.get(att.targetId)!.block;
      if (att.targetEpoch > view.justified.epoch) {
        view.justified = {
          epoch: att.targetEpoch,
          blockId: att.targetId,
          height: targetBlock.height,
        };
      }
      if (newlyJustified) {
        this.metrics.inc("pos.justified");
        this.log.event("pos.checkpoint-justified", {
          node: nodeId,
          epoch: att.targetEpoch,
          blockId: att.targetId,
          height: targetBlock.height,
          votedStake,
          totalStake,
        });
      }

      // Casper FFG finality rule: consecutive supermajority link (targetEpoch === sourceEpoch + 1)
      // finalizes the source checkpoint and all its ancestors.
      if (att.targetEpoch === att.sourceEpoch + 1 && att.sourceEpoch > view.finalized.epoch) {
        const sourceBlock = this.tree.get(att.sourceId)!.block;
        view.finalized = {
          epoch: att.sourceEpoch,
          blockId: att.sourceId,
          height: sourceBlock.height,
        };
        this.log.event("pos.checkpoint-finalized", {
          node: nodeId,
          epoch: att.sourceEpoch,
          blockId: att.sourceId,
          height: sourceBlock.height,
        });
        this.markAncestorsFinalized(att.sourceId);
        this.updateForkChoice(nodeId);
      }
    }
  }

  private markAncestorsFinalized(blockId: string): void {
    const newlyFinal: Block[] = [];
    let cur = this.tree.get(blockId);
    while (cur && !this.finalMarked.has(cur.block.id)) {
      this.finalMarked.add(cur.block.id);
      newlyFinal.push(cur.block);
      cur = cur.block.parent ? this.tree.get(cur.block.parent) : undefined;
    }
    newlyFinal.reverse();
    for (const b of newlyFinal) {
      const finalityMs = this.clock.time - b.time;
      this.metrics.inc("pos.finalized");
      this.metrics.record("pos.finality-ms", finalityMs, this.clock.time);
      this.log.event("pos.finalized", {
        id: b.id,
        height: b.height,
        afterMs: Math.round(finalityMs),
      });
    }
  }

  private handleEquivocationDetected(
    offenderId: number,
    reason: string,
    details: Record<string, unknown>,
  ): void {
    const st = this.validatorStates.get(offenderId);
    if (!st || st.slashed) return;
    if (!this.slashingEnabled) {
      if (reason === "double-vote" && typeof details.epoch === "number") {
        this.noPenaltyVotes.add(`${offenderId}:${details.epoch}`);
      }
      this.metrics.inc("pos.equivocations-unpunished");
      this.log.event("pos.equivocation-unpunished", {
        validator: offenderId,
        reason,
        ...details,
      });
      return;
    }

    const burned = Math.round(st.stake * this.slashFraction);
    st.stake = Math.max(0, st.stake - burned);
    st.slashed = true;
    st.slashedReason = reason;
    this.metrics.inc("pos.slashings");
    this.metrics.inc("pos.stake-burned", burned);
    this.log.event("pos.slashed", {
      validator: offenderId,
      reason,
      burned,
      remainingStake: st.stake,
      ...details,
    });
  }

  /**
   * LMD-GHOST-lite fork choice anchored at `view.finalized.blockId`:
   * chooses the known leaf descending from finalized with the highest
   * cumulative stake weight from latest validator votes, breaking ties
   * by block height, then lexicographically smaller block id.
   */
  private updateForkChoice(nodeId: number): void {
    const view = this.views.get(nodeId);
    if (!view) return;
    const finalizedId = view.finalized.blockId;

    // Collect candidate leaf tips descending from finalizedId.
    const candidates: string[] = [];
    for (const bid of view.knownBlocks) {
      const node = this.tree.get(bid);
      if (!node) continue;
      const hasKnownChild = node.children.some((c) => view.knownBlocks.has(c));
      if (hasKnownChild) continue;
      if (this.isDescendant(bid, finalizedId)) candidates.push(bid);
    }
    if (candidates.length === 0) return;

    // Score each candidate by total active stake whose latest vote lies on its branch.
    let bestId = candidates[0];
    let bestWeight = -1;
    let bestHeight = -1;

    for (const cid of candidates) {
      let weight = 0;
      for (const [vid, votedBlockId] of view.latestVotes) {
        const vs = this.validatorStates.get(vid);
        if (!vs || vs.slashed || vs.stake <= 0) continue;
        if (this.isDescendant(cid, votedBlockId)) {
          weight += vs.stake;
        }
      }
      const height = this.tree.get(cid)?.block.height ?? 0;
      const better =
        weight > bestWeight ||
        (weight === bestWeight && height > bestHeight) ||
        (weight === bestWeight && height === bestHeight && cid < bestId);
      if (better) {
        bestId = cid;
        bestWeight = weight;
        bestHeight = height;
      }
    }

    if (bestId === view.head) return;

    const oldHead = view.head;
    if (!this.isDescendant(bestId, oldHead)) {
      // Reorg to a competing branch.
      const oldBranch = this.ancestorsOf(oldHead);
      const newSet = new Set(this.ancestorsOf(bestId));
      const forkIdx = oldBranch.findIndex((id) => newSet.has(id));
      const dropped = forkIdx > 0 ? oldBranch.slice(0, forkIdx) : [];
      if (dropped.length > 0) {
        this.metrics.inc("pos.reorgs");
        this.log.event("pos.reorg", {
          node: nodeId,
          depth: dropped.length,
          dropped,
          newHead: bestId,
          newHeight: bestHeight,
        });
        // Return orphaned user txs back to mempool.
        const keptTxIds = new Set<string>();
        for (const bid of newSet) {
          for (const tx of this.tree.get(bid)?.block.txs ?? []) keptTxIds.add(tx.id);
        }
        for (const bid of dropped) {
          for (const tx of this.tree.get(bid)?.block.txs ?? []) {
            if (tx.from === COINBASE || keptTxIds.has(tx.id)) continue;
            if (!this.mempool.some((m) => m.id === tx.id)) this.mempool.push(tx);
          }
        }
      }
    }

    view.head = bestId;
  }

  private ancestorsOf(blockId: string): string[] {
    const out: string[] = [];
    let cur = this.tree.get(blockId);
    while (cur) {
      out.push(cur.block.id);
      cur = cur.block.parent ? this.tree.get(cur.block.parent) : undefined;
    }
    return out;
  }

  private isDescendant(blockId: string, ancestorId: string): boolean {
    if (blockId === ancestorId) return true;
    const ancestorH = this.tree.get(ancestorId)?.block.height ?? 0;
    let cur = this.tree.get(blockId);
    while (cur && cur.block.height >= ancestorH) {
      if (cur.block.id === ancestorId) return true;
      cur = cur.block.parent ? this.tree.get(cur.block.parent) : undefined;
    }
    return false;
  }

  private selectTxs(proposerId: number, tipId: string, nextHeight: number): Tx[] {
    const account = this.accountStateAt(tipId);
    const balances = account.balances;
    const nextNonces = account.nextNonces;
    const chosen: Tx[] = [];

    for (const tx of this.mempool) {
      if (chosen.length >= this.maxBlockTx) break;
      if (chosen.some((c) => c.id === tx.id)) continue;
      if (this.txError(tx, balances, nextNonces)) continue;
      chosen.push(tx);
      balances.set(tx.from, (balances.get(tx.from) ?? 0) - tx.amount);
      nextNonces.set(tx.from, tx.nonce + 1);
    }

    const st = this.validatorStates.get(proposerId)!;
    chosen.push(this.makeTx(COINBASE, st.address, this.blockReward, nextHeight));
    return chosen;
  }

  private txError(
    tx: Tx,
    balances: Map<string, number>,
    nextNonces: Map<string, number>,
  ): string | null {
    if (tx.from === COINBASE) return null;
    const next = nextNonces.get(tx.from) ?? 0;
    if (tx.nonce !== next) return "nonce mismatch";
    if ((balances.get(tx.from) ?? 0) < tx.amount) return "insufficient balance";
    return null;
  }

  private accountStateAt(tipId: string): AccountState {
    const balances = new Map(this.genesisBalances);
    const nextNonces = new Map<string, number>();
    const branch: Block[] = [];
    let cur = this.tree.get(tipId);
    while (cur) {
      branch.push(cur.block);
      cur = cur.block.parent ? this.tree.get(cur.block.parent) : undefined;
    }
    branch.reverse();
    for (const b of branch) {
      for (const tx of b.txs) {
        balances.set(tx.to, (balances.get(tx.to) ?? 0) + tx.amount);
        if (tx.from !== COINBASE) {
          balances.set(tx.from, (balances.get(tx.from) ?? 0) - tx.amount);
          nextNonces.set(tx.from, tx.nonce + 1);
        }
      }
    }
    return { balances, nextNonces };
  }

  private computeBlockHash(
    parentId: string,
    txs: Tx[],
    slot: number,
    epoch: number,
    proposerId: number,
    time: number,
    height: number,
    salt: number,
  ): string {
    const root = merkleRoot(txs.map((t) => t.id));
    return sha256Hex(parentId, root, slot, epoch, proposerId, time, height, salt);
  }
}
