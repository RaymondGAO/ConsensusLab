/**
 * Reads everything the canvas needs from the engine for one frame.
 * Read-only: uses only the engine's side-effect-free accessors.
 */
import type { BlockTamperReport, TamperTxEdit } from "../../engine/kernel/types";
import type { AttackStatus, MinerInfo, PowEngine } from "../../engine/protocols/pow";
import { layoutChain, type PlacedBlock } from "./layout";

export interface TamperAncestor {
  ancestorId: string;
  ancestorHeight: number;
}

export interface Frame {
  placed: PlacedBlock[];
  byId: Map<string, PlacedBlock>;
  mainHeadHeight: number;
  /** Rightmost column worth keeping on screen (public or secret tip). */
  focusCol: number;
  status: AttackStatus;
  miners: MinerInfo[];
  hasSecretLane: boolean;
  difficultyBits: number;
  reward: number;
  isFinal: (id: string) => boolean;
  /** Directly tampered blocks mapped to their full cryptographic audit report. */
  tampered: Map<string, BlockTamperReport>;
  /** Descendant blocks broken by an ancestor's tamper (pointing to earliest tampered ancestor). */
  brokenBy: Map<string, TamperAncestor>;
}

export function buildFrame(
  engine: PowEngine,
  tamperedEdits?: ReadonlyMap<string, ReadonlyMap<number, number>>,
): Frame {
  const blocks = engine.allBlocks();
  const main = engine.chainOf(0);
  const mainIds = main.map((b) => b.id);
  const mainSet = new Set(mainIds);
  const miners = engine.minerInfo();

  const privateIds: string[] = [];
  for (const m of miners) {
    if (m.strategy === "withhold") {
      for (const b of engine.privateBranch(m.id)) privateIds.push(b.id);
    }
  }

  // Blocks some node still follows but node 0 does not = live forks.
  const followed = new Set<string>();
  for (const m of miners) {
    let cur = engine.tree.get(m.followingHead);
    while (cur && !mainSet.has(cur.block.id) && !followed.has(cur.block.id)) {
      followed.add(cur.block.id);
      cur = cur.block.parent ? engine.tree.get(cur.block.parent) : undefined;
    }
  }

  const placed = layoutChain({ blocks, mainChain: mainIds, privateBranch: privateIds, followed });
  const byId = new Map(placed.map((p) => [p.block.id, p]));
  const mainHeadHeight = main[main.length - 1]?.height ?? 0;
  let focusCol = mainHeadHeight;
  for (const p of placed) if (p.kind === "private" || p.kind === "competing") focusCol = Math.max(focusCol, p.col);

  const tampered = new Map<string, BlockTamperReport>();
  const brokenBy = new Map<string, TamperAncestor>();
  if (tamperedEdits && tamperedEdits.size > 0) {
    const reports: BlockTamperReport[] = [];
    for (const [blockId, editsMap] of tamperedEdits) {
      const edits: TamperTxEdit[] = [...editsMap.entries()].map(([txIndex, amount]) => ({ txIndex, amount }));
      const report = engine.inspectTamper(blockId, edits);
      if (report) {
        tampered.set(blockId, report);
        reports.push(report);
      }
    }
    reports.sort((a, b) => a.blockHeight - b.blockHeight);
    for (const report of reports) {
      for (const descId of report.brokenDescendants) {
        if (!brokenBy.has(descId)) {
          brokenBy.set(descId, { ancestorId: report.blockId, ancestorHeight: report.blockHeight });
        }
      }
    }
  }

  return {
    placed,
    byId,
    mainHeadHeight,
    focusCol,
    status: engine.attackStatus(),
    miners,
    hasSecretLane: miners.some((m) => m.strategy === "withhold"),
    difficultyBits: engine.difficulty,
    reward: engine.reward,
    isFinal: (id) => engine.isFinal(id),
    tampered,
    brokenBy,
  };
}
