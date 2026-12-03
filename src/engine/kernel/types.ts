/**
 * Shared types for the ConsensusLab simulation kernel.
 * Everything here is pure data: no UI, no platform APIs.
 */

/** A signed transfer between two accounts (account model, nonce-ordered). */
export interface Tx {
  /** Stable content identifier: sha256(from|to|amount|nonce). */
  id: string;
  from: string;
  to: string;
  amount: number;
  /** Per-sender sequence number; two txs with the same nonce are conflicting. */
  nonce: number;
}

/**
 * A block in any protocol's chain view. Protocol-specific fields
 * (PoW nonce/target, PoS slot, PBFT view/seq) live in `extra`.
 */
export interface Block {
  /** Content hash (sha256 of header fields + tx merkle root). */
  id: string;
  height: number;
  /** Parent block id; null for the genesis block. */
  parent: string | null;
  /** Creator label: miner address / validator id / "leader-N". */
  creator: string;
  txs: Tx[];
  /** Virtual time (ms) the block was created. */
  time: number;
  /** Protocol-specific metadata (nonce, target, slot, view, seq, votes...). */
  extra: Record<string, unknown>;
}

/** How a node deviates from honest behavior in an attack scenario. */
export type ByzantineStrategy =
  | "honest" // follows the protocol
  | "crash" // stops responding entirely
  | "silent" // online but never sends anything (e.g. silent PBFT leader)
  | "equivocate" // sends conflicting messages to different peers / forks
  | "lie" // sends messages that violate protocol rules
  | "withhold" // works privately and releases later (PoW selfish mining)
  | "delay"; // applies extra delay before responding

export interface NodeSpec {
  id: number;
  name: string;
  strategy: ByzantineStrategy;
  online: boolean;
}

/** One entry of the structured event log the UI later renders. */
export interface LogEvent {
  t: number;
  type: string;
  data?: Record<string, unknown>;
}

/** Descriptive statistics over a metric's observed values. */
export interface MetricSummary {
  name: string;
  count: number;
  sum: number;
  avg: number;
  min: number;
  max: number;
  p50: number;
  p95: number;
}

/** A non-destructive transaction amount edit used for tamper detection. */
export interface TamperTxEdit {
  /** Index of the edited transaction inside `block.txs`. */
  txIndex: number;
  /** Replacement amount applied to the transaction copy. */
  amount: number;
}

/** Per-transaction cryptographic diff produced by tampering a block copy. */
export interface TamperTxDiff {
  txIndex: number;
  from: string;
  to: string;
  originalAmount: number;
  tamperedAmount: number;
  originalTxId: string;
  tamperedTxId: string;
}

/** Cryptographic audit report for a tampered block and its broken descendants. */
export interface BlockTamperReport {
  blockId: string;
  blockHeight: number;
  edits: TamperTxDiff[];
  originalMerkleRoot: string;
  tamperedMerkleRoot: string;
  originalHash: string;
  recomputedHash: string;
  /** Exact result returned by `verifyBlock()` on the tampered block copy. */
  verification: { valid: boolean; error: string };
  /** All descendant block IDs whose hash chain runs through this block. */
  brokenDescendants: string[];
}
