import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { maxPosPanOffset, targetFirstSlot } from "../src/ui/canvas/drawPosChain";
import { buildPosFrame, epochLabel } from "../src/ui/canvas/posFrame";
import { narrate } from "../src/ui/narrate";
import { makePosConfig, PosSimController } from "../src/ui/sim/posController";

/** Advance a controller in Play-sized chunks, like the rAF loop does. */
function play(sim: PosSimController, virtualMs: number) {
  const step = 50;
  for (let t = 0; t < virtualMs; t += step) sim.advance(step);
}

describe("PoS lab — scenario A: equivocation → slashing", () => {
  it("slashes Validator 3, burns half its stake, and finality keeps advancing", () => {
    const sim = new PosSimController(makePosConfig(true));
    play(sim, 6000);
    const before = sim.engine.finalizedCheckpoint(0).epoch;
    assert.ok(before >= 1, "lab should finalize an epoch before the scenario starts");

    assert.equal(sim.doubleVote(3), true);
    play(sim, 6000);

    const v3 = sim.engine.validators().find((v) => v.id === 3)!;
    assert.equal(v3.slashed, true);
    assert.equal(v3.stake, v3.initialStake / 2);
    assert.ok(sim.engine.finalizedCheckpoint(0).epoch > before, "finality must continue without the slashed validator");
    assert.ok(sim.story.some((l) => /SLASHED/.test(l.text)), "slashing must be narrated");
    assert.equal(sim.lastDoubleVote?.slashingOn, true);
  });

  it("with slashing off, the double vote is detected but unpunished", () => {
    const sim = new PosSimController(makePosConfig(true));
    play(sim, 6000);
    sim.setSlashing(false);
    sim.doubleVote(3);
    play(sim, 3000);
    const v3 = sim.engine.validators().find((v) => v.id === 3)!;
    assert.equal(v3.slashed, false);
    assert.equal(v3.stake, v3.initialStake);
    assert.ok(sim.story.some((l) => /lost nothing/.test(l.text)));

    // Turning slashing back ON later in the same epoch must not retroactively slash V3's honest vote.
    sim.setSlashing(true);
    play(sim, 4000);
    assert.equal(sim.engine.validators().find((v) => v.id === 3)!.slashed, false);
  });
});

describe("PoS lab — scenario B: nothing-at-stake → finality stall", () => {
  it("freezes finality during the 60/40 split until manual heal, records free double votes, and allows repeating rounds", () => {
    const sim = new PosSimController(makePosConfig(true));
    play(sim, 6000);
    sim.allowNothingAtStake();
    sim.splitNetwork();
    assert.equal(sim.isSplit, true);
    const frozenAt = sim.finalizedAtSplit!;

    // Stays split indefinitely until manually reconnected; finality stays frozen (at most one in-flight epoch).
    play(sim, 4000);
    assert.equal(sim.isSplit, true, "split must remain active until manual reconnect");
    assert.ok(sim.engine.finalizedCheckpoint(0).epoch <= frozenAt + 1);
    assert.ok(buildPosFrame(sim.engine).blocks.some((b) => b.lane === 1), "the other group's branch should be visible");

    sim.heal();
    play(sim, 8000);
    assert.equal(sim.isSplit, false);
    assert.equal(sim.healedOnce, true);
    assert.ok(sim.unpunished > 0, "validators should back both branches for free");
    assert.ok(sim.engine.finalizedCheckpoint(0).epoch > frozenAt + 1, "finality resumes after reconnecting");
    const heads = new Set([0, 1, 2, 3].map((id) => sim.engine.headOf(id)!.id));
    assert.equal(heads.size, 1, "all validators converge after heal");
    assert.ok(sim.story.some((l) => /split into two groups/.test(l.text)));
    assert.ok(sim.story.some((l) => /reconnected/.test(l.text)));

    sim.restoreSlashing();
    assert.equal(sim.engine.isSlashingEnabled, true);
    assert.equal(sim.engine.isNothingAtStake, false);

    // Round 2: calling allowNothingAtStake starts a clean fresh round on the same chain
    sim.allowNothingAtStake();
    assert.equal(sim.healedOnce, false);
    assert.equal(sim.unpunished, 0);
    sim.splitNetwork();
    assert.equal(sim.isSplit, true);
    play(sim, 2500);
    sim.heal();
    play(sim, 4000);
    assert.equal(sim.healedOnce, true);
    assert.equal(sim.isSplit, false);
  });

  it("does not retroactively slash honest validators when re-enabling slashing mid-epoch after a split", () => {
    const sim = new PosSimController(makePosConfig(true));
    play(sim, 6000);
    sim.allowNothingAtStake();
    sim.splitNetwork();
    play(sim, 2500);
    sim.heal();
    // Advance right past heal so multi-branch no-penalty votes happen in the current epoch
    play(sim, 1200);
    assert.equal(sim.isSplit, false);
    assert.ok(sim.unpunished > 0, "free double votes should be observed during no-penalty heal");

    // Immediately re-enable slashing mid-epoch and advance several epochs
    sim.restoreSlashing();
    play(sim, 8000);
    const slashedHonest = sim.engine.validators().filter((v) => v.slashed);
    assert.equal(slashedHonest.length, 0, "honest validators must not be retroactively slashed");

    // Explicit malicious double-vote must still slash Validator 3 immediately
    assert.equal(sim.doubleVote(3), true);
    play(sim, 2000);
    const v3 = sim.engine.validators().find((v) => v.id === 3)!;
    assert.equal(v3.slashed, true, "explicit double-vote must still be slashed after restoring slashing");
    assert.equal(
      sim.engine.validators().filter((v) => v.slashed).length,
      1,
      "only the explicitly equivocating validator should be slashed",
    );
  });

  it("reset clears scenario state and restarts from genesis", () => {
    const sim = new PosSimController(makePosConfig(true));
    play(sim, 4000);
    sim.allowNothingAtStake();
    sim.splitNetwork();
    sim.reset();
    assert.equal(sim.isSplit, false);
    assert.equal(sim.unpunished, 0);
    assert.equal(sim.engine.isSlashingEnabled, true);
    assert.equal(sim.engine.slot, 3, "reset primes three slots");
  });
});

