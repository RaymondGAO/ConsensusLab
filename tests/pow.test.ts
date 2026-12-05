import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PowEngine, type PoWConfig } from "../src/engine/protocols/pow";
import type { Tx } from "../src/engine/kernel/types";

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
  it("canonicalizes sub-nanosecond clock noise but detects timestamp tampering", () => {
    const engine = new PowEngine(config());
    engine.run(1000);
    const block = engine.chainOf(0)[1];
    assert.ok(block);
    const clockNoise = Number.EPSILON * Math.max(1, block.time);
    assert.equal(engine.verifyBlock({ ...block, time: block.time + clockNoise }).valid, true);
    assert.equal(engine.verifyBlock({ ...block, time: block.time + 0.001 }).valid, false);
  });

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

  it("inspectTamper recomputes Merkle root and hash, fails verifyBlock, and lists broken descendants without mutating engine state", () => {
    const engine = new PowEngine(config());
    engine.run(engine.clock.time + 4000);
    const chain = engine.chainOf(0);
    assert.ok(chain.length >= 4, `expected >= 4 blocks, got ${chain.length}`);
    const target = chain[1];
    const origAmount = target.txs[0].amount;
    const beforeBalances = new Map(engine.balancesAt(0));
    const beforeLog = engine.log.serialize();

    // Genesis cannot be tampered.
    assert.equal(engine.inspectTamper(engine.genesisId, [{ txIndex: 0, amount: 999 }]), null);
    // Unchanged amount produces no tamper report.
    assert.equal(engine.inspectTamper(target.id, [{ txIndex: 0, amount: origAmount }]), null);

    const report = engine.inspectTamper(target.id, [{ txIndex: 0, amount: origAmount + 123 }]);
    assert.ok(report);
    assert.equal(report.blockId, target.id);
    assert.equal(report.blockHeight, target.height);
    assert.notEqual(report.tamperedMerkleRoot, report.originalMerkleRoot);
    assert.notEqual(report.recomputedHash, report.originalHash);
    assert.equal(report.verification.valid, false);
    assert.match(report.verification.error, /hash mismatch/);
    for (const desc of chain.slice(2)) {
      assert.ok(report.brokenDescendants.includes(desc.id), `expected descendant #${desc.height} to be broken`);
    }
    // Non-destructive: tree block, verification, balances, and log remain intact.
    assert.equal(engine.tree.get(target.id)!.block.txs[0].amount, origAmount);
    assert.equal(engine.verifyBlock(engine.tree.get(target.id)!.block).valid, true);
    assert.deepEqual([...engine.balancesAt(0)], [...beforeBalances]);
    assert.equal(engine.log.serialize(), beforeLog);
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
    assert.ok(engine.metrics.get("pow.orphans") > 0, "reorged blocks must increment pow.orphans");
  });

  it("isolates multi-node partitions so deliveries inside one group never leak to the other", () => {
    const engine = new PowEngine(
      config({
        miners: [
          { id: 0, hashrate: 1, address: "miner-0" },
          { id: 1, hashrate: 1, address: "miner-1" },
          { id: 2, hashrate: 1, address: "miner-2" },
          { id: 3, hashrate: 1, address: "miner-3" },
        ],
        latencyMs: 5,
        jitterMs: 0,
      }),
    );
    engine.run(1000);
    engine.network.partition([
      [0, 1],
      [2, 3],
    ]);
    engine.run(4000);
    assert.notEqual(engine.headOf(0)!.id, engine.headOf(2)!.id, "partition groups must diverge");
    assert.notEqual(engine.headOf(1)!.id, engine.headOf(3)!.id, "intra-group deliveries must not leak");
    engine.network.heal();
    engine.run(7000);
    const heads = new Set([0, 1, 2, 3].map((id) => engine.headOf(id)!.id));
    assert.equal(heads.size, 1, "all miners converge after partition heals");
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

  it("succeeds even when the attacker has earlier txs still pending", () => {
    // Regression: with background trading on, the attacker's own earlier
    // trades sit in the mempool with lower nonces. The secret tx used to be
    // tried only once (out of order) and the PUBLIC payment ended up in
    // the secret chain, so the attack silently did nothing.
    const engine = new PowEngine(
      config({
        txLambda: 0,
        miners: [
          { id: 0, hashrate: 1, address: "miner-0" },
          { id: 1, hashrate: 1, address: "miner-1" },
          { id: 2, hashrate: 12, address: "miner-2" },
        ],
        genesisBalances: { alice: 100, bob: 100, "miner-2": 1000 },
        releaseThreshold: 2,
      }),
    );
    // One earlier trade from the attacker is still pending (nonce 0), so
    // the payment and its secret twin both get nonce 1.
    const internals = engine as unknown as {
      makeTx(from: string, to: string, amount: number, nonce: number): Tx;
      nextNonce: Map<string, number>;
    };
    engine.mempool.push(internals.makeTx("miner-2", "alice", 1, 0));
    internals.nextNonce.set("miner-2", 1);

    engine.prepareDoubleSpend(2, "bob", 100);
    engine.run(engine.clock.time + 2000);
    assert.equal(engine.balancesAt(0).get("bob"), 200);
    engine.setStrategy(2, "withhold");
    engine.run(engine.clock.time + 6000);
    assert.equal(engine.metrics.get("pow.double-spend.success"), 1);
    assert.equal(engine.balancesAt(0).get("bob"), 100);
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

describe("PowEngine — read-only UI accessors", () => {
  const attackConfig = () =>
    config({
      txLambda: 0,
      miners: [
        { id: 0, hashrate: 1, address: "miner-0" },
        { id: 1, hashrate: 1, address: "miner-1" },
        { id: 2, hashrate: 12, address: "miner-2" },
      ],
      genesisBalances: { alice: 100, bob: 100, "miner-2": 1000 },
      releaseThreshold: 2,
    });

  /** Poke every accessor (what the canvas does each frame). */
  function readAll(e: PowEngine): void {
    for (const m of e.minerInfo()) {
      e.candidateFor(m.id);
      e.privateBranch(m.id);
    }
    e.attackStatus();
    for (const b of e.allBlocks()) e.isFinal(b.id);
  }

  it("accessors have no side effects on a seeded run", () => {
    const a = new PowEngine(attackConfig());
    const b = new PowEngine(attackConfig());
    for (const e of [a, b]) e.prepareDoubleSpend(2, "bob", 100);
    for (let i = 0; i < 40; i++) {
      a.run(a.clock.time + 100);
      readAll(a); // only `a` is observed
      b.run(b.clock.time + 100);
      if (i === 10) {
        a.setStrategy(2, "withhold");
        b.setStrategy(2, "withhold");
      }
    }
    assert.equal(a.log.serialize(), b.log.serialize());
  });

  it("attackStatus walks idle → pending → confirmed → racing → succeeded", () => {
    const e = new PowEngine(attackConfig());
    assert.equal(e.attackStatus().stage, "idle");
    e.prepareDoubleSpend(2, "bob", 100);
    assert.equal(e.attackStatus().stage, "payment-pending");
    e.run(e.clock.time + 2000);
    const confirmed = e.attackStatus();
    assert.equal(confirmed.stage, "payment-confirmed");
    if (confirmed.stage === "payment-confirmed") assert.ok(confirmed.confirmations >= 1);

    e.setStrategy(2, "withhold");
    const racing = e.attackStatus();
    assert.equal(racing.stage, "racing");
    // The miner info reports the attacker building on its hidden tip.
    const atk = e.minerInfo().find((m) => m.id === 2)!;
    assert.equal(atk.strategy, "withhold");
    assert.ok(atk.share > 0.8);

    e.run(e.clock.time + 6000);
    assert.equal(e.attackStatus().stage, "succeeded");
    assert.equal(e.privateBranch(2).length, 0); // nothing hidden any more
  });

  it("candidateFor includes the coinbase reward and only valid txs", () => {
    const e = new PowEngine(config({ txLambda: 20 }));
    e.run(e.clock.time + 300);
    const txs = e.candidateFor(0);
    assert.equal(txs[txs.length - 1].from, "COINBASE");
    assert.equal(txs[txs.length - 1].amount, e.reward);
  });
});
