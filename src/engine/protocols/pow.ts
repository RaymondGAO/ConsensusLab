/**
 * Proof-of-Work (Nakamoto) engine.
 *
 * Model (aligned with Lec04/05):
 * - Each miner node has a hash rate; block discovery is an exponential
 *   (Poisson) process whose mean is 2^difficultyBits / hashRate, i.e.
 *   the time to try ~2^bits nonces.
 * - Mining performs a REAL hash puzzle: the engine iterates nonces and
 *   checks sha256(prevHash | merkleRoot | nonce | time | height | bits)
 *   against target 2^(256-bits).
 * - The chain is stored as a tree; each node follows the longest valid
 *   chain (Nakamoto consensus) and reorganizes when a longer branch wins.
 * - Transactions use an account model with per-sender nonces, so a
 *   51% double-spend visibly reverses a real payment.
 */
import { Clock } from "../kernel/clock";
import { hashMeetsTarget, merkleRoot, sha256Hex } from "../kernel/hash";
import { SimLog } from "../kernel/log";
import { Metrics } from "../kernel/metrics";
import { Network } from "../kernel/network";
import { Rng } from "../kernel/rng";
import type { Block, BlockTamperReport, ByzantineStrategy, TamperTxDiff, TamperTxEdit, Tx } from "../kernel/types";

export interface PoWMiner {
  id: number;
  hashrate: number;
  /** Address that receives block rewards. */
  address: string;
}

export interface PoWConfig {
  seed: number;
  miners: PoWMiner[];
  /** Number of leading zero bits required (target = 2^(256-bits)). */
  difficultyBits: number;
  /** Mean transactions arriving per second of virtual time. */
  txLambda: number;
  blockReward: number;
  maxBlockTx: number;
  /** Initial balances of user accounts. */
  genesisBalances: Record<string, number>;
  /** Network: latency, jitter, drop rate. */
  latencyMs: number;
  jitterMs: number;
  dropRate: number;
  /** Attacker releases its private chain when it is this many blocks ahead. */
  releaseThreshold?: number;
  /** Safety cap on nonce attempts per mining event (avoids pathological stalls). */
  maxMineAttempts?: number;
  /** When true, record per-message network events in the log. */
  verbose?: boolean;
}

interface ChainNode {
  block: Block;
  children: string[];
}

interface NodeView {
  /** Id of the block at the tip of this node's current best chain. */
  head: string;
}

interface AccountState {
  balances: Map<string, number>;
  /** Next expected nonce per sender on this chain (0 = no tx sent yet). */
  nextNonces: Map<string, number>;
}

export interface MinerInfo {
  lastHash: string | null;
  id: number;
  address: string;
  hashrate: number;
  /** Fraction of total network hashrate (0..1). */
  share: number;
  strategy: ByzantineStrategy;
  /** Block id this miner is extending (its hidden tip when withholding). */
  buildingOn: string;
  buildingOnHeight: number;
  /** Head of the public chain this node follows. */
  followingHead: string;
}

interface AttackBase {
  attacker: number;
  paymentTxId: string;
  secretTxId: string;
  amount: number;
  victim: string;
}

export type AttackStatus =
  | { stage: "idle" }
  | ({ stage: "payment-pending" } & AttackBase)
  | ({ stage: "payment-confirmed"; confirmations: number; paymentHeight: number } & AttackBase)
  | ({
      stage: "racing";
      publicHeight: number;
      privateHeight: number;
      /** Private height at which the attacker auto-publishes. */
      releaseAt: number;
      confirmations: number;
    } & AttackBase)
  | ({ stage: "succeeded" } & AttackBase);

export const COINBASE = "COINBASE";
export const FINALITY_DEPTH = 6;

export class PowEngine {
  readonly clock: Clock;
  readonly log: SimLog;
  readonly metrics: Metrics;
  readonly network: Network;
  readonly rng: Rng;

  /** Block tree: id -> { block, children }. */
  readonly tree = new Map<string, ChainNode>();
  readonly genesisId: string;

  /** Shared transaction pool (documented simplification: global mempool). */
  readonly mempool: Tx[] = [];

  private readonly miners = new Map<number, PoWMiner>();
  private readonly views = new Map<number, NodeView>();
  private readonly finalMarked = new Set<string>();
  private readonly orphanedIds = new Set<string>();

