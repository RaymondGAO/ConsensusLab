/**
 * Pure layout of the block tree into lanes for the canvas.
 *
 *   lane -1  : the attacker's hidden branch (only while it is withholding)
 *   lane  0  : the public chain followed by node 0
 *   lane 1.. : other branches — "competing" if some node still follows
 *              them (a live fork), otherwise "orphaned" (thrown away)
 *
 * Columns are block heights, so blocks at the same height line up.
 */
import type { Block } from "../../engine/kernel/types";

export type BlockKind = "genesis" | "main" | "private" | "competing" | "orphan";

export interface PlacedBlock {
  block: Block;
  col: number;
  lane: number;
  kind: BlockKind;
}

export interface LayoutInput {
  blocks: Block[];
  /** Ids on the public chain (genesis → head) of the reference node. */
  mainChain: string[];
  /** Ids of the attacker's hidden branch. */
  privateBranch: string[];
  /** Ids on any node's current chain (to tell live forks from orphans). */
  followed: Set<string>;
}

export function layoutChain(input: LayoutInput): PlacedBlock[] {
  const main = new Set(input.mainChain);
  const priv = new Set(input.privateBranch);
  const byId = new Map(input.blocks.map((b) => [b.id, b]));
  const sorted = [...input.blocks].sort((a, b) => a.height - b.height || a.time - b.time);

  const laneOf = new Map<string, number>();
  /** Last column occupied per side lane (index = lane number). */
  const laneEnd: number[] = [];
  /** Lanes already continued by some child (a second child needs a new lane). */
  const continued = new Set<string>();
  const out: PlacedBlock[] = [];

  for (const b of sorted) {
    let lane: number;
    let kind: BlockKind;
    if (b.parent === null) {
      lane = 0;
      kind = "genesis";
    } else if (main.has(b.id)) {
      lane = 0;
      kind = "main";
    } else if (priv.has(b.id)) {
      lane = -1;
      kind = "private";
    } else {
      kind = input.followed.has(b.id) ? "competing" : "orphan";
      const parentLane = b.parent ? laneOf.get(b.parent) : undefined;
      const parent = b.parent ? byId.get(b.parent) : undefined;
      if (
        parentLane !== undefined &&
        parentLane > 0 &&
        parent &&
        !continued.has(parent.id) &&
        laneEnd[parentLane] === parent.height // nobody else took the lane since
      ) {
        lane = parentLane; // extend the parent's side branch
      } else {
        lane = 1;
        while ((laneEnd[lane] ?? -Infinity) >= b.height) lane++;
      }
      laneEnd[lane] = b.height;
    }
    if (b.parent) continued.add(b.parent);
    laneOf.set(b.id, lane);
    out.push({ block: b, col: b.height, lane, kind });
  }
  return out;
}
