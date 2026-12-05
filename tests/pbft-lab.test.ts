import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PbftEngine } from "../src/engine/protocols/pbft";
import { maxPbftPanOffset, targetFirstPbftIndex } from "../src/ui/canvas/drawPbft";
import { buildPbftFrame, quorumSentence, strategyWord } from "../src/ui/canvas/pbftFrame";
import { narrate } from "../src/ui/narrate";
import { makePbftConfig, PbftSimController, type LeaderFault } from "../src/ui/sim/pbftController";

/** Advance a controller in Play-sized chunks, like the rAF loop does. */
function play(sim: PbftSimController, virtualMs: number) {
  const step = 50;
  for (let t = 0; t < virtualMs; t += step) sim.advance(step);
}

describe("PBFT lab — scenario A: bad leader → view change", () => {
  for (const n of [4, 7] as const) {
    for (const kind of ["crash", "silent", "lie", "equivocate"] as LeaderFault[]) {
      it(`N=${n}: a ${kind} leader is replaced and blocks resume without conflicts`, () => {
        const sim = new PbftSimController(makePbftConfig(n, true));
        play(sim, 3000);
        assert.ok(sim.blocks >= 2, "lab should finalize blocks before the scenario starts");

        sim.faultLeader(kind);
        const run = sim.leaderFault!;
        assert.equal(run.replica, 0);
        play(sim, 9000);

        assert.ok(run.recoveredAt !== null, "a NEW-VIEW must follow the fault");
        assert.notEqual(run.newLeader, run.replica);
        assert.ok(sim.engine.currentView() > run.view, "the view must advance");
        assert.ok(sim.blocks > run.blocks, "blocks must resume under the new leader");
        assert.equal(sim.engine.hasSafetyViolation(), false);
        assert.ok(sim.story.some((l) => /new leader/.test(l.text)), "the leader change must be narrated");
      });
    }
  }

  it("restoreAll makes every replica honest and online again", () => {
    const sim = new PbftSimController(makePbftConfig(4, true));
    play(sim, 2000);
    sim.faultLeader("crash");
    sim.restoreAll();
    assert.equal(sim.engine.faultyCount(), 0);
    assert.equal(sim.leaderFault, null);
  });

  it("accumulates consecutive leader faults: N=7 survives 2 (R0→R1→R2) and N=4 stalls safely at 2", () => {
    // N=7 (f=2): crashing R0 and then faulting R1 keeps both faulty (2 <= f) and still rotates to R2.
    const sim7 = new PbftSimController(makePbftConfig(7, true));
    play(sim7, 3000);
    sim7.faultLeader("crash");
    assert.equal(sim7.leaderFault?.replica, 0);
    play(sim7, 8000);
    assert.equal(sim7.leaderFault?.newLeader, 1);
    assert.equal(sim7.engine.currentView(), 1);
    assert.equal(sim7.engine.faultyCount(), 1);

    sim7.faultLeader("lie");
    assert.equal(sim7.leaderFault?.replica, 1, "must target new leader R1");
    assert.equal(sim7.engine.faultyCount(), 2, "R0 stays faulted while R1 is also faulted");
    play(sim7, 8000);
    assert.equal(sim7.leaderFault?.newLeader, 2);
    assert.equal(sim7.engine.currentView(), 2);
    assert.equal(sim7.engine.hasSafetyViolation(), false);

    // N=4 (f=1): crashing R0 rotates to R1; faulting R1 too hits 2 > f -> Safe Stall until restoreAll().
    const sim4 = new PbftSimController(makePbftConfig(4, true));
    play(sim4, 3000);
    sim4.faultLeader("crash");
    play(sim4, 8000);
    assert.equal(sim4.leaderFault?.newLeader, 1);
    sim4.faultLeader("lie");
    assert.equal(sim4.leaderFault?.replica, 1);
    assert.equal(sim4.engine.faultyCount(), 2);
    play(sim4, 1500);
    const settled = sim4.blocks;
    play(sim4, 8000);
    assert.equal(sim4.blocks, settled, "N=4 with 2 faulty leaders must stall safely");
    assert.equal(sim4.engine.hasSafetyViolation(), false);

    sim4.restoreAll();
    play(sim4, 10000);
    assert.ok(sim4.blocks > settled, "restoreAll resumes consensus");
  });

  it("N=4: two cumulative equivocating (Two-faced) leaders genuinely halt in Safe Stall", () => {
    const sim = new PbftSimController(makePbftConfig(4, true));
    play(sim, 2500);
    sim.faultLeader("equivocate");
    play(sim, 8000);
    assert.equal(sim.engine.primaryOf(sim.engine.currentView()), 1);

    sim.faultLeader("equivocate");
    assert.equal(sim.engine.faultyCount(), 2);
    play(sim, 1500);
    const settled = sim.blocks;
    play(sim, 10000);
    assert.equal(sim.blocks, settled, "2 equivocating replicas on N=4 must stay halted in Safe Stall");
    assert.equal(sim.engine.hasSafetyViolation(), false);
  });
});

