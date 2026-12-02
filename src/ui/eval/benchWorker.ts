/**
 * Dedicated Web Worker for running the deterministic ConsensusLab benchmark suite
 * off the main UI thread so 60fps animations remain completely smooth even at 50 seeds.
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
      const pct = Math.round(((i + 1) / seeds) * 100);
      self.postMessage({
        type: "progress",
        runId,
        pct,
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

  // Full suite: run fast Compare -> PoS -> PBFT first, then PoW (heaviest SHA-256 work)
  // Weights mirror real CPU time so the progress bar moves smoothly without stalling.
  const compareSamples: CompareSeedSample[] = [];
  for (let i = 0; i < seeds; i++) {
    compareSamples.push(runCrossProtocolSeed(seedOffset + i, compareOpts));
    self.postMessage({
      type: "progress",
      runId,
      pct: Math.round(((i + 1) / seeds) * 16),
      label: `Cross-protocol baseline · seed ${i + 1}/${seeds}`,
    } satisfies BenchWorkerMessage);
  }
  const compare = summarizeCompareSamples(compareSamples, durationMs);
  self.postMessage({
    type: "compare-ready",
    runId,
    compare,
  } satisfies BenchWorkerMessage);

  const posRows: PosBenchRow[] = [];
  for (let i = 0; i < seeds; i++) {
    posRows.push(...runPosBenchmarkSeed(2000 + i));
    self.postMessage({
      type: "progress",
      runId,
      pct: 16 + Math.round(((i + 1) / seeds) * 10),
      label: `PoS Casper-lite sweep · seed ${i + 1}/${seeds}`,
    } satisfies BenchWorkerMessage);
  }

  const pbftRows: PbftBenchRow[] = [];
  for (let i = 0; i < seeds; i++) {
    pbftRows.push(...runPbftBenchmarkSeed(3000 + i));
    self.postMessage({
      type: "progress",
      runId,
      pct: 26 + Math.round(((i + 1) / seeds) * 12),
      label: `PBFT O(N²) & fault sweep · seed ${i + 1}/${seeds}`,
    } satisfies BenchWorkerMessage);
  }

  const powRows: PowBenchRow[] = [];
  for (let i = 0; i < seeds; i++) {
    powRows.push(...runPowBenchmarkSeed(1000 + i));
    self.postMessage({
      type: "progress",
      runId,
      pct: 38 + Math.round(((i + 1) / seeds) * 62),
      label: `PoW 51% & latency sweep · seed ${i + 1}/${seeds}`,
    } satisfies BenchWorkerMessage);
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
