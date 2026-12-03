/** Compute off-thread and publish one coherent result. Cancellation discards unfinished work. */
import {
  runCrossProtocolComparison, runPowBenchmarks, runPosBenchmarks, runPbftBenchmarks,
  type CompareOptions, type CompareSummaryRow, type PowBenchRow, type PosBenchRow, type PbftBenchRow,
} from "../../engine/benchmarks";

export interface BenchWorkerRequest {
  runId: number;
  mode: "full" | "compare-only";
  seeds: number;
  compareOpts: CompareOptions;
}
export interface BenchWorkerMessage {
  type: "done";
  runId: number;
  mode: BenchWorkerRequest["mode"];
  compare: CompareSummaryRow[];
  pow?: PowBenchRow[];
  pos?: PosBenchRow[];
  pbft?: PbftBenchRow[];
  elapsedMs: number;
}

self.onmessage = ({ data }: MessageEvent<BenchWorkerRequest>) => {
  const { runId, mode, seeds, compareOpts } = data;
  const started = performance.now();
  const compare = runCrossProtocolComparison(seeds, compareOpts);
  const sweeps = mode === "full" ? {
    pow: runPowBenchmarks(seeds), pos: runPosBenchmarks(seeds), pbft: runPbftBenchmarks(seeds),
  } : {};
  self.postMessage({
    type: "done", runId, mode, compare, ...sweeps,
    elapsedMs: Math.round(performance.now() - started),
  } satisfies BenchWorkerMessage);
};
