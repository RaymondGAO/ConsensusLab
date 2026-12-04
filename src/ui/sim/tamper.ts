/**
 * Shared non-destructive tamper inspection state for PoS and PBFT controllers.
 * Mirrors PoW's SimController tamper overlay without mutating engine state.
 */
import type { Block, BlockTamperReport, TamperTxEdit } from "../../engine/kernel/types";

export interface TamperCapableEngine {
  inspectTamper(blockId: string, edits: readonly TamperTxEdit[]): BlockTamperReport | null;
  recordTamperEvent(kind: "tampered" | "restored", data: Record<string, unknown>): void;
}

export interface BrokenLinkInfo {
  ancestorId: string;
  ancestorHeight: number;
}

export class TamperStore {
  private editsByBlock = new Map<string, Map<number, number>>();
  tamperedBlocks = new Map<string, BlockTamperReport>();
  brokenDescendants = new Map<string, BrokenLinkInfo>();

  get hasTampers(): boolean {
    return this.tamperedBlocks.size > 0;
  }

  stateOf(blockId: string): "none" | "tampered" | "broken" {
    if (this.tamperedBlocks.has(blockId)) return "tampered";
    if (this.brokenDescendants.has(blockId)) return "broken";
    return "none";
  }

  reportOf(blockId: string): BlockTamperReport | null {
    return this.tamperedBlocks.get(blockId) ?? null;
  }

  brokenOf(blockId: string): BrokenLinkInfo | null {
    return this.brokenDescendants.get(blockId) ?? null;
  }

  clear(): void {
    this.editsByBlock.clear();
    this.tamperedBlocks.clear();
    this.brokenDescendants.clear();
  }

  /** Recompute descendant sets after new blocks arrive (keeps overlay accurate). */
  refresh(engine: TamperCapableEngine): void {
    if (this.editsByBlock.size === 0) return;
    this.tamperedBlocks.clear();
    for (const [blockId, map] of [...this.editsByBlock.entries()]) {
      const edits: TamperTxEdit[] = [...map.entries()].map(([txIndex, amount]) => ({ txIndex, amount }));
      const report = engine.inspectTamper(blockId, edits);
      if (report) this.tamperedBlocks.set(blockId, report);
      else this.editsByBlock.delete(blockId);
    }
    this.rebuildBroken();
  }

  apply(
    engine: TamperCapableEngine,
    block: Block,
    txIndex: number,
    amount: number,
  ): BlockTamperReport | null {
    if (block.parent === null) return null;
    const origAmount = block.txs[txIndex]?.amount ?? 0;
    const map = new Map(this.editsByBlock.get(block.id) ?? []);
    if (amount === origAmount) {
      map.delete(txIndex);
    } else {
      map.set(txIndex, amount);
    }

    if (map.size === 0) {
      this.editsByBlock.delete(block.id);
      const had = this.tamperedBlocks.delete(block.id);
      this.rebuildBroken();
      if (had) engine.recordTamperEvent("restored", { blockId: block.id, height: block.height });
      return null;
    }

    const edits: TamperTxEdit[] = [...map.entries()].map(([idx, amt]) => ({ txIndex: idx, amount: amt }));
    const report = engine.inspectTamper(block.id, edits);
    if (!report) return null;

    this.editsByBlock.set(block.id, map);
    this.tamperedBlocks.set(block.id, report);
    this.rebuildBroken();
    engine.recordTamperEvent("tampered", {
      blockId: block.id,
      height: block.height,
      txIndex,
      originalAmount: origAmount,
      tamperedAmount: amount,
      brokenDescendants: report.brokenDescendants.length,
    });
    return report;
  }

  restoreBlock(engine: TamperCapableEngine, blockId: string): void {
    const prev = this.tamperedBlocks.get(blockId);
    this.editsByBlock.delete(blockId);
    this.tamperedBlocks.delete(blockId);
    this.rebuildBroken();
    if (prev) engine.recordTamperEvent("restored", { blockId, height: prev.blockHeight });
  }

  restoreAll(engine: TamperCapableEngine): void {
    if (this.tamperedBlocks.size === 0) return;
    this.clear();
    engine.recordTamperEvent("restored", { all: true });
  }

  private rebuildBroken(): void {
    this.brokenDescendants.clear();
    const sorted = [...this.tamperedBlocks.values()].sort((a, b) => a.blockHeight - b.blockHeight);
    for (const report of sorted) {
      for (const descId of report.brokenDescendants) {
        if (!this.brokenDescendants.has(descId)) {
          this.brokenDescendants.set(descId, {
            ancestorId: report.blockId,
            ancestorHeight: report.blockHeight,
          });
        }
      }
    }
  }
}
