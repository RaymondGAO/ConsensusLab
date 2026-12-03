import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PosEngine, type PosConfig } from "../src/engine/protocols/pos";

function config(overrides: Partial<PosConfig> = {}): PosConfig {
  return {
    seed: 2026,
    validators: [
      { id: 0, stake: 25, address: "val-0" },
      { id: 1, stake: 25, address: "val-1" },
      { id: 2, stake: 25, address: "val-2" },
      { id: 3, stake: 25, address: "val-3" },
    ],
    slotMs: 250,
    epochSlots: 4,
    txLambda: 5,
    blockReward: 10,
    maxBlockTx: 10,
    genesisBalances: { alice: 200, bob: 200, carol: 200 },
    latencyMs: 15,
    jitterMs: 5,
    dropRate: 0,
    slashingEnabled: true,
    slashFraction: 0.5,
    nothingAtStake: false,
    ...overrides,
  };
}

describe("PosEngine — honest network & Casper FFG finality", () => {
  it("proposes valid blocks and all honest validators converge", () => {
    const engine = new PosEngine(config());
    // Stop mid-slot (not on an exact slotMs multiple) so the latest block has propagated.
    engine.run(4100);

    const chain = engine.chainOf(0);
    assert.ok(chain.length > 8, `expected >8 blocks, got ${chain.length}`);
    for (let i = 1; i < chain.length; i++) {
      assert.equal(chain[i].parent, chain[i - 1].id);
      assert.equal(chain[i].height, i);
      const { valid, error } = engine.verifyBlock(chain[i]);
      assert.ok(valid, `block ${i}: ${error}`);
    }

    const heads = new Set([0, 1, 2, 3].map((id) => engine.headOf(id)?.id));
    assert.equal(heads.size, 1);
  });

  it("justifies and finalizes checkpoints at 2/3 stake across consecutive epochs", () => {
    const engine = new PosEngine(config());
    engine.run(4500);

    const justified = engine.justifiedCheckpoint(0);
    const finalized = engine.finalizedCheckpoint(0);
    assert.ok(justified.epoch >= 2, `expected justified epoch >= 2, got ${justified.epoch}`);
    assert.ok(finalized.epoch >= 1, `expected finalized epoch >= 1, got ${finalized.epoch}`);
    assert.ok(justified.epoch >= finalized.epoch + 1);
    assert.ok(engine.metrics.get("pos.finalized") > 0);
    const stats = engine.metrics.statsOf("pos.finality-ms");
    assert.ok(stats && stats.count > 0 && stats.avg > 0);

    const finalizedIds = new Set([0, 1, 2, 3].map((id) => engine.finalizedCheckpoint(id).blockId));
    assert.equal(finalizedIds.size, 1);
  });

  it("weights proposer selection proportionally to stake", () => {
    const engine = new PosEngine(
      config({
        validators: [
          { id: 0, stake: 90, address: "whale" },
          { id: 1, stake: 10, address: "minnow" },
        ],
        txLambda: 0,
        slotMs: 100,
      }),
    );
    engine.run(10_000);
    const chain = engine.chainOf(0).slice(1);
    const whaleBlocks = chain.filter((b) => b.creator === "whale").length;
    const minnowBlocks = chain.filter((b) => b.creator === "minnow").length;
    assert.ok(
      whaleBlocks > minnowBlocks * 4,
      `expected whale >> minnow (${whaleBlocks} vs ${minnowBlocks})`,
    );
  });

  it("detects tampered blocks via SHA-256 hash verification", () => {
    const engine = new PosEngine(config());
    engine.run(2500);
    const chain = engine.chainOf(0);
    const target = chain[Math.floor(chain.length / 2)];
    const { valid, error } = engine.tamper(target.id, (txs) => {
      if (txs.length > 0) txs[0] = { ...txs[0], amount: txs[0].amount + 5 };
    });
    assert.equal(valid, false);
    assert.ok(error.includes("modified"));
  });

  it("reproduces identical event logs for the same seed", () => {
    const a = new PosEngine(config({ seed: 777 }));
    const b = new PosEngine(config({ seed: 777 }));
    a.run(3000);
    b.run(3000);
    assert.equal(a.log.serialize(), b.log.serialize());
  });
});

