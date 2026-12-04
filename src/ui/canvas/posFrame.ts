/**
 * Pure PoS scene model: one column per slot, grouped into epochs.
 * Built from engine state only (node 0's view), so it is easy to unit-test.
 */
import type { Block } from "../../engine/kernel/types";
import type { PosCheckpointStatus, PosEngine } from "../../engine/protocols/pos";
import type { TamperStore } from "../sim/tamper";

export type PosBlockStatus = "genesis" | "proposed" | "justified" | "finalized";

export interface PosSceneBlock {
  block: Block;
  slot: number;
  epoch: number;
  proposer: number;
  /** 0 = node 0's chain, 1 = a competing branch. */
  lane: 0 | 1;
  status: PosBlockStatus;
  /** First block of its epoch on node 0's chain (a Casper checkpoint). */
  checkpoint: boolean;
  /** Proposer has since been slashed. */
  slashedProposer: boolean;
  tamperState: "none" | "tampered" | "broken";
  parentSlot: number | null;
  parentLane: 0 | 1;
}

export interface PosEpochBand {
  epoch: number;
  firstSlot: number;
  lastSlot: number;
  cp: PosCheckpointStatus | null;
}

export interface PosValidatorView {
  id: number;
  stake: number;
  initialStake: number;
  slashed: boolean;
  online: boolean;
  /** Share of active stake (0..1); 0 once slashed. */
  share: number;
  /** Index of its network group (0 when the network is whole). */
  group: number;
}

export interface PosFrame {
  validators: PosValidatorView[];
  /** Sum of initial stake (fixed scale for stake bars). */
  totalInitialStake: number;
  currentSlot: number;
  epochSlots: number;
  blocks: PosSceneBlock[];
  /** Slots (>= 1) that produced no accepted block. */
  missed: Set<number>;
  epochs: PosEpochBand[];
  checkpoints: PosCheckpointStatus[];
}

export function buildPosFrame(engine: PosEngine, tamper?: TamperStore): PosFrame {
  const currentSlot = engine.slot;
  const epochSlots = engine.slotsPerEpoch;
  const mainChain = engine.chainOf(0);
  const onMain = new Set(mainChain.map((b) => b.id));
  const checkpoints = engine.checkpointStatus(0);
  const cpById = new Map<string, PosCheckpointStatus>();
  for (const cp of checkpoints) if (cp.blockId) cpById.set(cp.blockId, cp);
  const slashed = new Set(engine.validators().filter((v) => v.slashed).map((v) => v.id));

  const all = engine.allBlocks();
  const slotOf = new Map<string, number>();
  for (const b of all) slotOf.set(b.id, Number(b.extra.slot ?? 0));

  const blocks: PosSceneBlock[] = [];
  const filled = new Set<number>();
  for (const b of all) {
    const slot = Number(b.extra.slot ?? 0);
    const lane: 0 | 1 = onMain.has(b.id) ? 0 : 1;
    if (slot > 0) filled.add(slot);
    const cp = cpById.get(b.id);
    const status: PosBlockStatus =
      b.parent === null ? "genesis" : engine.isFinal(b.id) ? "finalized" : cp?.justified ? "justified" : "proposed";
    const proposer = Number(b.extra.proposerId ?? -1);
    blocks.push({
      block: b,
      slot,
      epoch: Number(b.extra.epoch ?? 0),
      proposer,
      lane,
      status,
      checkpoint: Boolean(cp) && lane === 0,
      slashedProposer: slashed.has(proposer),
      tamperState: tamper ? tamper.stateOf(b.id) : "none",
      parentSlot: b.parent ? (slotOf.get(b.parent) ?? null) : null,
      parentLane: b.parent && !onMain.has(b.parent) ? 1 : 0,
    });
  }

  const missed = new Set<number>();
  for (let s = 1; s <= currentSlot; s++) if (!filled.has(s)) missed.add(s);

  const epochs: PosEpochBand[] = [];
  const lastEpoch = engine.epochOfSlot(currentSlot);
  for (let e = 1; e <= lastEpoch; e++) {
    epochs.push({
      epoch: e,
      firstSlot: (e - 1) * epochSlots + 1,
      lastSlot: e * epochSlots,
      cp: checkpoints.find((c) => c.epoch === e) ?? null,
    });
  }

  const groups = engine.network.partitions;
  const groupOf = (id: number) => Math.max(0, groups.findIndex((g) => g.includes(id)));
  const totalActive = engine.totalActiveStake();
  const states = engine.validators();
  const validators: PosValidatorView[] = states.map((v) => ({
    id: v.id,
    stake: v.stake,
    initialStake: v.initialStake,
    slashed: v.slashed,
    online: engine.network.isOnline(v.id),
    share: !v.slashed && totalActive > 0 ? v.stake / totalActive : 0,
    group: groupOf(v.id),
  }));
  const totalInitialStake = states.reduce((s, v) => s + v.initialStake, 0);

  return { validators, totalInitialStake, currentSlot, epochSlots, blocks, missed, epochs, checkpoints };
}

/** Short status word for an epoch's checkpoint. */
export function epochLabel(cp: PosCheckpointStatus | null): string {
  if (!cp || !cp.blockId) return "No block yet";
  if (cp.finalized) return "Finalized";
  if (cp.justified) return "Justified";
  const p = cp.totalStake > 0 ? Math.round((cp.votedStake / cp.totalStake) * 100) : 0;
  return `Voting ${p}%`;
}