describe("PBFT lab — scenario B: the N ≥ 3f + 1 boundary", () => {
  for (const n of [4, 7] as const) {
    const f = Math.floor((n - 1) / 3);

    it(`N=${n}: f=${f} lying replicas cannot stop progress`, () => {
      const sim = new PbftSimController(makePbftConfig(n, true));
      play(sim, 3000);
      sim.setFaulty(f);
      assert.equal(sim.engine.faultyCount(), f);
      play(sim, 10000);
      assert.ok(sim.blocks - sim.blocksAtFaulty >= 3, `expected progress with f=${f} traitors`);
      assert.equal(sim.engine.hasSafetyViolation(), false);
    });

    it(`N=${n}: f+1=${f + 1} lying replicas stall safely, and restoring resumes`, () => {
      const sim = new PbftSimController(makePbftConfig(n, true));
      play(sim, 3000);
      sim.setFaulty(f + 1);
      play(sim, 1500); // in-flight commits may still land
      const settled = sim.blocks;
      play(sim, 12000);
      assert.equal(sim.blocks, settled, "no block may finalize without a 2f+1 honest quorum");
      assert.ok(sim.stalledMs() >= 12000);
      assert.equal(sim.engine.hasSafetyViolation(), false);

      sim.setFaulty(0);
      play(sim, 15000);
      assert.ok(sim.blocks > settled, "progress must resume once the traitors are gone");
      assert.equal(sim.engine.hasSafetyViolation(), false);
    });
  }

  it("never makes more than f+1 replicas faulty", () => {
    const sim = new PbftSimController(makePbftConfig(4, false));
    sim.setFaulty(9);
    assert.equal(sim.faulty, 2);
    assert.equal(sim.engine.faultyCount(), 2);
  });
});

describe("PBFT lab — controller and frame", () => {
  it("turns every network send into a sim-timed packet", () => {
    const sim = new PbftSimController(makePbftConfig(4, false));
    sim.advance(1200);
    assert.ok(sim.packets.length > 0);
    for (const p of sim.packets) {
      assert.ok(p.arriveT > p.sendT);
      assert.ok(["pre-prepare", "prepare", "commit", "view-change", "new-view"].includes(p.kind));
    }
  });

  it("observing sends does not change the simulation (identical logs)", () => {
    const a = new PbftEngine(makePbftConfig(7, true));
    const b = new PbftEngine(makePbftConfig(7, true));
    let seen = 0;
    b.network.observeSends(() => seen++);
    a.run(6000);
    b.run(6000);
    assert.ok(seen > 0);
    assert.equal(a.log.serialize(), b.log.serialize());
  });

  it("next block finalizes exactly one block and every honest replica agrees", () => {
    const sim = new PbftSimController(makePbftConfig(4, false));
    const before = sim.blocks;
    sim.stepBlock();
    assert.equal(sim.blocks, before + 1);
    for (const s of sim.engine.replicaSnapshots()) assert.equal(s.committedCount, sim.blocks);
  });

  it("builds a ring of N nodes, the round state and the committed chain", () => {
    const sim = new PbftSimController(makePbftConfig(7, false));
    sim.stepBlock();
    const frame = buildPbftFrame(sim.engine, sim.viewNode());
    assert.equal(frame.n, 7);
    assert.equal(frame.f, 2);
    assert.equal(frame.quorum, 5);
    assert.equal(frame.nodes.length, 7);
    assert.equal(frame.nodes.filter((x) => x.isPrimary).length, 1);
    assert.equal(frame.chain.length, sim.blocks + 1);
    assert.equal(frame.chain[0].parent, null);
    assert.ok(frame.round);

    sim.setFaulty(3);
    const after = buildPbftFrame(sim.engine, sim.viewNode());
    assert.equal(after.faultyCount, 3);
    assert.equal(after.nodes.filter((x) => x.faulty).map((x) => x.id).join(","), "4,5,6");
    assert.equal(strategyWord(after.nodes[6]), "Lying");
  });

  it("watches the first honest backup by default, a clicked replica on request, and falls back if it turns faulty", () => {
    const sim = new PbftSimController(makePbftConfig(4, false));
    assert.equal(sim.viewNode(), 1, "leader R0 is skipped; R1 is the first honest backup");
    sim.watch(3);
    assert.equal(sim.viewNode(), 3);
    assert.equal(buildPbftFrame(sim.engine, sim.viewNode()).viewNode, 3);
    sim.setFaulty(1); // R3 now lies
    assert.equal(sim.viewNode(), 1, "a faulty replica is never the watched one");
    sim.setFaulty(0);
    assert.equal(sim.viewNode(), 3, "the choice comes back once R3 is honest again");
    sim.watch(3);
    assert.equal(sim.focus, null, "clicking the watched replica again returns to automatic");
  });

  it("switching replica count and reset start a fresh run", () => {
    const sim = new PbftSimController(makePbftConfig(4, true));
    play(sim, 3000);
    sim.faultLeader("crash");
    sim.setReplicas(7, true);
    assert.equal(sim.n, 7);
    assert.equal(sim.leaderFault, null);
    assert.equal(sim.engine.faultyCount(), 0);
    assert.equal(sim.blocks, 1, "a fresh run is primed with one final block");
  });
});

