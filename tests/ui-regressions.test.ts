import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { COMPARE_BASELINE, rowsToCsv } from "../src/engine/benchmarks";
import { datasetFilename, reproductionCommand, runRecord, seedRange } from "../src/engine/benchmarkRun";
import { buildFrame } from "../src/ui/canvas/frame";
import { SimController } from "../src/ui/sim/controller";

describe("completed benchmark records", () => {
  it("preserves each dataset's parameters and seeds across later runs", () => {
    const full = runRecord(1, "full", 3, {});
    const custom = runRecord(2, "compare-only", 10, { latencyMs: 60, nodeCount: 7, txLambda: 25 });
    assert.match(reproductionCommand("compare", custom), /--latency 60 --nodes 7 --tx-rate 25/);
    assert.match(reproductionCommand("compare", custom), new RegExp(`--duration ${COMPARE_BASELINE.durationMs} --seed-offset ${COMPARE_BASELINE.seedOffset}`));
    assert.equal(reproductionCommand("pow", full), "pnpm bench -- --protocol pow --seeds 3");
    assert.equal(seedRange("pow", full), "1000–1002");
    assert.equal(seedRange("compare", custom), `${COMPARE_BASELINE.seedOffset}–${COMPARE_BASELINE.seedOffset + 9}`);
    assert.match(datasetFilename("compare", custom), /10seeds-60ms-n7-tx25/);
    assert.equal(full.seeds, 3);
    assert.equal(full.options.latencyMs, COMPARE_BASELINE.latencyMs);
  });

  it("escapes quoted, multiline CSV values without corrupting columns", () => {
    assert.equal(rowsToCsv([{ label: 'two, "words"\nnext', count: 2 }]), 'label,count\n"two, ""words""\nnext",2\n');
    assert.equal(rowsToCsv([]), "");
  });
});

describe("attack outcome snapshot", () => {
  it("captures the adopted branch and wallet balance together, then pauses", () => {
    const sim = new SimController({
      seed: 1234, difficultyBits: 6, txLambda: 0, blockReward: 50, maxBlockTx: 10,
      miners: [
        { id: 0, hashrate: 1, address: "miner-0" },
        { id: 1, hashrate: 1, address: "miner-1" },
        { id: 2, hashrate: 12, address: "miner-2" },
      ],
      genesisBalances: { bob: 100, "miner-2": 1000 },
      latencyMs: 5, jitterMs: 0, dropRate: 0, releaseThreshold: 2,
    }, "bob");
    assert.ok(sim.engine.prepareDoubleSpend(2, "bob", 100));
    sim.advance(2000);
    assert.equal(sim.engine.balancesAt(0).get("bob"), 200);
    sim.engine.setStrategy(2, "withhold");
    sim.running = true;
    for (let i = 0; i < 1000 && sim.running; i++) sim.advance(10);
    const result = sim.fx.find(e => e.kind === "reversed");
    assert.ok(result?.kind === "reversed");
    assert.equal(result.victimBalance, sim.engine.balancesAt(0).get("bob"));
    assert.equal(result.victimBalance, 100);
    assert.equal(result.secretHeight, sim.engine.headOf(0)?.height);
    assert.ok(result.reorgDepth > 0);
    assert.equal(sim.running, false);
  });
});

describe("tamper overlay controller and frame derivation", () => {
  it("pauses playback on tamper, marks descendants broken in frame, and restores cleanly", () => {
    const sim = new SimController({
      seed: 42, difficultyBits: 6, txLambda: 20, blockReward: 50, maxBlockTx: 5,
      miners: [
        { id: 0, hashrate: 1, address: "miner-0" },
        { id: 1, hashrate: 1, address: "miner-1" },
      ],
      genesisBalances: { alice: 100, bob: 100 },
      latencyMs: 5, jitterMs: 0, dropRate: 0,
    }, "bob");
    sim.stepBlock();
    sim.stepBlock();
    const chain = sim.engine.chainOf(0);
    assert.ok(chain.length >= 5, `expected >= 5 blocks, got ${chain.length}`);

    const b1 = chain[1];
    const b3 = chain[3];
    const origAmt = b1.txs[0].amount;
    const origB3Amt = b3.txs[0].amount;

    sim.running = true;
    const rep1 = sim.applyTamper(b1.id, 0, origAmt + 10);
    assert.ok(rep1);
    assert.equal(sim.running, false);
    assert.equal(sim.tamperedCount, 1);
    assert.equal(sim.story[0]?.tone, "bad");

    // Multi-block tamper: earliest tampered ancestor (#1) is recorded for descendants.
    assert.ok(sim.applyTamper(b3.id, 0, origB3Amt + 5));
    let frame = buildFrame(sim.engine, sim.tamperedEdits);
    assert.ok(frame.tampered.has(b1.id));
    assert.ok(frame.tampered.has(b3.id));
    assert.equal(frame.brokenBy.get(chain[2].id)?.ancestorId, b1.id);
    assert.equal(frame.brokenBy.get(chain[4].id)?.ancestorId, b1.id);

    // Restoring #1 leaves #2 clean while #3 remains tampered and #4 stays broken by #3.
    assert.equal(sim.restoreBlock(b1.id), true);
    frame = buildFrame(sim.engine, sim.tamperedEdits);
    assert.equal(frame.tampered.has(b1.id), false);
    assert.equal(frame.brokenBy.has(chain[2].id), false);
    assert.ok(frame.tampered.has(b3.id));
    assert.equal(frame.brokenBy.get(chain[4].id)?.ancestorId, b3.id);

    // Editing back to original value clears the remaining tamper automatically.
    assert.equal(sim.applyTamper(b3.id, 0, origB3Amt), null);
    assert.equal(sim.tamperedCount, 0);
    assert.deepEqual(sim.tamperSummary(), { tamperedCount: 0, brokenCount: 0 });
    assert.equal(sim.story[0]?.tone, "good");

    // Reset clears any active tampers.
    assert.ok(sim.applyTamper(b1.id, 0, origAmt + 1));
    sim.reset();
    assert.equal(sim.tamperedCount, 0);
  });

  it("emits radial burst fx for public block finds but not for withheld secret blocks", () => {
    const sim = new SimController({
      seed: 99, difficultyBits: 6, txLambda: 0, blockReward: 50, maxBlockTx: 5,
      miners: [
        { id: 0, hashrate: 1, address: "miner-0" },
        { id: 1, hashrate: 8, address: "miner-1" },
      ],
      genesisBalances: { bob: 100, "miner-1": 500 },
      latencyMs: 5, jitterMs: 0, dropRate: 0,
    }, "bob");
    sim.fx = [];
    sim.stepBlock();
    assert.ok(sim.fx.some((e) => e.kind === "burst" && !e.secret));

    // Withholding miner produces selfish blocks without outward broadcast bursts.
    sim.engine.setStrategy(1, "withhold");
    sim.fx = [];
    for (let i = 0; i < 6; i++) sim.stepBlock();
    const selfishFound = sim.fx.some((e) => e.kind === "found" && e.secret);
    const selfishBurst = sim.fx.some((e) => e.kind === "burst" && e.miner === 1 && !e.secret);
    assert.equal(selfishFound, true);
    assert.equal(selfishBurst, false);
  });
});
