/**
 * Deterministic cross-protocol benchmark suite for ConsensusLab.
 * Pure TypeScript — shared by the headless CLI (`scripts/bench.ts`) and
 * the interactive browser Compare tab so CLI CSVs and UI charts match identically.
 */
import { PowEngine, type PoWConfig } from "./protocols/pow";
import { PosEngine, type PosConfig } from "./protocols/pos";
import { PbftEngine, type PbftConfig } from "./protocols/pbft";
import type { Block } from "./kernel/types";

export interface PowBenchRow {
  scenario: string;
  seed: number;
  difficultyBits: number;
  latencyMs: number;
  blocks: number;
  txs: number;
  tps: number;
  forks: number;
  reorgs: number;
  orphanRate: number;
  avgFinalityMs: number;
  messages: number;
  hashes: number;
  attackerSharePct: number;
  doubleSpendSuccess: number;
}

export interface PosBenchRow {
  scenario: string;
  seed: number;
  validators: number;
  epochSlots: number;
  blocks: number;
  finalizedBlocks: number;
  finalizedEpoch: number;
  txs: number;
  tps: number;
  forks: number;
  reorgs: number;
  avgFinalityMs: number;
  messages: number;
  slashings: number;
  stakeBurned: number;
  nasVotes: number;
}

export interface PbftBenchRow {
  scenario: string;
  seed: number;
  nodes: number;
  maxFaults: number;
  quorum: number;
  blocks: number;
  txs: number;
  tps: number;
  avgFinalityMs: number;
  messages: number;
  msgsPerBlock: number;
  viewChanges: number;
  safetyViolation: number;
}

export interface CompareSummaryRow {
  protocol: "PoW" | "PoS" | "PBFT";
  finalityType: string;
  faultTolerance: string;
  seeds: number;
  avgBlocks: number;
  avgTxs: number;
  avgTps: number;
  avgFinalityMs: number;
  avgForks: number;
  avgReorgs: number;
  avgMessages: number;
  avgMsgsPerBlock: number;
  avgHashes: number;
}

function countUserTxs(chain: readonly Block[]): number {
  let total = 0;
  for (const b of chain) {
    for (const tx of b.txs) {
      if (tx.from !== "COINBASE") total++;
    }
  }
  return total;
}

function round(n: number, digits = 2): number {
  const f = Math.pow(10, digits);
  return Math.round(n * f) / f;
}

// ------------------------------------------------------------------ PoW

const POW_HONEST_MS = 8_000;
const POW_ATTACK_MS = 12_000;

function powConfig(
  seed: number,
  bits: number,
  attackerShare: number,
  latencyMs = 10,
): PoWConfig {
  const honestRate = 1;
  const attackerRate =
    attackerShare > 0 ? Math.round((attackerShare / (1 - attackerShare)) * 3 * honestRate * 10) / 10 : 0;
  const miners = [
    { id: 0, hashrate: honestRate, address: "miner-0" },
    { id: 1, hashrate: honestRate, address: "miner-1" },
    { id: 2, hashrate: honestRate, address: "miner-2" },
  ];
  if (attackerShare > 0) {
    miners.push({ id: 3, hashrate: attackerRate, address: "miner-3" });
  }
  return {
    seed,
    miners,
    difficultyBits: bits,
    txLambda: attackerShare > 0 ? 0 : 12,
    blockReward: 50,
    maxBlockTx: 25,
    genesisBalances: { alice: 1000, bob: 1000, carol: 1000, "miner-3": 1000 },
    latencyMs,
    jitterMs: Math.min(5, Math.floor(latencyMs / 2)),
    dropRate: 0,
    releaseThreshold: 2,
    maxMineAttempts: Math.pow(2, bits) * 64,
  };
}

function powRow(
  engine: PowEngine,
  scenario: string,
  seed: number,
  bits: number,
  latencyMs: number,
  durationMs: number,
  attackerShare: number,
): PowBenchRow {
  const m = engine.metrics;
  const finals = m.statsOf("pow.finality-ms");
  const blocks = m.get("pow.blocks");
  const txs = countUserTxs(engine.chainOf(0));
  const orphanRate = (m.get("pow.orphans") / Math.max(1, blocks)) * 100;
  return {
    scenario,
    seed,
    difficultyBits: bits,
    latencyMs,
    blocks,
    txs,
    tps: round((txs / durationMs) * 1000),
    forks: m.get("pow.forks"),
    reorgs: m.get("pow.reorgs"),
    orphanRate: round(orphanRate, 1),
    avgFinalityMs: finals ? Math.round(finals.avg) : 0,
    messages: m.get("net.messages"),
    hashes: m.get("pow.hashes"),
    attackerSharePct: Math.round(attackerShare * 100),
    doubleSpendSuccess: m.get("pow.double-spend.success"),
  };
}