describe("PosEngine — slashing, equivocation & nothing-at-stake", () => {
  it("slashes an equivocating validator, burns stake, and continues finalizing", () => {
    const engine = new PosEngine(config({ slashingEnabled: true, slashFraction: 0.5 }));
    engine.run(1000);
    engine.setStrategy(3, "equivocate");
    engine.run(5000);

    const val3 = engine.validators().find((v) => v.id === 3)!;
    assert.equal(val3.slashed, true);
    assert.ok(val3.stake < val3.initialStake, "expected burned stake");
    assert.ok(engine.metrics.get("pos.slashings") >= 1);
    assert.ok(engine.metrics.get("pos.stake-burned") > 0);
    assert.ok(engine.finalizedCheckpoint(0).epoch >= 1);
  });

  it("supports one-click triggerEquivocation when slashing is enabled vs disabled", () => {
    const withSlash = new PosEngine(config({ slashingEnabled: true }));
    withSlash.run(600);
    assert.equal(withSlash.triggerEquivocation(2), true);
    withSlash.run(1200);
    assert.equal(withSlash.validators().find((v) => v.id === 2)!.slashed, true);

    const noSlash = new PosEngine(config({ slashingEnabled: false }));
    noSlash.run(600);
    assert.equal(noSlash.triggerEquivocation(2), true);
    noSlash.run(1200);
    assert.equal(noSlash.validators().find((v) => v.id === 2)!.slashed, false);
    assert.ok(noSlash.metrics.get("pos.equivocations-unpunished") > 0);
  });

  it("rejects forged blocks from a lying proposer", () => {
    const engine = new PosEngine(config());
    engine.setStrategy(0, "lie");
    engine.run(4000);

    assert.ok(engine.metrics.get("pos.rejected") > 0);
    for (const b of engine.chainOf(1)) {
      assert.equal(engine.verifyBlock(b).valid, true);
    }
  });

  it("records multi-branch nothing-at-stake votes when slashing is disabled", () => {
    const engine = new PosEngine(
      config({
        slashingEnabled: false,
        nothingAtStake: true,
        txLambda: 0,
      }),
    );
    engine.run(1000);
    engine.network.partition([
      [0, 1],
      [2, 3],
    ]);
    engine.run(2200);
    engine.network.heal();
    engine.run(3500);

    assert.ok(
      engine.metrics.get("pos.nothing-at-stake.votes") > 0,
      "expected nothing-at-stake multi-branch votes",
    );
  });
});

describe("PosEngine — partitions & 1/3 offline liveness threshold", () => {
  it("stalls finality during a 50/50 partition without conflicting finalizations, then recovers on heal", () => {
    const engine = new PosEngine(config({ txLambda: 0 }));
    engine.run(2500);
    const beforeFinal = engine.finalizedCheckpoint(0).epoch;

    engine.network.partition([
      [0, 1],
      [2, 3],
    ]);
    engine.run(6000);

    assert.equal(engine.finalizedCheckpoint(0).epoch, beforeFinal);
    assert.equal(engine.finalizedCheckpoint(2).epoch, beforeFinal);
    assert.equal(engine.finalizedCheckpoint(0).blockId, engine.finalizedCheckpoint(2).blockId);

    engine.network.heal();
    engine.run(10_500);
    assert.ok(
      engine.finalizedCheckpoint(0).epoch > beforeFinal,
      `expected finality to resume after heal (before=${beforeFinal}, after=${engine.finalizedCheckpoint(0).epoch})`,
    );
    assert.equal(engine.headOf(0)!.id, engine.headOf(2)!.id);
  });

  it("tolerates <1/3 offline stake but stalls finality when >=1/3 stake is offline", () => {
    const oneDown = new PosEngine(config({ txLambda: 0 }));
    oneDown.network.crash(3);
    oneDown.run(4500);
    assert.ok(oneDown.finalizedCheckpoint(0).epoch >= 1);

    const twoDown = new PosEngine(config({ txLambda: 0 }));
    twoDown.network.crash(2);
    twoDown.network.crash(3);
    twoDown.run(4500);
    assert.equal(twoDown.finalizedCheckpoint(0).epoch, 0);
  });

  it("syncs finalized checkpoints to an isolated minority validator after partition heal", () => {
    const engine = new PosEngine(config({ txLambda: 0 }));
    // Majority [0, 1, 2] holds 75% stake and keeps finalizing while [3] is isolated.
    engine.network.partition([[0, 1, 2], [3]]);
    engine.run(4500);
    assert.ok(engine.finalizedCheckpoint(0).epoch >= 1);
    assert.equal(engine.finalizedCheckpoint(3).epoch, 0);

    engine.network.heal();
    engine.run(6600);
    assert.equal(engine.finalizedCheckpoint(3).blockId, engine.finalizedCheckpoint(0).blockId);
    assert.equal(engine.headOf(3)!.id, engine.headOf(0)!.id);
  });

  it("maintains safety and checkpoint finality across 15 randomized seeds", () => {
    for (let seed = 100; seed < 115; seed++) {
      const engine = new PosEngine(config({ seed, dropRate: 0.02 }));
      engine.run(4100);
      assert.ok(engine.finalizedCheckpoint(0).epoch >= 1, `seed ${seed} failed to finalize`);
      const finals = new Set([0, 1, 2, 3].map((id) => engine.finalizedCheckpoint(id).blockId));
      assert.equal(finals.size, 1, `seed ${seed} had conflicting finalized checkpoints`);
    }
  });
});

describe("PosEngine — read-only checkpoint inspection", () => {
  it("reports checkpoint status consistent with justified/finalized checkpoints", () => {
    const engine = new PosEngine(config());
    engine.run(4500);
    const cps = engine.checkpointStatus(0);
    const justified = engine.justifiedCheckpoint(0);
    const finalized = engine.finalizedCheckpoint(0);
    assert.equal(cps.length, engine.epoch);
    const j = cps.find((c) => c.epoch === justified.epoch)!;
    assert.equal(j.blockId, justified.blockId);
    assert.equal(j.justified, true);
    assert.ok(j.votedStake * 3 >= j.totalStake * 2, "justified checkpoint should show >= 2/3 voted stake");
    const f = cps.find((c) => c.epoch === finalized.epoch)!;
    assert.equal(f.finalized, true);
    assert.equal(engine.isFinal(finalized.blockId), true);
    assert.equal(engine.slotDurationMs, 250);
    assert.equal(engine.slotsPerEpoch, 4);
  });
});
