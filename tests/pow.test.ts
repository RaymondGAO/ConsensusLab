import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PowEngine, type PoWConfig } from "../src/engine/protocols/pow";

/** Fast test configuration: small difficulty, and latency well below block time. */
function config(overrides: Partial<PoWConfig> = {}): PoWConfig {
  return {
    seed: 1234,
    miners: [
      { id: 0, hashrate: 1, address: "miner-0" },
      { id: 1, hashrate: 1, address: "miner-1" },
    ],
    difficultyBits: 6,
    txLambda: 5,
    blockReward: 50,
    maxBlockTx: 10,
    genesisBalances: { alice: 100, bob: 100 },
    latencyMs: 5,
    jitterMs: 0,
    dropRate: 0,
    ...overrides,
  };
}

describe("PowEngine — honest network", () => {
  it("mines a chain whose every block passes verification", () => {
    const engine = new PowEngine(config());
    engine.run(engine.clock.time + 5000);
    const chain = engine.chainOf(0);
    assert.ok(chain.length > 5, `expected >5 blocks, got ${chain.length}`);
    for (let i = 1; i < chain.length; i++) {
      const block = chain[i];
      assert.equal(block.parent, chain[i - 1].id);
      assert.equal(block.height, i);
      const { valid, error } = engine.verifyBlock(block);
      assert.ok(valid, `block ${i}: ${error}`);
    }
  });

  it("all nodes converge on the same head over time", () => {
    const engine = new PowEngine(config());
    engine.run(engine.clock.time + 5000);
    const heads = new Set([0, 1].map((id) => engine.headOf(id)?.id));
    assert.equal(heads.size, 1);
  });

  it("balances stay conserved (spending bounded by genesis + rewards)", () => {
    const engine = new PowEngine(config());
    engine.run(engine.clock.time + 5000);
    const bal = engine.balancesAt(0);
    // Every coin comes from genesis or coinbase rewards; nothing is lost.
    assert.ok((bal.get("alice") ?? 0) + (bal.get("bob") ?? 0) > 0);
    assert.ok((bal.get("alice") ?? 0) <= 400);
    assert.ok((bal.get("bob") ?? 0) <= 400);
  });

  it("a tampered block fails verification", () => {
    const engine = new PowEngine(config());
    engine.run(engine.clock.time + 2000);
    const chain = engine.chainOf(0);
    const target = chain[Math.floor(chain.length / 2)];
    const { valid, error } = engine.tamper(target.id, (txs) => {
      if (txs.length > 0) txs[0] = { ...txs[0], amount: txs[0].amount + 1 };
    });
    assert.equal(valid, false);
    assert.ok(error.includes("modified"));
  });

  it("same seed reproduces the same run exactly", () => {
    const a = new PowEngine(config({ txLambda: 0 }));
    const b = new PowEngine(config({ txLambda: 0 }));
    a.run(a.clock.time + 4000);
    b.run(b.clock.time + 4000);
    assert.equal(a.log.serialize(), b.log.serialize());
  });
});

describe("PowEngine — forks and partitions", () => {
  it("partition creates two chains; healing converges to the longest", () => {
    const engine = new PowEngine(config({ latencyMs: 5, jitterMs: 0 }));
    engine.run(engine.clock.time + 1000);
    // Split the two miners so they build independently.
    engine.network.partition([[0], [1]]);
    engine.run(engine.clock.time + 3000);
    const h0 = engine.headOf(0)!.id;
    const h1 = engine.headOf(1)!.id;
    assert.notEqual(h0, h1); // a fork exists
    engine.network.heal();
    engine.run(engine.clock.time + 3000);
    assert.equal(engine.headOf(0)!.id, engine.headOf(1)!.id);
  });

  it("records a reorg when a longer competing branch wins", () => {
    const engine = new PowEngine(
      config({
        miners: [
          { id: 0, hashrate: 1, address: "miner-0" },
          { id: 1, hashrate: 3, address: "miner-1" },
        ],
        latencyMs: 5,
        jitterMs: 0,
      }),
    );
    engine.run(engine.clock.time + 1000);
    engine.network.partition([[0], [1]]);
    // Miner 1 mines faster while partitioned, so its branch wins on heal.
    engine.run(engine.clock.time + 3000);
    engine.network.heal();
    engine.run(engine.clock.time + 2000);
    assert.ok(engine.metrics.get("pow.reorgs") > 0);
  });
});