export function runPowBenchmarks(nSeeds: number): PowBenchRow[] {
  const rows: PowBenchRow[] = [];
  for (let i = 0; i < nSeeds; i++) {
    const seed = 1000 + i;

    // Honest low & higher difficulty
    for (const bits of [8, 10]) {
      const e = new PowEngine(powConfig(seed, bits, 0, 10));
      e.run(POW_HONEST_MS);
      rows.push(powRow(e, `pow-honest-${bits}bits`, seed, bits, 10, POW_HONEST_MS, 0));
    }

    // High network latency (Decker & Wattenhofer fork amplification)
    {
      const e = new PowEngine(powConfig(seed, 8, 0, 120));
      e.run(POW_HONEST_MS);
      rows.push(powRow(e, "pow-high-latency-8bits", seed, 8, 120, POW_HONEST_MS, 0));
    }

    // 51% double-spend attack curve (40% vs 51% vs 62% attacker hash share)
    for (const share of [0.4, 0.51, 0.62]) {
      const e = new PowEngine(powConfig(seed, 8, share, 10));
      e.prepareDoubleSpend(3, "bob", 100);
      e.run(1500); // public payment lands on chain
      e.setStrategy(3, "withhold");
      e.run(1500 + POW_ATTACK_MS);
      rows.push(
        powRow(
          e,
          `pow-attack-${Math.round(share * 100)}pct`,
          seed,
          8,
          10,
          1500 + POW_ATTACK_MS,
          share,
        ),
      );
    }
  }
  return rows;
}

// ------------------------------------------------------------------ PoS

const POS_DURATION_MS = 6_100;

function posConfig(seed: number, overrides: Partial<PosConfig> = {}): PosConfig {
  return {
    seed,
    validators: [
      { id: 0, stake: 25, address: "val-0" },
      { id: 1, stake: 25, address: "val-1" },
      { id: 2, stake: 25, address: "val-2" },
      { id: 3, stake: 25, address: "val-3" },
    ],
    slotMs: 250,
    epochSlots: 4,
    txLambda: 12,
    blockReward: 10,
    maxBlockTx: 25,
    genesisBalances: { alice: 1000, bob: 1000, carol: 1000 },
    latencyMs: 15,
    jitterMs: 5,
    dropRate: 0,
    slashingEnabled: true,
    slashFraction: 0.5,
    nothingAtStake: false,
    ...overrides,
  };
}

function posRow(
  engine: PosEngine,
  scenario: string,
  seed: number,
  epochSlots: number,
  durationMs: number,
): PosBenchRow {
  const m = engine.metrics;
  const finals = m.statsOf("pos.finality-ms");
  const txs = countUserTxs(engine.chainOf(0));
  return {
    scenario,
    seed,
    validators: engine.validators().length,
    epochSlots,
    blocks: m.get("pos.blocks"),
    finalizedBlocks: m.get("pos.finalized"),
    finalizedEpoch: engine.finalizedCheckpoint(0).epoch,
    txs,
    tps: round((txs / durationMs) * 1000),
    forks: m.get("pos.forks"),
    reorgs: m.get("pos.reorgs"),
    avgFinalityMs: finals ? Math.round(finals.avg) : 0,
    messages: m.get("net.messages"),
    slashings: m.get("pos.slashings"),
    stakeBurned: m.get("pos.stake-burned"),
    nasVotes: m.get("pos.nothing-at-stake.votes"),
  };
}

export function runPosBenchmarks(nSeeds: number): PosBenchRow[] {
  const rows: PosBenchRow[] = [];
  for (let i = 0; i < nSeeds; i++) {
    const seed = 2000 + i;

    // Honest runs: 2 vs 4 slots per epoch
    for (const epochSlots of [2, 4]) {
      const e = new PosEngine(posConfig(seed, { epochSlots }));
      e.run(POS_DURATION_MS);
      rows.push(posRow(e, `pos-honest-e${epochSlots}`, seed, epochSlots, POS_DURATION_MS));
    }

    // Equivocation with slashing ON vs OFF
    {
      const e = new PosEngine(posConfig(seed, { slashingEnabled: true }));
      e.run(1000);
      e.setStrategy(3, "equivocate");
      e.run(POS_DURATION_MS);
      rows.push(posRow(e, "pos-equivocate-slash-on", seed, 4, POS_DURATION_MS));
    }
    {
      const e = new PosEngine(posConfig(seed, { slashingEnabled: false, nothingAtStake: true }));
      e.run(1000);
      e.network.partition([
        [0, 1],
        [2, 3],
      ]);
      e.run(2300);
      e.network.heal();
      e.run(POS_DURATION_MS);
      rows.push(posRow(e, "pos-nothing-at-stake", seed, 4, POS_DURATION_MS));
    }

    // 1/3 offline liveness threshold: 25% offline (finalizes) vs 50% offline (stalls)
    {
      const e = new PosEngine(posConfig(seed));
      e.setStrategy(3, "crash");
      e.run(POS_DURATION_MS);
      rows.push(posRow(e, "pos-offline-25pct", seed, 4, POS_DURATION_MS));
    }
    {
      const e = new PosEngine(posConfig(seed));
      e.setStrategy(2, "crash");
      e.setStrategy(3, "crash");
      e.run(POS_DURATION_MS);
      rows.push(posRow(e, "pos-offline-50pct", seed, 4, POS_DURATION_MS));
    }
  }
  return rows;
}