describe("PBFT narration", () => {
  const ctx = { victim: "", viewNode: 0, reward: 0, protocol: "pbft" as const, replicas: 4, quorum: 3 };
  const say = (type: string, data: Record<string, unknown>) => narrate({ t: 0, type, data }, ctx)?.text ?? "";

  it("explains proposals, finality and leader changes in plain words", () => {
    assert.match(say("pbft.pre-prepare", { primary: 0, view: 0, seq: 5 }), /Leader Replica 0 proposed block #005/);
    assert.match(say("pbft.pre-prepare", { primary: 0, view: 0, seq: 5, malicious: "lie" }), /forged/);
    assert.match(say("pbft.finalized", { seq: 5, afterMs: 312 }), /#005 is FINAL after 312 ms: 3 of 4 replicas/);
    assert.match(say("pbft.view-change-start", { fromView: 0, toView: 1 }), /replace the leader \(view 0 → 1\)/);
    assert.match(say("pbft.new-view", { primary: 1, newView: 1, votes: 3 }), /Replica 1 .* new leader/);
  });

  it("describes faults with replica names, not validators", () => {
    assert.match(say("scenario.strategy", { node: 2, strategy: "lie" }), /Replica 2 turned traitor/);
    assert.match(say("scenario.strategy", { node: 2, strategy: "honest" }), /Replica 2 is honest again/);
    assert.match(say("net.partition", { groups: [[0, 1], [2, 3]] }), /R0\+R1 \| R2\+R3/);
    assert.equal(say("pbft.tx", {}), "");
  });

  it("states the quorum rule for both committee sizes", () => {
    assert.equal(quorumSentence(4, 1, 3), "4 replicas survive 1 traitor; 3 matching votes needed");
    assert.equal(quorumSentence(7, 2, 5), "7 replicas survive 2 traitors; 5 matching votes needed");
  });
});

describe("PBFT lab — fault sync, chain pan & immutability", () => {
  it("syncs sim.faulty with engine.faultyCount() when Scenario A faults the leader", () => {
    const sim = new PbftSimController(makePbftConfig(4, true));
    sim.faultLeader("crash");
    assert.equal(sim.engine.faultyCount(), 1);
    assert.equal(sim.faulty, 1, "Scenario B counter stays in sync with Scenario A leader fault");
  });

  it("clamps committed-chain pan offset down to Genesis (index 0)", () => {
    const sim = new PbftSimController(makePbftConfig(4, false));
    const early = buildPbftFrame(sim.engine, sim.viewNode());
    assert.equal(maxPbftPanOffset(early, 900), 0);

    for (let i = 0; i < 8; i++) sim.stepBlock();
    const later = buildPbftFrame(sim.engine, sim.viewNode());
    const maxBack = maxPbftPanOffset(later, 500);
    assert.ok(maxBack > 0);
    assert.equal(targetFirstPbftIndex(later, 500, maxBack), 0, "must reach Genesis index 0");
  });

  it("engine verifies committed blocks and detects edits without mutating chain state", () => {
    const sim = new PbftSimController(makePbftConfig(4, false));
    for (let i = 0; i < 3; i++) sim.stepBlock();
    const chain = sim.engine.chainOf(sim.viewNode());
    assert.ok(chain.length >= 4);
    const target = chain[1];
    assert.equal(sim.engine.verifyBlock(target).valid, true);

    const report = sim.engine.inspectTamper(target.id, [{ txIndex: 0, amount: 50 }]);
    assert.ok(report);
    assert.equal(report.verification.valid, false);
    assert.notEqual(report.recomputedHash, report.originalHash);
    assert.ok(report.brokenDescendants.length >= 2);
    assert.equal(sim.engine.verifyBlock(target).valid, true, "engine block remains unmutated");
  });
});
