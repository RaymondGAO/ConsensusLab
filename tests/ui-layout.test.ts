import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Block } from "../src/engine/kernel/types";
import { MIN_CAM_X, camBounds, newViewState, panCamera, seedEntranceWave } from "../src/ui/canvas/drawChain";
import { edgeRayGeometry } from "../src/ui/canvas/MinerBurstLayer";
import { layoutChain } from "../src/ui/canvas/layout";
import { narrate } from "../src/ui/narrate";

const blk = (id: string, parent: string | null, height: number): Block => ({
  id,
  parent,
  height,
  creator: "miner-0",
  txs: [],
  time: height,
  extra: {},
});

describe("canvas layout", () => {
  //      g ─ a ─ b ─ c        main
  //           \
  //            x ─ y          attacker's secret branch
  //       \─ o                orphan at height 1
  const blocks = [
    blk("g", null, 0),
    blk("a", "g", 1),
    blk("o", "g", 1),
    blk("b", "a", 2),
    blk("x", "a", 2),
    blk("c", "b", 3),
    blk("y", "x", 3),
  ];

  it("puts the main chain in lane 0, the secret branch in lane -1, orphans below", () => {
    const placed = layoutChain({
      blocks,
      mainChain: ["g", "a", "b", "c"],
      privateBranch: ["x", "y"],
      followed: new Set(),
    });
    const lane = (id: string) => placed.find((p) => p.block.id === id)!;
    for (const id of ["a", "b", "c"]) assert.deepEqual([lane(id).lane, lane(id).kind], [0, "main"]);
    assert.equal(lane("g").kind, "genesis");
    for (const id of ["x", "y"]) assert.deepEqual([lane(id).lane, lane(id).kind], [-1, "private"]);
    assert.deepEqual([lane("o").lane, lane("o").kind], [1, "orphan"]);
    assert.equal(lane("c").col, 3);
  });

  it("after a reorg the old public blocks become orphans sharing one side lane", () => {
    const placed = layoutChain({
      blocks,
      mainChain: ["g", "a", "x", "y"],
      privateBranch: [],
      followed: new Set(),
    });
    const b = placed.find((p) => p.block.id === "b")!;
    const c = placed.find((p) => p.block.id === "c")!;
    assert.equal(b.kind, "orphan");
    assert.equal(c.lane, b.lane); // the dropped branch stays together
    assert.ok(b.lane >= 1);
  });

  it("marks branches some node still follows as competing forks", () => {
    const placed = layoutChain({
      blocks,
      mainChain: ["g", "a", "b", "c"],
      privateBranch: [],
      followed: new Set(["x", "y"]),
    });
    assert.equal(placed.find((p) => p.block.id === "y")!.kind, "competing");
  });

  it("pans camera within bounds, detaches followTip on back-scroll, and snaps back at the right edge", () => {
    const view = newViewState();
    const { min, max } = camBounds(8, 720);
    assert.equal(min, MIN_CAM_X);
    assert.ok(max > min);
    view.camX = max;

    // Swipe back toward genesis detaches followTip.
    panCamera(view, -200, 8, 720);
    assert.equal(view.followTip, false);
    assert.equal(view.camX, max - 200);

    // Clamps cleanly at MIN_CAM_X so genesis stays framed.
    panCamera(view, -10_000, 8, 720);
    assert.equal(view.camX, MIN_CAM_X);
    assert.equal(view.followTip, false);

    // Swiping back to the live edge re-engages automatic tip tracking.
    panCamera(view, 10_000, 8, 720);
    assert.equal(view.camX, max);
    assert.equal(view.followTip, true);
  });

  it("seeds a left-to-right staggered block entrance wave and spawns edge bursts strictly outside the miner card", () => {
    const view = newViewState();
    const visible = [
      { block: blk("b0", null, 0), col: 0 },
      { block: blk("b1", "b0", 1), col: 1 },
      { block: blk("b2", "b1", 2), col: 2 },
    ];
    seedEntranceWave(view, visible, 1000, false);
    assert.equal(view.wavePending, false);
    assert.ok(view.bornAt.get("b0")! < view.bornAt.get("b1")!);
    assert.ok(view.bornAt.get("b1")! < view.bornAt.get("b2")!);

    // Reduced motion reveals immediately with past timestamps.
    view.wavePending = true;
    seedEntranceWave(view, visible, 2000, true);
    for (const p of visible) assert.ok(view.bornAt.get(p.block.id)! < 2000);

    // Every emitted burst ray starts outside the miner card border and reaches the viewport edge.
    const rect = { left: 100, top: 500, width: 200, height: 120 };
    const vw = 1280;
    const vh = 800;
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2 + Math.PI / 12;
      const g = edgeRayGeometry(rect, angle, vw, vh, 6);
      const insideX = g.startX > rect.left && g.startX < rect.left + rect.width;
      const insideY = g.startY > rect.top && g.startY < rect.top + rect.height;
      assert.equal(insideX && insideY, false, `ray ${i} started inside card`);
      const endX = g.startX + g.dx * g.travel;
      const endY = g.startY + g.dy * g.travel;
      assert.ok(endX <= 0 || endX >= vw || endY <= 0 || endY >= vh, `ray ${i} did not reach viewport edge`);
    }
  });
});

describe("story narration", () => {
  const ctx = { victim: "bob", viewNode: 0, reward: 50 };

  it("describes mining, secret mining and the reversal in plain words", () => {
    const mined = narrate({ t: 1, type: "pow.block-mined", data: { miner: 1, height: 12 } }, ctx);
    assert.match(mined!.text, /miner-1 .*block #12 .*\+50 coins/);

    const secret = narrate({ t: 2, type: "pow.selfish-block", data: { miner: 3, height: 5 } }, ctx);
    assert.equal(secret!.tone, "attack");
    assert.match(secret!.text, /secretly/);

    const reversed = narrate({ t: 3, type: "pow.double-spend", data: {} }, ctx);
    assert.match(reversed!.text, /bob's payment was REVERSED/);
  });

  it("reports per-node events only for the viewed node and skips noise", () => {
    assert.equal(narrate({ t: 1, type: "pow.reorg", data: { node: 2, depth: 3 } }, ctx), null);
    assert.match(narrate({ t: 1, type: "pow.reorg", data: { node: 0, depth: 3 } }, ctx)!.text, /3 blocks were thrown away/);
    assert.equal(narrate({ t: 1, type: "pow.tx", data: {} }, ctx), null);
  });

  it("describes tamper detection and restoration events", () => {
    const tampered = narrate(
      {
        t: 5,
        type: "scenario.tamper",
        data: { height: 2, originalAmount: 50, tamperedAmount: 500, brokenDescendants: 3 },
      },
      ctx,
    );
    assert.equal(tampered!.tone, "bad");
    assert.match(tampered!.text, /Block #002 was tampered \(50 → 500 coins\)/);
    assert.match(tampered!.text, /3 descendant blocks broke/);

    const restoredOne = narrate({ t: 6, type: "scenario.tamper-restored", data: { height: 2 } }, ctx);
    assert.equal(restoredOne!.tone, "good");
    assert.match(restoredOne!.text, /Restored block #002/);

    const restoredAll = narrate({ t: 7, type: "scenario.tamper-restored", data: { all: true } }, ctx);
    assert.equal(restoredAll!.tone, "good");
    assert.match(restoredAll!.text, /Restored all tampered blocks/);
  });
});