// ------------------------------------------------------------------ PBFT

const PBFT_DURATION_MS = 4_000;

function pbftConfig(seed: number, nodeCount: number, overrides: Partial<PbftConfig> = {}): PbftConfig {
  return {
    seed,
    nodeCount,
    proposalIntervalMs: 200,
    viewChangeTimeoutMs: 700,
    txLambda: 12,
    maxBlockTx: 25,
    genesisBalances: { alice: 1000, bob: 1000, carol: 1000 },
    latencyMs: 15,
    jitterMs: 5,
    dropRate: 0,
    ...overrides,
  };
}

function pbftRow(
  engine: PbftEngine,
  scenario: string,
  seed: number,
  durationMs: number,
): PbftBenchRow {
  const m = engine.metrics;
  const finals = m.statsOf("pbft.finality-ms");
  const blocks = m.get("pbft.blocks");
  const messages = m.get("net.messages");
  const txs = countUserTxs(engine.allBlocks());
  return {
    scenario,
    seed,
    nodes: engine.nodeCount,
    maxFaults: engine.maxFaults,
    quorum: engine.quorumSize,
    blocks,
    txs,
    tps: round((txs / durationMs) * 1000),
    avgFinalityMs: finals ? Math.round(finals.avg) : 0,
    messages,
    msgsPerBlock: round(messages / Math.max(1, blocks), 1),
    viewChanges: m.get("pbft.view-changes"),
    safetyViolation: engine.hasSafetyViolation() ? 1 : 0,
  };
}

export function runPbftBenchmarks(nSeeds: number): PbftBenchRow[] {
  const rows: PbftBenchRow[] = [];
  for (let i = 0; i < nSeeds; i++) {
    const seed = 3000 + i;

    // Quadratic O(N^2) message complexity scaling across N = 4, 7, 10, 13
    for (const n of [4, 7, 10, 13]) {
      const e = new PbftEngine(pbftConfig(seed, n));
      e.run(PBFT_DURATION_MS);
      rows.push(pbftRow(e, `pbft-scale-N${n}`, seed, PBFT_DURATION_MS));
    }

    // Fault tolerance <= f: crashed primary & equivocating primary
    {
      const e = new PbftEngine(pbftConfig(seed, 4));
      e.setStrategy(0, "crash");
      e.run(PBFT_DURATION_MS);
      rows.push(pbftRow(e, "pbft-fault-primary-crash", seed, PBFT_DURATION_MS));
    }
    {
      const e = new PbftEngine(pbftConfig(seed, 4));
      e.setStrategy(0, "equivocate");
      e.run(PBFT_DURATION_MS);
      rows.push(pbftRow(e, "pbft-fault-primary-equivocate", seed, PBFT_DURATION_MS));
    }

    // Exceeding N >= 3f + 1 bound: f + 1 = 2 crashed replicas in N = 4
    {
      const e = new PbftEngine(pbftConfig(seed, 4));
      e.setStrategy(0, "crash");
      e.setStrategy(1, "crash");
      e.run(PBFT_DURATION_MS);
      rows.push(pbftRow(e, "pbft-fault-exceed-3f1", seed, PBFT_DURATION_MS));
    }
  }
  return rows;
}

// ------------------------------------------------------ Unified Compare

/**
 * Run PoW, PoS, and PBFT under identical network latency (15ms), jitter (5ms),
 * node count (4), tx arrival rate (10 tx/s), and virtual duration (6000ms).
 */
