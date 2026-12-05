import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PbftEngine, type PbftConfig } from "../src/engine/protocols/pbft";

function config(overrides: Partial<PbftConfig> = {}): PbftConfig {
  return {
    seed: 2026,
    nodeCount: 4,
    proposalIntervalMs: 200,
    viewChangeTimeoutMs: 700,
    txLambda: 5,
    maxBlockTx: 10,
    genesisBalances: { alice: 200, bob: 200, carol: 200 },
    latencyMs: 15,
    jitterMs: 5,
    dropRate: 0,
    ...overrides,
  };
}

describe("PbftEngine — honest network & deterministic finality", () => {
  it("commits valid blocks with immediate finality and zero forks (N=4, f=1, quorum=3)", () => {
    const engine = new PbftEngine(config());
    assert.equal(engine.nodeCount, 4);
    assert.equal(engine.maxFaults, 1);
    assert.equal(engine.quorumSize, 3);

    engine.run(3000);

    const chain0 = engine.chainOf(0);
    assert.ok(chain0.length >= 6, `expected >=6 blocks, got ${chain0.length}`);
    for (let i = 1; i < chain0.length; i++) {
      assert.equal(chain0[i].parent, chain0[i - 1].id);
      assert.equal(chain0[i].height, i);
      const { valid, error } = engine.verifyBlock(chain0[i]);
      assert.ok(valid, `block ${i}: ${error}`);
    }

    assert.equal(engine.hasSafetyViolation(), false);
    const heads = new Set([0, 1, 2, 3].map((id) => engine.headOf(id)?.id));
    assert.equal(heads.size, 1);

    assert.equal(engine.metrics.get("pbft.finalized"), engine.metrics.get("pbft.blocks"));
    const stats = engine.metrics.statsOf("pbft.finality-ms");
    assert.ok(stats && stats.count > 0 && stats.avg < 200);
  });

  it("detects tampered blocks via SHA-256 verification", () => {
    const engine = new PbftEngine(config());
    engine.run(2000);
    const chain = engine.chainOf(0);
    const target = chain[Math.floor(chain.length / 2)];
    const { valid, error } = engine.tamper(target.id, (txs) => {
      if (txs.length > 0) {
        txs[0] = { ...txs[0], amount: txs[0].amount + 1 };
      } else {
        txs.push({ id: "fake", from: "alice", to: "bob", amount: 50, nonce: 99 });
      }
    });
    assert.equal(valid, false);
    assert.ok(error.includes("modified") || error.includes("mismatch"));
  });

  it("reproduces identical event logs for the same seed", () => {
    const a = new PbftEngine(config({ seed: 999 }));
    const b = new PbftEngine(config({ seed: 999 }));
    a.run(2500);
    b.run(2500);
    assert.equal(a.log.serialize(), b.log.serialize());
  });
});

describe("PbftEngine — view changes & Byzantine fault tolerance (<= f)", () => {
  it("recovers via view change when primary crashes (N=4, f=1)", () => {
    const engine = new PbftEngine(config({ txLambda: 0 }));
    engine.setStrategy(0, "crash");
    engine.run(3500);

    assert.ok(engine.currentView() >= 1, `expected view >= 1, got ${engine.currentView()}`);
    assert.ok(engine.metrics.get("pbft.view-changes") >= 1);
    assert.ok(
      engine.chainOf(1).length >= 5,
      `expected >=5 blocks after view change, got ${engine.chainOf(1).length}`,
    );
    assert.equal(engine.hasSafetyViolation(), false);
  });

  it("recovers via view change when primary is silent", () => {
    const engine = new PbftEngine(config({ txLambda: 0 }));
    engine.setStrategy(0, "silent");
    engine.run(3500);

    assert.ok(engine.currentView() >= 1);
    assert.ok(engine.chainOf(1).length >= 5);
    assert.equal(engine.hasSafetyViolation(), false);
  });

  it("rejects forged proposals from a lying primary and advances view", () => {
    const engine = new PbftEngine(config({ txLambda: 0 }));
    engine.setStrategy(0, "lie");
    engine.run(3500);

    assert.ok(engine.metrics.get("pbft.rejected") > 0);
    assert.ok(engine.currentView() >= 1);
    assert.ok(engine.chainOf(1).length >= 5);
    assert.equal(engine.hasSafetyViolation(), false);
  });

  it("preserves safety and recovers via view change when primary equivocates", () => {
    const engine = new PbftEngine(config({ txLambda: 0 }));
    engine.setStrategy(0, "equivocate");
    engine.run(3500);

    assert.equal(engine.hasSafetyViolation(), false);
    assert.ok(engine.currentView() >= 1);
    assert.ok(engine.chainOf(1).length >= 5);
    const honestHeads = new Set([1, 2, 3].map((id) => engine.headOf(id)?.id));
    assert.equal(honestHeads.size, 1);
  });

  it("escalates across two consecutive crashed primaries in N=7 (f=2)", () => {
    const engine = new PbftEngine(config({ nodeCount: 7, txLambda: 0 }));
    assert.equal(engine.maxFaults, 2);
    assert.equal(engine.quorumSize, 5);

    engine.setStrategy(0, "crash");
    engine.setStrategy(1, "crash");
    engine.run(5000);

    assert.ok(engine.currentView() >= 2, `expected view >= 2, got ${engine.currentView()}`);
    assert.ok(engine.chainOf(2).length >= 5);
    assert.equal(engine.hasSafetyViolation(), false);
  });
});

