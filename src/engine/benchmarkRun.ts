import { COMPARE_BASELINE, type CompareOptions } from "./benchmarks";

export type Dataset = "compare" | "pow" | "pos" | "pbft";
export interface RunRecord {
  id: number;
  mode: "full" | "compare-only";
  seeds: number;
  options: Required<CompareOptions>;
}

export function runRecord(id: number, mode: RunRecord["mode"], seeds: number, options: CompareOptions): RunRecord {
  return { id, mode, seeds, options: { ...COMPARE_BASELINE, ...options } };
}

export function reproductionCommand(dataset: Dataset, run: RunRecord): string {
  const base = `pnpm bench -- --protocol ${dataset} --seeds ${run.seeds}`;
  if (dataset !== "compare") return base;
  const o = run.options;
  return `${base} --latency ${o.latencyMs} --nodes ${o.nodeCount} --tx-rate ${o.txLambda} --duration ${o.durationMs} --seed-offset ${o.seedOffset}`;
}

export function datasetFilename(dataset: Dataset, run: RunRecord): string {
  const env = dataset === "compare" ? `-${run.options.latencyMs}ms-n${run.options.nodeCount}-tx${run.options.txLambda}` : "";
  return `consensuslab-${dataset}-${run.seeds}seeds${env}.csv`;
}

export function seedRange(dataset: Dataset, run: RunRecord): string {
  const start = dataset === "compare" ? run.options.seedOffset : { pow: 1000, pos: 2000, pbft: 3000 }[dataset];
  return `${start}–${start + run.seeds - 1}`;
}
