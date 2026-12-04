/**
 * Pure PBFT scene model: replicas on a ring, the current round's voting
 * state (as the first honest replica sees it) and the committed chain.
 * Built from engine state only, so it is easy to unit-test.
 */
import type { Block, ByzantineStrategy } from "../../engine/kernel/types";
import type { PbftEngine, PbftPhase, PbftRoundStatus } from "../../engine/protocols/pbft";
import type { TamperStore } from "../sim/tamper";

export interface PbftNodeView {
  id: number;
  isPrimary: boolean;
  online: boolean;
  strategy: ByzantineStrategy;
  faulty: boolean;
  phase: PbftPhase;
  view: number;
  committed: number;
}

export interface PbftFrame {
  n: number;
  f: number;
  quorum: number;
  view: number;
  primary: number;
  viewNode: number;
  nodes: PbftNodeView[];
  round: PbftRoundStatus | null;
  /** Committed chain of the view node, genesis first. */
  chain: Block[];
  faultyCount: number;
  /** Per-block tamper inspection status ("tampered" | "broken") keyed by block id. */
  tamperState: Partial<Record<string, "tampered" | "broken">>;
}

export function buildPbftFrame(engine: PbftEngine, viewNode: number, tamper?: TamperStore): PbftFrame {
  const snaps = engine.replicaSnapshots();
  const view = engine.currentView();
  const nodes: PbftNodeView[] = snaps.map((s) => ({
    id: s.id,
    isPrimary: engine.primaryOf(view) === s.id,
    online: s.online,
    strategy: s.strategy,
    faulty: !s.online || s.strategy !== "honest",
    phase: s.phase,
    view: s.view,
    committed: s.committedCount,
  }));
  const chain = engine.chainOf(viewNode);
  const tamperState: Partial<Record<string, "tampered" | "broken">> = {};
  if (tamper) {
    for (const b of chain) {
      const st = tamper.stateOf(b.id);
      if (st !== "none") tamperState[b.id] = st;
    }
  }
  return {
    n: engine.nodeCount,
    f: engine.maxFaults,
    quorum: engine.quorumSize,
    view,
    primary: engine.primaryOf(view),
    viewNode,
    nodes,
    round: engine.roundStatus(viewNode),
    chain,
    faultyCount: engine.faultyCount(),
    tamperState,
  };
}

/** One word for a replica's behaviour (status tags, canvas labels). */
export function strategyWord(n: Pick<PbftNodeView, "online" | "strategy">): string {
  if (!n.online || n.strategy === "crash") return "Crashed";
  switch (n.strategy) {
    case "silent":
      return "Silent";
    case "lie":
      return "Lying";
    case "equivocate":
      return "Two-faced";
    case "delay":
      return "Slow";
    default:
      return "Honest";
  }
}

/** Plain sentence for the quorum rule at this committee size. */
export function quorumSentence(n: number, f: number, quorum: number): string {
  return `${n} replicas survive ${f} traitor${f === 1 ? "" : "s"}; ${quorum} matching votes needed`;
}
