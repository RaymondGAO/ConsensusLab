/**
 * ConsensusLab simulation engine — public API.
 * Pure TypeScript; runs identically in Node (tests, bench.ts) and the browser.
 */
export * from "./kernel/types";
export { Rng } from "./kernel/rng";
export { Clock } from "./kernel/clock";
export { SimLog } from "./kernel/log";
export { Metrics } from "./kernel/metrics";
export { Network, type NetworkOpts } from "./kernel/network";
export { hashMeetsTarget, merkleRoot, sha256Hex } from "./kernel/hash";
export { PowEngine, type PoWConfig, type PoWMiner } from "./protocols/pow";
export {
  PosEngine,
  type PosAttestation,
  type PosCheckpoint,
  type PosConfig,
  type PosValidator,
  type PosValidatorState,
} from "./protocols/pos";
export {
  PbftEngine,
  type PbftConfig,
  type PbftPhase,
  type PbftReplica,
  type PbftReplicaSnapshot,
} from "./protocols/pbft";
export {
  runCrossProtocolComparison,
  runPbftBenchmarks,
  runPosBenchmarks,
  runPowBenchmarks,
  type CompareSummaryRow,
  type PbftBenchRow,
  type PosBenchRow,
  type PowBenchRow,
} from "./benchmarks";