  private readonly genesisBalances = new Map<string, number>();
  private readonly userAccounts: string[] = [];
  /** Next nonce to hand out per sender (mempool-level). */
  private nextNonce = new Map<string, number>();

  /** Selfish-mining attacker bookkeeping (strategy = "withhold"). */
  private attackerPrivateTip = new Map<number, string>();
  /** Txs an attacker keeps out of the mempool to double-spend with. */
  private attackerStash = new Map<number, Tx[]>();
  /** Pending double-spend pair: public tx -> conflicting tx (same nonce). */
  private lastHashes = new Map<number, string>();
  private doubleSpend: { publicTx: Tx; secretTx: Tx; attacker: number } | null = null;
  /** Most recent double-spend (kept after completion, for the UI only). */
  private lastDoubleSpend: { publicTx: Tx; secretTx: Tx; attacker: number } | null = null;

  private difficultyBits: number;
  private readonly blockReward: number;
  private readonly maxBlockTx: number;
  private txLambda: number;
  private txArmed = false;
  private readonly releaseThreshold: number;
  private readonly maxMineAttempts: number;

  constructor(cfg: PoWConfig) {
    this.clock = new Clock();
    this.log = new SimLog(this.clock, cfg.verbose ?? false);
    this.metrics = new Metrics();
    this.rng = new Rng(cfg.seed);
    this.difficultyBits = cfg.difficultyBits;
    this.blockReward = cfg.blockReward;
    this.maxBlockTx = cfg.maxBlockTx;
    this.txLambda = cfg.txLambda;
    this.releaseThreshold = cfg.releaseThreshold ?? 2;
    this.maxMineAttempts = cfg.maxMineAttempts ?? Math.pow(2, cfg.difficultyBits) * 32;

    for (const [addr, bal] of Object.entries(cfg.genesisBalances)) {
      this.genesisBalances.set(addr, bal);
      this.userAccounts.push(addr);
      this.nextNonce.set(addr, 0);
    }
    for (const m of cfg.miners) {
      this.miners.set(m.id, m);
      if (!this.nextNonce.has(m.address)) this.nextNonce.set(m.address, 0);
    }

    this.network = new Network(this.clock, this.log, this.rng.derive(1), {
      nodes: cfg.miners.map((m) => ({
        id: m.id,
        lastHash: this.lastHashes.get(m.id) ?? null,
        name: `miner-${m.id}`,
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
      id: sha256Hex("consensuslab-pow-genesis", cfg.seed),
      height: 0,
      parent: null,
      creator: "genesis",
      txs: [],
      time: 0,
      extra: { difficultyBits: this.difficultyBits },
    };
    this.tree.set(genesis.id, { block: genesis, children: [] });
    this.genesisId = genesis.id;
    for (const m of cfg.miners) {
      this.views.set(m.id, { head: genesis.id });
      this.attackerPrivateTip.set(m.id, genesis.id);
    }

    this.log.event("pow.init", {
      seed: cfg.seed,
      miners: cfg.miners.length,
      difficultyBits: cfg.difficultyBits,
    });
    this.scheduleNextTx();
    for (const m of cfg.miners) this.scheduleMine(m.id);
  }

  // ------------------------------------------------------------- control

  /** Advance the simulation by one event. */
  step(): boolean {
    return this.clock.step();
  }

  /** Run until virtual time reaches `untilMs`. */
  run(untilMs: number): void {
    this.clock.runUntil(untilMs);
  }

  // ----------------------------------------------------------- scenarios

  /** Inject a Byzantine strategy for a miner node (attack playground). */
  setStrategy(id: number, strategy: ByzantineStrategy): void {
    const prev = this.network.strategyOf(id);
    this.network.setStrategy(id, strategy);
    if (strategy === "crash") {
      this.network.crash(id);
    } else if (!this.network.isOnline(id)) {
      this.network.recover(id);
    }
    this.log.event("scenario.strategy", { node: id, strategy });
    if (strategy === "withhold") {
      let tip = this.views.get(id)?.head ?? this.genesisId;
      // If a double-spend is pending, fork from BEFORE the block that
      // included the public payment (wherever it is in the tree), so the
      // secret tx conflicts with the public branch.
      if (this.doubleSpend && this.doubleSpend.attacker === id) {
        tip = this.forkPointBefore(this.doubleSpend.publicTx.id, tip);
      }
      this.attackerPrivateTip.set(id, tip);
    }
    if ((prev === "crash" || prev === "silent") && strategy !== "crash" && strategy !== "silent") {
      this.scheduleMine(id);
    }
  }

  /**
   * Parent of the block containing `txId`, searched across the whole
   * tree; falls back to `head` if the tx has not been mined yet.
   */
  private forkPointBefore(txId: string, head: string): string {
    for (const node of this.tree.values()) {
      if (node.block.txs.some((t) => t.id === txId)) {
        return node.block.parent ?? this.genesisId;
      }
    }
    return head;
  }

  /**
   * Classic double-spend setup: a public tx paying `to` is broadcast,
   * while a conflicting tx (same nonce, same coins) is kept in the
   * attacker's stash and only mined on the attacker's private chain.
   */
  prepareDoubleSpend(attackerId: number, to: string, amount: number): Tx | null {
    const miner = this.miners.get(attackerId);
    if (!miner) return null;
    // The attacker must actually own the coins on its current chain.
    const state = this.accountStateAt(this.views.get(attackerId)?.head ?? this.genesisId);
    const balance = state.balances.get(miner.address) ?? 0;
    if (balance < amount) {
      this.log.event("scenario.insufficient-funds", {
        attacker: attackerId,
        balance,
        amount,
      });
      return null;
    }
    const from = miner.address;
    const nonce = this.nextNonce.get(from) ?? 0;
    this.nextNonce.set(from, nonce + 1);
    const publicTx = this.makeTx(from, to, amount, nonce);
    const secretTx = this.makeTx(from, from, amount, nonce);
    this.mempool.push(publicTx);
    const stash = this.attackerStash.get(attackerId) ?? [];
    stash.push(secretTx);
    this.attackerStash.set(attackerId, stash);
    this.doubleSpend = { publicTx, secretTx, attacker: attackerId };
    this.lastDoubleSpend = this.doubleSpend;
    this.log.event("scenario.double-spend", {
      attacker: attackerId,
      publicTx: publicTx.id,
      secretTx: secretTx.id,
      amount,
    });
    return publicTx;
  }

  /**
   * Force the withholding attacker to release its private chain — but only
   * if it is actually longer than the public chain. Releasing early must
   * NOT abandon the attack: the attacker keeps withholding until its
   * branch overtakes the public one (or auto-release fires at +2).
   */
  releasePrivateChain(attackerId: number): "released" | "not-ahead" {
    const tip = this.attackerPrivateTip.get(attackerId);
    const pubHead = this.longestPublicHead(attackerId);
    const privH = tip ? (this.tree.get(tip)?.block.height ?? 0) : 0;
    const pubH = this.tree.get(pubHead)?.block.height ?? 0;
    if (!tip || privH <= pubH) {
      this.log.event("pow.release-skipped", {
        miner: attackerId,
        privateHeight: privH,
        publicHeight: pubH,
      });
      return "not-ahead";
    }
    this.publishBranch(attackerId, tip);
    return "released";
  }

  /**
   * Tamper demo: return a modified copy of a block (without recomputing
   * its hash) and the verification error, proving hash-based integrity.
   */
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
   * Non-destructive cryptographic tamper inspection: applies one or more
   * transaction amount edits on a copy of `blockId`, recomputes the affected
   * tx IDs, Merkle root, and block hash, runs `verifyBlock()`, and lists all
   * descendant blocks whose parent hash chain is invalidated.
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
    const bits = (copy.extra.difficultyBits as number) ?? this.difficultyBits;
    const recomputedHash = this.computeBlockHash(
      copy.parent ?? "",
      tamperedMerkleRoot,
      copy.extra.nonce as number,
      copy.time,
      copy.height,
      bits,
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

  /** Record a tamper inspection action in the structured event log without mutating chain state. */
  recordTamperEvent(kind: "tampered" | "restored", data: Record<string, unknown>): void {
    this.log.event(kind === "tampered" ? "scenario.tamper" : "scenario.tamper-restored", data);
  }

  /** Full validation of a candidate block against target and hash. */
  verifyBlock(block: Block): { error: string; valid: boolean } {
    // Transaction ids are content hashes: any modified field or duplicate tx is detected.
    const seenTxIds = new Set<string>();
    for (const tx of block.txs) {
      if (seenTxIds.has(tx.id)) {
        return { error: "duplicate transaction in block", valid: false };
      }
      seenTxIds.add(tx.id);
      const expected = sha256Hex(tx.from, tx.to, tx.amount, tx.nonce);
      if (expected !== tx.id) {
        return { error: "transaction content modified", valid: false };
      }
    }
    const computedRoot = merkleRoot(block.txs.map((tx) => tx.id));
    const bits = (block.extra.difficultyBits as number) ?? this.difficultyBits;
    const recomputed = this.computeBlockHash(
      block.parent ?? "",
      computedRoot,
      block.extra.nonce as number,
      block.time,
      block.height,
      bits,
    );
    if (recomputed !== block.id) {
      return { error: "hash mismatch: content was modified after mining", valid: false };
    }
    if (typeof block.extra.merkleRoot === "string" && block.extra.merkleRoot !== computedRoot) {
      return { error: "merkle root mismatch", valid: false };
    }
    if (!hashMeetsTarget(block.id, bits)) {
      return { error: "hash does not meet difficulty target", valid: false };
    }
    return { error: "", valid: true };
  }

  /** Blocks on the chain a node currently follows (genesis -> head). */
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

  /** The block at a node's chain tip. */
  headOf(nodeId: number): Block | undefined {
    const head = this.views.get(nodeId)?.head;
    return head ? this.tree.get(head)?.block : undefined;
  }

  /** Balances of every account under a given node's current chain. */
  balancesAt(nodeId: number): Map<string, number> {
    return this.accountStateAt(this.views.get(nodeId)?.head ?? this.genesisId).balances;
  }

  /** All blocks in the tree, in height order (for fork visualization). */
  allBlocks(): Block[] {
    return [...this.tree.values()].map((n) => n.block).sort((a, b) => a.height - b.height);
  }

  // ------------------------------------------------- read-only UI views
  // Everything below is side-effect free and never touches the RNG, so
  // calling it mid-run cannot change a seeded simulation.

  /** Current difficulty (leading zero bits a block hash must have). */
  get difficulty(): number {
    return this.difficultyBits;
  }

  /** Coins paid to the miner of each block. */
  get reward(): number {
    return this.blockReward;
  }

  /** What each miner is doing right now. */
  minerInfo(): MinerInfo[] {
    const total = [...this.miners.values()].reduce((s, m) => s + m.hashrate, 0) || 1;
    return [...this.miners.values()].map((m) => {
      const strategy = this.network.strategyOf(m.id) ?? "honest";
      const buildingOn =
        strategy === "withhold"
          ? (this.attackerPrivateTip.get(m.id) ?? this.genesisId)
          : (this.views.get(m.id)?.head ?? this.genesisId);
      return {
        id: m.id,
        lastHash: this.lastHashes.get(m.id) ?? null,
        address: m.address,
        hashrate: m.hashrate,
        share: m.hashrate / total,
        strategy,
        buildingOn,
        buildingOnHeight: this.tree.get(buildingOn)?.block.height ?? 0,
        followingHead: this.views.get(m.id)?.head ?? this.genesisId,
      };
    });
  }

  /** Transactions the miner would put in its next block (incl. coinbase). */
  candidateFor(minerId: number): Tx[] {
    const info = this.minerInfo().find((m) => m.id === minerId);
    if (!info) return [];
    return this.selectTxs(minerId, info.buildingOn);
  }

  /** Whether a block reached probabilistic finality (6 deep on some view). */
  isFinal(blockId: string): boolean {
    return this.finalMarked.has(blockId);
  }

  /** Blocks of the attacker's hidden branch (fork point excluded), oldest first. */
  privateBranch(attackerId: number): Block[] {
    if (this.network.strategyOf(attackerId) !== "withhold") return [];
    const tip = this.attackerPrivateTip.get(attackerId);
    if (!tip) return [];
    const publicHead = this.longestPublicHead(attackerId);
    const out: Block[] = [];
    let cur = this.tree.get(tip);
    while (cur && !this.onChain(cur.block.id, publicHead)) {
      out.push(cur.block);
      cur = cur.block.parent ? this.tree.get(cur.block.parent) : undefined;
    }
    return out.reverse();
  }

  /** Stage of the 51% double-spend scenario, for the guided UI. */
  attackStatus(): AttackStatus {
    const ds = this.doubleSpend ?? this.lastDoubleSpend;
    if (!ds) return { stage: "idle" };
    const base = {
      attacker: ds.attacker,
      paymentTxId: ds.publicTx.id,
      secretTxId: ds.secretTx.id,
      amount: ds.publicTx.amount,
      victim: ds.publicTx.to,
    };
    if (!this.doubleSpend) return { stage: "succeeded", ...base };

    const publicHead = this.longestPublicHead(ds.attacker);
    const publicH = this.tree.get(publicHead)?.block.height ?? 0;
    let paymentHeight = -1;
    let cur = this.tree.get(publicHead);
    while (cur) {
      if (cur.block.txs.some((t) => t.id === ds.publicTx.id)) {
        paymentHeight = cur.block.height;
        break;
      }
      cur = cur.block.parent ? this.tree.get(cur.block.parent) : undefined;
    }
    const confirmations = paymentHeight >= 0 ? publicH - paymentHeight + 1 : 0;

    if (this.network.strategyOf(ds.attacker) === "withhold") {
      const tip = this.attackerPrivateTip.get(ds.attacker);
      const privateH = tip ? (this.tree.get(tip)?.block.height ?? 0) : 0;
      return {
        stage: "racing",
        ...base,
        publicHeight: publicH,
        privateHeight: privateH,
        releaseAt: publicH + this.releaseThreshold,
        confirmations,
      };
    }
    if (paymentHeight < 0) return { stage: "payment-pending", ...base };
    return { stage: "payment-confirmed", ...base, confirmations, paymentHeight };
  }

  // ------------------------------------------------------------ internals

  private handleMessage(from: number, to: number, kind: string, payload: unknown): void {
    if (kind === "pow.block") this.receiveBlock(from, to, payload as Block);
  }

  /**
   * Adjust the background transaction arrival rate (0 = quiet chain).
   * Stops new arrivals; transactions already pending remain eligible for mining.
   */
  setTxLambda(lambda: number): void {
    this.txLambda = Math.max(0, lambda);
    this.log.event("scenario.tx-lambda", { lambda: this.txLambda });
    if (this.txLambda > 0 && !this.txArmed) this.scheduleNextTx();
  }

  private scheduleNextTx(): void {
    if (this.txArmed || this.txLambda <= 0) return;
    // Poisson arrivals: schedule the next arrival, then the one after.
    this.txArmed = true;
    const delay = (-Math.log(1 - this.rng.next()) / this.txLambda) * 1000;
    this.clock.schedule(delay, () => {
      this.txArmed = false;
      // The toggle may have flipped while this arrival was in flight.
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
    this.log.event("pow.tx", { id: tx.id, from, to, amount });
  }

  private makeTx(from: string, to: string, amount: number, nonce: number): Tx {
    return { id: sha256Hex(from, to, amount, nonce), from, to, amount, nonce };
  }

  private scheduleMine(minerId: number): void {
    const miner = this.miners.get(minerId);
    if (!miner) return;
    const strategy = this.network.strategyOf(minerId);
    if (strategy === "crash" || strategy === "silent") return; // never mines again
    // Mean time to find a block: 2^bits nonce tries at hashrate tries/ms.
    const meanMs = Math.pow(2, this.difficultyBits) / Math.max(miner.hashrate, 0.001);
    const delay = -Math.log(1 - this.rng.next()) * meanMs;
    this.clock.schedule(delay, () => this.mine(minerId));
  }

  private mine(minerId: number): void {
    const miner = this.miners.get(minerId);
    if (!miner || !this.network.isOnline(minerId)) return;
    const strategy = this.network.strategyOf(minerId);
    if (strategy === "crash" || strategy === "silent") return;

    // Selfish miner builds on its private tip; honest miners on their view.
    const tip =
      strategy === "withhold"
        ? (this.attackerPrivateTip.get(minerId) ?? this.genesisId)
        : (this.views.get(minerId)?.head ?? this.genesisId);

    const txs = this.selectTxs(minerId, tip);
    const parent = this.tree.get(tip)?.block;
    const height = (parent?.height ?? -1) + 1;
    const time = this.clock.time;
    const root = merkleRoot(txs.map((t) => t.id));

    // Real hash puzzle: find a nonce so sha256(...) < target.
    let nonce = this.rng.int(0x7fffffff);
    let attempts = 0;
    let hash = "";
    do {
      nonce = (nonce + 1) >>> 0;
      hash = this.computeBlockHash(tip, root, nonce, time, height, this.difficultyBits);
      attempts++;
    } while (!hashMeetsTarget(hash, this.difficultyBits) && attempts < this.maxMineAttempts);
    this.metrics.inc("pow.hashes", attempts);
    this.lastHashes.set(minerId, hash);

    if (!hashMeetsTarget(hash, this.difficultyBits)) {
      // Extremely unlucky: give up this attempt and try again later.
      this.scheduleMine(minerId);
      return;
    }

    const block: Block = {
      id: hash,
      height,
      parent: tip,
      creator: miner.address,
      txs,
      time,
      extra: { nonce, difficultyBits: this.difficultyBits, merkleRoot: root },
    };
    this.tree.set(block.id, { block, children: [] });
    this.tree.get(tip)?.children.push(block.id);

    if (strategy === "withhold") {
      this.attackerPrivateTip.set(minerId, block.id);
      this.metrics.inc("pow.attacker.withheld");
      this.log.event("pow.selfish-block", { miner: minerId, height, id: block.id });
      const publicHead = this.longestPublicHead(minerId);
      const publicHeight = this.tree.get(publicHead)?.block.height ?? 0;
      if (height - publicHeight >= this.releaseThreshold) {
        this.publishBranch(minerId, block.id);
      }
    } else {
      this.metrics.inc("pow.blocks");
      this.log.event("pow.block-mined", { miner: minerId, height, id: block.id });
      this.adopt(minerId, block);
      this.network.broadcast(minerId, "pow.block", block);
    }

    this.scheduleMine(minerId);
  }

  /** Publish the attacker's private branch, causing honest nodes to reorg. */
  private publishBranch(attackerId: number, tipId: string): void {
    const publicHead = this.longestPublicHead(attackerId);
    const branch: Block[] = [];
    let cur = this.tree.get(tipId);
    while (cur && !this.onChain(cur.block.id, publicHead)) {
      branch.push(cur.block);
      cur = cur.block.parent ? this.tree.get(cur.block.parent) : undefined;
    }
    branch.reverse();
    const completingDoubleSpend =
      this.doubleSpend !== null &&
      this.doubleSpend.attacker === attackerId &&
      branch.some((b) => b.txs.some((t) => t.id === this.doubleSpend!.secretTx.id));
    this.attackerPrivateTip.set(attackerId, publicHead);
    this.log.event("pow.attack-released", { miner: attackerId, blocks: branch.length });
    for (const b of branch) {
      this.adopt(attackerId, b);
      this.network.broadcast(attackerId, "pow.block", b);
    }
    // A published double-spend fork completes the attack: stop withholding
    // (otherwise the attacker would re-release normal blocks endlessly).
    if (completingDoubleSpend) {
      this.network.setStrategy(attackerId, "honest");
      this.log.event("scenario.strategy", { node: attackerId, strategy: "honest" });
    }
  }

  /** Whether a block id lies on the chain ending at `head`. */
  private onChain(blockId: string, head: string): boolean {
    let cur = this.tree.get(head);
    while (cur) {
      if (cur.block.id === blockId) return true;
      cur = cur.block.parent ? this.tree.get(cur.block.parent) : undefined;
    }
    return false;
  }

  /** Whether any block in the branch ending at `head` contains `txId`. */
  private branchHasTx(branch: string[], txId: string): boolean {
    for (const id of branch) {
      const node = this.tree.get(id);
      if (node && node.block.txs.some((t) => t.id === txId)) return true;
    }
    return false;
  }

  /** Longest chain head among honest (non-attacker) nodes. */
  private longestPublicHead(attackerId: number): string {
    let best = this.genesisId;
    let bestH = 0;
    for (const [id, view] of this.views) {
      if (id === attackerId) continue;
      const h = this.tree.get(view.head)?.block.height ?? 0;
      if (h > bestH) {
        bestH = h;
        best = view.head;
      }
    }
    return best;
  }

  private selectTxs(minerId: number, tipId: string): Tx[] {
    const account = this.accountStateAt(tipId);
    const balances = account.balances;
    const nextNonces = account.nextNonces;
    const chosen: Tx[] = [];

    // The attacker's secret tx is only mined while it is actually
    // withholding (building the private chain); otherwise the "secret"
    // would leak into the public chain and break the double-spend.
    const strategy = this.network.strategyOf(minerId);
    const stash = strategy === "withhold" ? (this.attackerStash.get(minerId) ?? []) : [];
    // Each secret tx takes the place of the public tx it conflicts with
    // (same sender + nonce). Keeping the mempool order matters: if the
    // attacker has earlier pending txs, they must be mined first, and the
    // public payment must never be picked up in the secret chain instead.
    const conflictKey = (t: Tx) => `${t.from}#${t.nonce}`;
    const secretFor = new Map(stash.map((t) => [conflictKey(t), t]));
    const candidates = [
      ...stash,
      ...this.mempool.map((t) => secretFor.get(conflictKey(t)) ?? t),
    ];

    for (const tx of candidates) {
      if (chosen.length >= this.maxBlockTx) break;
      if (chosen.some((c) => c.id === tx.id)) continue;
      if (this.txError(tx, balances, nextNonces)) continue;
      chosen.push(tx);
      balances.set(tx.from, (balances.get(tx.from) ?? 0) - tx.amount);
      nextNonces.set(tx.from, tx.nonce + 1);
    }

    // Coinbase reward transaction (id is content-derived like every tx).
    const miner = this.miners.get(minerId)!;
    const parentHeight = this.tree.get(tipId)?.block.height ?? 0;
    chosen.push(this.makeTx(COINBASE, miner.address, this.blockReward, parentHeight + 1));
    return chosen;
  }

  /**
   * Validate a tx against the chain state: strict nonce ordering
   * (nonce === next expected nonce) and sufficient balance.
   */
  private txError(
    tx: Tx,
    balances: Map<string, number>,
    nextNonces: Map<string, number>,
  ): string | null {
    if (tx.from === COINBASE) return null;
    const next = nextNonces.get(tx.from) ?? 0;
    if (tx.nonce !== next) return "nonce mismatch (double-spend or out of order)";
    if ((balances.get(tx.from) ?? 0) < tx.amount) return "insufficient balance";
    return null;
  }

  /** Balances and next-expected nonces after replaying the branch at `tipId`. */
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
    root: string,
    nonce: number,
    time: number,
    height: number,
    bits: number,
  ): string {
    // Transcendental math can differ in its last bits across JS engines.
    // A canonical nanosecond timestamp keeps the same header hash everywhere.
    return sha256Hex(parentId, root, nonce, time.toFixed(6), height, bits);
  }

  /** Handle a block arriving over the network at recipient `to`. */
  private receiveBlock(from: number, to: number, block: Block): void {
    if (!this.tree.has(block.id)) {
      if (!this.orphanedIds.has(block.id)) {
        this.orphanedIds.add(block.id);
        this.metrics.inc("pow.orphans");
      }
      this.log.event("pow.orphan", { from, to, id: block.id, height: block.height });
      return;
    }
    const { valid, error } = this.verifyBlock(block);
    if (!valid) {
      this.metrics.inc("pow.rejected");
      this.log.event("pow.block-rejected", { from, to, id: block.id, reason: error });
      return;
    }
    this.log.event("pow.block-received", { from, to, id: block.id, height: block.height });

    const view = this.views.get(to);
    const head = view ? this.tree.get(view.head)?.block : undefined;
    if (view && head) {
      if (block.height > head.height) {
        this.adopt(to, block);
      } else if (block.height === head.height && block.id !== head.id) {
        this.metrics.inc("pow.forks");
        this.log.event("pow.fork-observed", {
          node: to,
          height: block.height,
          a: head.id,
          b: block.id,
        });
      }
    }

    // If the recipient itself is selfish-mining (and NOT locked onto a
    // double-spend fork), re-sync its private tip when the public view catches up.
    if (this.network.strategyOf(to) === "withhold") {
      if (!(this.doubleSpend && this.doubleSpend.attacker === to)) {
        const tip = this.attackerPrivateTip.get(to);
        const updatedHead = this.views.get(to)?.head ?? this.genesisId;
        const pubH = this.tree.get(updatedHead)?.block.height ?? 0;
        const privH = tip ? (this.tree.get(tip)?.block.height ?? 0) : 0;
        if (pubH >= privH) this.attackerPrivateTip.set(to, updatedHead);
      }
    }
  }

  /** Switch a node to `block` if it is strictly taller (longest-chain rule). */
  private adopt(nodeId: number, block: Block): void {
    const view = this.views.get(nodeId);
    if (!view) return;
    const oldHeadId = view.head;
    if (block.id === oldHeadId) return;
    const oldHeight = this.tree.get(oldHeadId)?.block.height ?? 0;
    // Nakamoto rule: only a strictly longer chain wins. Ties keep the current head.
    if (block.height <= oldHeight) return;

    // Find the fork point between the old and new branches.
    const oldBranch: string[] = [];
    let cur = this.tree.get(oldHeadId);
    while (cur) {
      oldBranch.push(cur.block.id);
      cur = cur.block.parent ? this.tree.get(cur.block.parent) : undefined;
    }
    const newBranch: string[] = [];
    cur = this.tree.get(block.id);
    while (cur) {
      newBranch.push(cur.block.id);
      cur = cur.block.parent ? this.tree.get(cur.block.parent) : undefined;
    }
    const newSet = new Set(newBranch);
    const forkPoint = oldBranch.find((id) => newSet.has(id)) ?? this.genesisId;

    const forkIdx = oldBranch.indexOf(forkPoint);
    const dropped = forkIdx > 0 ? oldBranch.slice(0, forkIdx) : [];
    if (dropped.length > 0) {
      this.metrics.inc("pow.reorgs");
      this.log.event("pow.reorg", {
        node: nodeId,
        depth: dropped.length,
        dropped,
        newHead: block.id,
        newHeight: block.height,
      });
      const keptTxIds = new Set<string>();
      for (const bid of newBranch) {
        for (const tx of this.tree.get(bid)?.block.txs ?? []) keptTxIds.add(tx.id);
      }
      for (const id of dropped) {
        if (!this.orphanedIds.has(id)) {
          this.orphanedIds.add(id);
          this.metrics.inc("pow.orphans");
        }
        for (const tx of this.tree.get(id)?.block.txs ?? []) {
          if (tx.from === COINBASE || keptTxIds.has(tx.id)) continue;
          if (!this.mempool.some((m) => m.id === tx.id)) this.mempool.push(tx);
        }
      }
    }

    // The double-spend succeeds only when an honest peer adopts a winning
    // branch containing the attacker's secret tx (single-miner test exempt).
    if (
      this.doubleSpend &&
      (nodeId !== this.doubleSpend.attacker || this.miners.size === 1) &&
      this.branchHasTx(newBranch, this.doubleSpend.secretTx.id)
    ) {
      this.metrics.inc("pow.double-spend.success");
      this.log.event("pow.double-spend", {
        victimTx: this.doubleSpend.publicTx.id,
        winnerTx: this.doubleSpend.secretTx.id,
        reversed: true,
      });
      this.doubleSpend = null;
    }

    view.head = block.id;

    // Probabilistic finality: mark blocks that reached depth FINALITY_DEPTH.
    const chain = this.chainOf(nodeId);
    const tipHeight = chain[chain.length - 1]?.height ?? 0;
    for (const b of chain) {
      if (tipHeight - b.height >= FINALITY_DEPTH && !this.finalMarked.has(b.id)) {
        this.finalMarked.add(b.id);
        const t = this.clock.time - b.time;
        this.metrics.record("pow.finality-ms", t, this.clock.time);
        this.log.event("pow.finalized", {
          id: b.id,
          height: b.height,
          afterMs: Math.round(t),
        });
      }
    }
  }
}