describe("PbftEngine — N >= 3f + 1 bound, partitions & O(N^2) scaling", () => {
  it("stalls safely with f+1 faulty replicas and resumes when one recovers", () => {
    const engine = new PbftEngine(config({ nodeCount: 4, txLambda: 0 }));
    engine.run(1000);
    assert.ok(engine.metrics.get("pbft.blocks") >= 2);

    engine.setStrategy(0, "crash");
    engine.setStrategy(1, "crash");
    // Let any already in-flight commit packets settle, then verify zero further progress.
    engine.run(1100);
    const settled = engine.metrics.get("pbft.blocks");
    engine.run(3600);
    assert.equal(engine.metrics.get("pbft.blocks"), settled);
    assert.equal(engine.hasSafetyViolation(), false);

    engine.setStrategy(1, "honest");
    engine.run(7000);
    assert.ok(
      engine.metrics.get("pbft.blocks") > settled,
      `expected commits to resume after recovery (settled=${settled}, after=${engine.metrics.get("pbft.blocks")})`,
    );
    assert.equal(engine.hasSafetyViolation(), false);
  });

  it("stalls safely under a 50/50 network partition and converges after healing", () => {
    const engine = new PbftEngine(config({ nodeCount: 4, txLambda: 0 }));
    engine.run(1000);

    engine.network.partition([
      [0, 1],
      [2, 3],
    ]);
    engine.run(1100);
    const settled = engine.metrics.get("pbft.blocks");
    engine.run(3600);
    assert.equal(engine.metrics.get("pbft.blocks"), settled);
    assert.equal(engine.hasSafetyViolation(), false);

    engine.network.heal();
    engine.run(7500);
    assert.ok(engine.metrics.get("pbft.blocks") > settled);
    assert.equal(engine.hasSafetyViolation(), false);
    const heads = new Set([0, 1, 2, 3].map((id) => engine.headOf(id)?.id));
    assert.equal(heads.size, 1);
  });

  it("catches up a recovered primary to the new view and chain", () => {
    const engine = new PbftEngine(config({ nodeCount: 4, txLambda: 0 }));
    engine.setStrategy(0, "crash");
    engine.run(3000);
    assert.ok(engine.currentView() >= 1);
    assert.ok(engine.chainOf(1).length >= 4);

    // Replica 0 recovers behind on view 0 and catches up cleanly.
    engine.setStrategy(0, "honest");
    engine.run(4500);
    assert.equal(engine.headOf(0)!.id, engine.headOf(1)!.id);
    assert.equal(engine.hasSafetyViolation(), false);
  });

  it("preserves safety and liveness across 15 randomized seeds with packet drops & faults", () => {
    for (let seed = 200; seed < 215; seed++) {
      const engine = new PbftEngine(config({ seed, nodeCount: 4, dropRate: 0.03 }));
      if (seed % 3 === 0) engine.setStrategy(0, "equivocate");
      else if (seed % 3 === 1) engine.setStrategy(0, "crash");
      // With 1 of 4 nodes faulty and 3% packet drop, any dropped vote triggers a view change,
      // so allow enough virtual time for multiple view-change recoveries.
      engine.run(8000);
      assert.equal(engine.hasSafetyViolation(), false, `seed ${seed} violated safety`);
      assert.ok(engine.metrics.get("pbft.blocks") >= 3, `seed ${seed} lacked liveness`);
    }
  });

  it("exhibits quadratic O(N^2) message complexity per block as N grows", () => {
    const small = new PbftEngine(config({ nodeCount: 4, txLambda: 0 }));
    small.run(2500);
    const msgPerBlock4 =
      small.metrics.get("net.messages") / Math.max(1, small.metrics.get("pbft.blocks"));

    const large = new PbftEngine(config({ nodeCount: 10, txLambda: 0 }));
    large.run(2500);
    const msgPerBlock10 =
      large.metrics.get("net.messages") / Math.max(1, large.metrics.get("pbft.blocks"));

    assert.ok(
      msgPerBlock10 > msgPerBlock4 * 4,
      `expected O(N^2) message growth: N=4 (${msgPerBlock4.toFixed(1)}) vs N=10 (${msgPerBlock10.toFixed(1)})`,
    );
  });

  it("preserves safety for non-3f+1 committee size (N=6, f=1, quorum=5) under an even partition", () => {
    const engine = new PbftEngine(config({ nodeCount: 6, dropRate: 0, txLambda: 0 }));
    assert.equal(engine.quorumSize, 5);
    engine.run(1500);
    engine.network.partition([
      [0, 1, 2],
      [3, 4, 5],
    ]);
    engine.run(10000);
    assert.equal(engine.hasSafetyViolation(), false, "3 vs 3 split on N=6 must never commit conflicting blocks");
  });

  it("preserves view-change safety under heavy packet drops (dropRate=0.15)", () => {
    const engine = new PbftEngine(
      config({ nodeCount: 4, seed: 1, dropRate: 0.15, latencyMs: 50, jitterMs: 25, txLambda: 0 }),
    );
    engine.run(25000);
    assert.equal(engine.hasSafetyViolation(), false, "view-change must carry committed sequence safely under drops");
  });
});