describe("PowEngine — 51% double-spend attack", () => {
  it("withholding attacker reverses the victim's payment", () => {
    const engine = new PowEngine(
      config({
        txLambda: 0, // only the double-spend tx exists
        miners: [
          { id: 0, hashrate: 1, address: "miner-0" },
          { id: 1, hashrate: 1, address: "miner-1" },
          { id: 2, hashrate: 12, address: "miner-2" }, // dominant attacker
        ],
        // The attacker needs funds before prepareDoubleSpend can arm.
        genesisBalances: { alice: 100, bob: 100, "miner-2": 1000 },
        releaseThreshold: 2,
      }),
    );
    engine.prepareDoubleSpend(2, "bob", 100);

    // Honest phase: the public payment gets mined and the victim is paid.
    engine.run(engine.clock.time + 2000);
    assert.equal(engine.balancesAt(0).get("bob"), 200); // victim was paid

    // The attacker now starts mining secretly behind the payment block.
    engine.setStrategy(2, "withhold");
    engine.run(engine.clock.time + 6000);
    assert.equal(engine.metrics.get("pow.double-spend.success"), 1);
    assert.ok(engine.metrics.get("pow.reorgs") > 0);
    assert.equal(engine.balancesAt(0).get("bob"), 100); // payment reversed
    // Everyone ends on the attacker's chain.
    assert.equal(new Set([0, 1, 2].map((id) => engine.headOf(id)?.id)).size, 1);
  });

  it("an early manual release does not destroy the attack", () => {
    const engine = new PowEngine(
      config({
        txLambda: 0,
        miners: [
          { id: 0, hashrate: 1, address: "miner-0" },
          { id: 1, hashrate: 1, address: "miner-1" },
          { id: 2, hashrate: 6, address: "miner-2" },
        ],
        genesisBalances: { alice: 100, bob: 100, "miner-2": 1000 },
        releaseThreshold: 2,
      }),
    );
    engine.prepareDoubleSpend(2, "bob", 100);
    engine.run(engine.clock.time + 2000); // payment lands
    engine.setStrategy(2, "withhold");

    // Release far too early: the secret fork is still behind.
    engine.run(engine.clock.time + 50);
    assert.equal(engine.releasePrivateChain(2), "not-ahead");

    // The attacker keeps withholding and overtakes the public chain.
    engine.run(engine.clock.time + 10000);
    assert.equal(engine.metrics.get("pow.double-spend.success"), 1);
    assert.equal(engine.balancesAt(0).get("bob"), 100); // payment reversed
  });

  it("a weak attacker cannot double-spend", () => {
    const engine = new PowEngine(
      config({
        txLambda: 0,
        miners: [
          { id: 0, hashrate: 8, address: "miner-0" },
          { id: 1, hashrate: 8, address: "miner-1" },
          { id: 2, hashrate: 1, address: "miner-2" }, // weak attacker
        ],
        genesisBalances: { alice: 100, bob: 100, "miner-2": 1000 },
        releaseThreshold: 2,
      }),
    );
    engine.prepareDoubleSpend(2, "bob", 100);
    engine.run(engine.clock.time + 2000); // honest phase: payment lands
    engine.setStrategy(2, "withhold");
    engine.run(engine.clock.time + 8000);
    // The public chain outruns the private one; the payment stands.
    assert.equal(engine.metrics.get("pow.double-spend.success"), 0);
    assert.equal(engine.balancesAt(0).get("bob"), 200);
  });
});
