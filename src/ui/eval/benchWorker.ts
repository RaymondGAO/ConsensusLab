/**
 * Dedicated Web Worker for running the deterministic ConsensusLab benchmark suite
 * off the main UI thread with fine-grained scenario-level progress reporting so
 * the UI's 60fps progress bar advances smoothly and continuously even at 50 seeds.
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
      const stepCap = Math.min(99, ((i + 1.85) / seeds) * 100);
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

  // CPU-weighted progress budget: Compare 14% · PoS 8% · PBFT 10% · PoW 68%
  const compareSamples: CompareSeedSample[] = [];
  const compareSpan = 14;
  for (let i = 0; i < seeds; i++) {
    compareSamples.push(runCrossProtocolSeed(seedOffset + i, compareOpts));
    const pct = ((i + 1) / seeds) * compareSpan;
    const stepCap = Math.min(compareSpan, pct + (compareSpan / seeds) * 0.85);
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

  // PoS: 6 scenarios per seed (14% -> 22%)
  const posRows: PosBenchRow[] = [];
  const posBase = 14;
  const posSpan = 8;
  const posTotalSteps = seeds * 6;
  let posStep = 0;
  for (let i = 0; i < seeds; i++) {
    posRows.push(
      ...runPosBenchmarkSeed(2000 + i, () => {
        posStep += 1;
        const pct = posBase + (posStep / posTotalSteps) * posSpan;
        const stepCap = Math.min(posBase + posSpan, pct + (posSpan / posTotalSteps) * 0.85);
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

  // PBFT: 7 scenarios per seed (22% -> 32%)
  const pbftRows: PbftBenchRow[] = [];
  const pbftBase = 22;
  const pbftSpan = 10;
  const pbftTotalSteps = seeds * 7;
  let pbftStep = 0;
  for (let i = 0; i < seeds; i++) {
    pbftRows.push(
      ...runPbftBenchmarkSeed(3000 + i, () => {
        pbftStep += 1;
        const pct = pbftBase + (pbftStep / pbftTotalSteps) * pbftSpan;
        const stepCap = Math.min(pbftBase + pbftSpan, pct + (pbftSpan / pbftTotalSteps) * 0.85);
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

  // PoW: 7 scenarios per seed (32% -> 100%) — fine-grained per-scenario updates
  const powRows: PowBenchRow[] = [];
  const powBase = 32;
  const powSpan = 68;
  const powTotalSteps = seeds * 7;
  let powStep = 0;
  for (let i = 0; i < seeds; i++) {
    powRows.push(
      ...runPowBenchmarkSeed(1000 + i, (scenario) => {
        powStep += 1;
        const pct = powBase + (powStep / powTotalSteps) * powSpan;
        const stepCap = Math.min(99.2, pct + (powSpan / powTotalSteps) * 0.85);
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