describe("PoS lab — timeline frame", () => {
  it("places node 0's chain in lane 0, marks checkpoints, missed slots and statuses", () => {
    const sim = new PosSimController(makePosConfig(false));
    for (let i = 0; i < 16; i++) sim.stepSlot();
    const f = buildPosFrame(sim.engine);
    assert.equal(f.currentSlot, 19);
    assert.equal(f.epochs.length, sim.engine.epoch);
    const main = f.blocks.filter((b) => b.lane === 0 && b.status !== "genesis");
    assert.ok(main.length + f.missed.size >= f.currentSlot - 1);
    assert.ok(main.some((b) => b.status === "finalized"));
    assert.ok(main.some((b) => b.checkpoint));
    for (const b of main) assert.ok(b.parentSlot !== null && b.parentSlot < b.slot);
    assert.equal(epochLabel(f.epochs[0].cp), "Finalized");
  });
});

describe("PoS narration", () => {
  const ctx = { victim: "", viewNode: 0, reward: 2 };
  it("explains proposals, justification, finality and slashing in plain words", () => {
    assert.match(narrate({ t: 1, type: "pos.block-proposed", data: { proposer: 2, slot: 7, height: 6 } }, ctx)!.text, /stake lottery picked Validator 2/);
    const j = narrate({ t: 2, type: "pos.checkpoint-justified", data: { node: 0, epoch: 3, height: 9, votedStake: 84, totalStake: 100 } }, ctx)!;
    assert.equal(j.tone, "good");
    assert.match(j.text, /JUSTIFIED.*84%/);
    assert.match(narrate({ t: 3, type: "pos.checkpoint-finalized", data: { node: 0, epoch: 2, height: 5 } }, ctx)!.text, /FINALIZED.*never be reversed/);
    const s = narrate({ t: 4, type: "pos.slashed", data: { validator: 3, reason: "double-vote", burned: 8 } }, ctx)!;
    assert.equal(s.tone, "bad");
    assert.match(s.text, /Validator 3 .*SLASHED: 8 staked coins burned/);
    assert.match(narrate({ t: 5, type: "pos.equivocation-unpunished", data: { validator: 1, reason: "double-vote", epoch: 4 } }, ctx)!.text, /lost nothing/);
  });

  it("reports per-node checkpoint events only for the viewed node", () => {
    assert.equal(narrate({ t: 1, type: "pos.checkpoint-justified", data: { node: 2, epoch: 1 } }, ctx), null);
    assert.equal(narrate({ t: 1, type: "pos.reorg", data: { node: 1, depth: 2 } }, ctx), null);
    assert.equal(narrate({ t: 1, type: "net.send", data: {} }, ctx), null);
  });

  it("describes the network split and heal", () => {
    assert.match(narrate({ t: 1, type: "net.partition", data: { groups: [[0, 1], [2, 3]] } }, ctx)!.text, /V0\+V1 \| V2\+V3/);
    assert.match(narrate({ t: 2, type: "net.heal", data: {} }, ctx)!.text, /reconnected/);
  });

  it("does not swallow node 0 fork narration when another node sees the fork first", () => {
    const sim = new PosSimController(makePosConfig(false));
    const before = sim.story.length;
    sim.engine.log.event("pos.fork-observed", { node: 2, height: 99 });
    assert.equal(sim.story.length, before, "non-0 node fork event should stay silent");
    sim.engine.log.event("pos.fork-observed", { node: 0, height: 99 });
    assert.equal(sim.story.length, before + 1, "node 0 fork event must still be narrated");
    assert.match(sim.story[0].text, /block.*#99.*forked|Two different blocks #99/);
  });
});

describe("PoS lab — pan clamping & block immutability", () => {
  it("clamps pan offset cleanly on wide and narrow canvases down to Genesis (slot 0)", () => {
    const sim = new PosSimController(makePosConfig(false));
    const early = buildPosFrame(sim.engine);
    assert.equal(maxPosPanOffset(early, 1000), 0, "wide canvas with few slots should not pan");

    for (let i = 0; i < 10; i++) sim.stepSlot();
    const later = buildPosFrame(sim.engine);
    const maxNarrow = maxPosPanOffset(later, 340);
    assert.ok(maxNarrow > 0);
    assert.equal(targetFirstSlot(later, 340, maxNarrow), 0, "narrow canvas must reach Genesis slot 0");
  });

  it("engine verifies intact blocks and detects any modified transaction without mutating state", () => {
    const sim = new PosSimController(makePosConfig(true));
    for (let i = 0; i < 4; i++) sim.stepSlot();
    const chain = sim.engine.chainOf(0);
    assert.ok(chain.length >= 4);
    const target = chain[1];
    const origAmount = target.txs[0].amount;

    assert.equal(sim.engine.verifyBlock(target).valid, true);
    const report = sim.engine.inspectTamper(target.id, [{ txIndex: 0, amount: origAmount + 77 }]);
    assert.ok(report);
    assert.equal(report.verification.valid, false);
    assert.notEqual(report.recomputedHash, report.originalHash);
    assert.notEqual(report.tamperedMerkleRoot, report.originalMerkleRoot);
    assert.ok(report.brokenDescendants.length >= 2);
    assert.equal(sim.engine.verifyBlock(target).valid, true, "engine block stays unmutated");
  });
});