export function runCrossProtocolComparison(nSeeds: number): CompareSummaryRow[] {
  const DURATION = 6_000;
  const LATENCY = 15;
  const JITTER = 5;
  const TX_LAMBDA = 10;

  type Acc = {
    blocks: number;
    txs: number;
    finalityMs: number;
    finalitySamples: number;
    forks: number;
    reorgs: number;
    messages: number;
    hashes: number;
  };
  const empty = (): Acc => ({
    blocks: 0,
    txs: 0,
    finalityMs: 0,
    finalitySamples: 0,
    forks: 0,
    reorgs: 0,
    messages: 0,
    hashes: 0,
  });

  const accPow = empty();
  const accPos = empty();
  const accPbft = empty();

  for (let i = 0; i < nSeeds; i++) {
    const seed = 4000 + i;

    // PoW (4 equal miners)
    const pow = new PowEngine({
      seed,
      miners: [0, 1, 2, 3].map((id) => ({ id, hashrate: 1, address: `miner-${id}` })),
      difficultyBits: 9,
      txLambda: TX_LAMBDA,
      blockReward: 50,
      maxBlockTx: 25,
      genesisBalances: { alice: 1000, bob: 1000, carol: 1000 },
      latencyMs: LATENCY,
      jitterMs: JITTER,
      dropRate: 0,
    });
    pow.run(DURATION);
    const powFin = pow.metrics.statsOf("pow.finality-ms");
    accPow.blocks += pow.metrics.get("pow.blocks");
    accPow.txs += countUserTxs(pow.chainOf(0));
    if (powFin) {
      accPow.finalityMs += powFin.avg;
      accPow.finalitySamples++;
    }
    accPow.forks += pow.metrics.get("pow.forks");
    accPow.reorgs += pow.metrics.get("pow.reorgs");
    accPow.messages += pow.metrics.get("net.messages");
    accPow.hashes += pow.metrics.get("pow.hashes");

    // PoS (4 equal validators)
    const pos = new PosEngine(
      posConfig(seed, {
        txLambda: TX_LAMBDA,
        latencyMs: LATENCY,
        jitterMs: JITTER,
        slotMs: 250,
        epochSlots: 4,
      }),
    );
    pos.run(DURATION + 100);
    const posFin = pos.metrics.statsOf("pos.finality-ms");
    accPos.blocks += pos.metrics.get("pos.blocks");
    accPos.txs += countUserTxs(pos.chainOf(0));
    if (posFin) {
      accPos.finalityMs += posFin.avg;
      accPos.finalitySamples++;
    }
    accPos.forks += pos.metrics.get("pos.forks");
    accPos.reorgs += pos.metrics.get("pos.reorgs");
    accPos.messages += pos.metrics.get("net.messages");

    // PBFT (4 replicas)
    const pbft = new PbftEngine(
      pbftConfig(seed, 4, {
        txLambda: TX_LAMBDA,
        latencyMs: LATENCY,
        jitterMs: JITTER,
        proposalIntervalMs: 250,
      }),
    );
    pbft.run(DURATION);
    const pbftFin = pbft.metrics.statsOf("pbft.finality-ms");
    accPbft.blocks += pbft.metrics.get("pbft.blocks");
    accPbft.txs += countUserTxs(pbft.allBlocks());
    if (pbftFin) {
      accPbft.finalityMs += pbftFin.avg;
      accPbft.finalitySamples++;
    }
    accPbft.messages += pbft.metrics.get("net.messages");
  }

  const summarize = (
    protocol: "PoW" | "PoS" | "PBFT",
    finalityType: string,
    faultTolerance: string,
    a: Acc,
  ): CompareSummaryRow => {
    const avgBlocks = a.blocks / nSeeds;
    const avgTxs = a.txs / nSeeds;
    const avgMessages = a.messages / nSeeds;
    return {
      protocol,
      finalityType,
      faultTolerance,
      seeds: nSeeds,
      avgBlocks: round(avgBlocks, 1),
      avgTxs: round(avgTxs, 1),
      avgTps: round((avgTxs / DURATION) * 1000, 2),
      avgFinalityMs: a.finalitySamples > 0 ? Math.round(a.finalityMs / a.finalitySamples) : 0,
      avgForks: round(a.forks / nSeeds, 1),
      avgReorgs: round(a.reorgs / nSeeds, 1),
      avgMessages: Math.round(avgMessages),
      avgMsgsPerBlock: round(avgMessages / Math.max(1, avgBlocks), 1),
      avgHashes: Math.round(a.hashes / nSeeds),
    };
  };

  return [
    summarize("PoW", "Probabilistic (6 blocks)", "<50% hash power", accPow),
    summarize("PoS", "Checkpoint (Casper 2/3 stake)", "<33% stake", accPos),
    summarize("PBFT", "Immediate deterministic", "f < N/3 (N >= 3f+1)", accPbft),
  ];
}
