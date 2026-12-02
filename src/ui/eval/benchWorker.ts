/**
 * Dedicated Web Worker for running the deterministic ConsensusLab benchmark suite
 * off the main UI thread with CPU-time-calibrated per-scenario progress weights
 * so the UI's progress bar advances at a steady, constant velocity from 0% to 100%.
 */
import {
  COMPARE_BASELINE,
  runCrossProtocolSeed,
  runPbftBenchmarkSeed,
  runPosBenchmarkSeed,
  runPowBenchmarkSeed,
  summarizeCompareSamples,
  type CompareOptions,
  type CompareSeedSample,
  type CompareSummaryRow,
  type PbftBenchRow,
  type PosBenchRow,
  type PowBenchRow,
} from "../../engine/benchmarks";

export interface BenchWorkerRequest {
  runId: number;
  mode: "full" | "compare-only";
  seeds: number;
  compareOpts: CompareOptions;
}

export type BenchWorkerMessage =
  | {
      type: "progress";
      runId: number;
      pct: number;
      stepCap: number;
      label: string;
    }
  | {
      type: "compare-ready";
      runId: number;
      compare: CompareSummaryRow[];
    }
  | {
      type: "done";
      runId: number;
      mode: "full" | "compare-only";
      compare: CompareSummaryRow[];
      pow?: PowBenchRow[];
      pos?: PosBenchRow[];
      pbft?: PbftBenchRow[];
      elapsedMs: number;
    };

// Measured relative CPU weights for the 7 PoW scenarios per seed (sum = 14.0)
const POW_SCENARIO_WEIGHTS: Record<string, number> = {
  "pow-honest-8bits": 1.0,
  "pow-honest-10bits": 3.2,
  "pow-high-latency-8bits": 1.0,
  "pow-attack-25pct": 1.9,
  "pow-attack-40pct": 2.0,
  "pow-attack-51pct": 2.2,
  "pow-attack-67pct": 2.7,
};
const POW_SEED_WEIGHT = Object.values(POW_SCENARIO_WEIGHTS).reduce((s, w) => s + w, 0);

self.onmessage = (event: MessageEvent<BenchWorkerRequest>) => {
  const { runId, mode, seeds, compareOpts } = event.data;
  const t0 = performance.now();
  const seedOffset = compareOpts.seedOffset ?? COMPARE_BASELINE.seedOffset;
  const durationMs = compareOpts.durationMs ?? COMPARE_BASELINE.durationMs;

  if (mode === "compare-only") {
    const samples: CompareSeedSample[] = [];
    for (let i = 0; i < seeds; i++) {
      samples.push(runCrossProtocolSeed(seedOffset + i, compareOpts));
      const pct = ((i + 1) / seeds) * 100;
      const stepCap = Math.min(99, ((i + 1.9) / seeds) * 100);
      self.postMessage({
        type: "progress",
        runId,
        pct,
        stepCap,
        label: `Cross-protocol comparison · seed ${i + 1}/${seeds}`,
      } satisfies BenchWorkerMessage);
    }
    const compare = summarizeCompareSamples(samples, durationMs);
    self.postMessage({
      type: "done",
      runId,
      mode,
      compare,
      elapsedMs: Math.round(performance.now() - t0),
    } satisfies BenchWorkerMessage);
    return;
  }

  // Real measured CPU-time budget: Compare 15% · PoS 1.5% · PBFT 1.5% · PoW 82%
  const compareSamples: CompareSeedSample[] = [];
  const compareSpan = 15;
  for (let i = 0; i < seeds; i++) {
    compareSamples.push(runCrossProtocolSeed(seedOffset + i, compareOpts));
    const pct = ((i + 1) / seeds) * compareSpan;
    const stepCap = Math.min(compareSpan + 1.5, pct + (compareSpan / seeds) * 0.9);
    self.postMessage({
      type: "progress",
      runId,
      pct,
      stepCap,
      label: `Cross-protocol baseline · seed ${i + 1}/${seeds}`,
    } satisfies BenchWorkerMessage);
  }
  const compare = summarizeCompareSamples(compareSamples, durationMs);
  self.postMessage({
    type: "compare-ready",
    runId,
    compare,
  } satisfies BenchWorkerMessage);

  // PoS: 6 fast scenarios per seed (15% -> 16.5%)
  const posRows: PosBenchRow[] = [];
  const posBase = 15;
  const posSpan = 1.5;
  const posTotalSteps = seeds * 6;
  let posStep = 0;
  for (let i = 0; i < seeds; i++) {
    posRows.push(
      ...runPosBenchmarkSeed(2000 + i, () => {
        posStep += 1;
        const pct = posBase + (posStep / posTotalSteps) * posSpan;
        const stepCap = Math.min(posBase + posSpan + 0.5, pct + (posSpan / posTotalSteps) * 0.9);
        self.postMessage({
          type: "progress",
          runId,
          pct,
          stepCap,
          label: `PoS Casper-lite sweep · seed ${i + 1}/${seeds}`,
        } satisfies BenchWorkerMessage);
      }),
    );
  }

  // PBFT: 7 fast scenarios per seed (16.5% -> 18%)
  const pbftRows: PbftBenchRow[] = [];
  const pbftBase = 16.5;
  const pbftSpan = 1.5;
  const pbftTotalSteps = seeds * 7;
  let pbftStep = 0;
  for (let i = 0; i < seeds; i++) {
    pbftRows.push(
      ...runPbftBenchmarkSeed(3000 + i, () => {
        pbftStep += 1;
        const pct = pbftBase + (pbftStep / pbftTotalSteps) * pbftSpan;
        const stepCap = Math.min(pbftBase + pbftSpan + 1.5, pct + (pbftSpan / pbftTotalSteps) * 0.9);
        self.postMessage({
          type: "progress",
          runId,
          pct,
          stepCap,
          label: `PBFT O(N²) & fault sweep · seed ${i + 1}/${seeds}`,
        } satisfies BenchWorkerMessage);
      }),
    );
  }

  // PoW: 7 CPU-weighted scenarios per seed (18% -> 100%)
  const powRows: PowBenchRow[] = [];
  const powBase = 18;
  const powSpan = 82;
  const powTotalWeight = seeds * POW_SEED_WEIGHT;
  let powAccumWeight = 0;
  for (let i = 0; i < seeds; i++) {
    powRows.push(
      ...runPowBenchmarkSeed(1000 + i, (scenario) => {
        const w = POW_SCENARIO_WEIGHTS[scenario] ?? 1.5;
        powAccumWeight += w;
        const pct = powBase + (powAccumWeight / powTotalWeight) * powSpan;
        const nextAvgStep = (2.0 / powTotalWeight) * powSpan;
        const stepCap = Math.min(99.2, pct + nextAvgStep * 0.9);
        self.postMessage({
          type: "progress",
          runId,
          pct,
          stepCap,
          label: `PoW ${scenario.replace("pow-", "")} · seed ${i + 1}/${seeds}`,
        } satisfies BenchWorkerMessage);
      }),
    );
  }

  self.postMessage({
    type: "done",
    runId,
    mode,
    compare,
    pow: powRows,
    pos: posRows,
    pbft: pbftRows,
    elapsedMs: Math.round(performance.now() - t0),
  } satisfies BenchWorkerMessage);
};
