import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  runCrossProtocolComparison,
  runPbftBenchmarks,
  runPosBenchmarks,
  runPowBenchmarks,
} from "../src/engine/benchmarks";

describe("Cross-protocol benchmark suite", () => {
  it("PoW benchmarks reproduce the 51% double-spend threshold and latency fork growth", () => {
    const rows = runPowBenchmarks(5);
    const lowLat = rows.filter((r) => r.scenario === "pow-honest-8bits");
    const highLat = rows.filter((r) => r.scenario === "pow-high-latency-8bits");
    const atk40 = rows.filter((r) => r.scenario === "pow-attack-40pct");
    const atk62 = rows.filter((r) => r.scenario === "pow-attack-62pct");

    const avgForkLow = lowLat.reduce((s, r) => s + r.forks, 0) / lowLat.length;
    const avgForkHigh = highLat.reduce((s, r) => s + r.forks, 0) / highLat.length;
    assert.ok(avgForkHigh > avgForkLow, `expected high latency to increase forks (${avgForkHigh} vs ${avgForkLow})`);

    const rate40 = atk40.reduce((s, r) => s + r.doubleSpendSuccess, 0) / atk40.length;
    const rate62 = atk62.reduce((s, r) => s + r.doubleSpendSuccess, 0) / atk62.length;
    assert.ok(rate62 > rate40, `expected 62% attacker (${rate62}) > 40% attacker (${rate40})`);
  });

  it("PoS benchmarks confirm slashing, nothing-at-stake, and 1/3 offline liveness threshold", () => {
    const rows = runPosBenchmarks(3);
    const slashOn = rows.filter((r) => r.scenario === "pos-equivocate-slash-on");
    const nas = rows.filter((r) => r.scenario === "pos-nothing-at-stake");
    const off25 = rows.filter((r) => r.scenario === "pos-offline-25pct");
    const off50 = rows.filter((r) => r.scenario === "pos-offline-50pct");

    assert.ok(slashOn.every((r) => r.slashings >= 1 && r.stakeBurned > 0));
    assert.ok(nas.every((r) => r.nasVotes > 0));
    assert.ok(off25.every((r) => r.finalizedEpoch >= 1));
    assert.ok(off50.every((r) => r.finalizedEpoch === 0));
  });

  it("PBFT benchmarks confirm O(N^2) message scaling, zero safety errors, and 3f+1 stall", () => {
    const rows = runPbftBenchmarks(3);
    const n4 = rows.filter((r) => r.scenario === "pbft-scale-N4");
    const n10 = rows.filter((r) => r.scenario === "pbft-scale-N10");
    const n13 = rows.filter((r) => r.scenario === "pbft-scale-N13");
    const exceed = rows.filter((r) => r.scenario === "pbft-fault-exceed-3f1");

    assert.ok(rows.every((r) => r.safetyViolation === 0), "expected zero safety violations");
    assert.ok(exceed.every((r) => r.blocks === 0), "expected f+1 faults to stall consensus");

    const m4 = n4.reduce((s, r) => s + r.msgsPerBlock, 0) / n4.length;
    const m10 = n10.reduce((s, r) => s + r.msgsPerBlock, 0) / n10.length;
    const m13 = n13.reduce((s, r) => s + r.msgsPerBlock, 0) / n13.length;
    assert.ok(m10 > m4 * 4 && m13 > m10 * 1.4, `expected quadratic scaling: ${m4} -> ${m10} -> ${m13}`);
  });

  it("cross-protocol comparison ranks finality latency and energy accurately", () => {
    const summary = runCrossProtocolComparison(3);
    assert.equal(summary.length, 3);
    const pow = summary.find((s) => s.protocol === "PoW")!;
    const pos = summary.find((s) => s.protocol === "PoS")!;
    const pbft = summary.find((s) => s.protocol === "PBFT")!;

    // PBFT immediate finality is much faster than PoS checkpoint & PoW 6-block finality.
    assert.ok(pbft.avgFinalityMs > 0 && pbft.avgFinalityMs < pos.avgFinalityMs);
    assert.ok(pbft.avgFinalityMs < pow.avgFinalityMs);
    // PoW performs real SHA-256 work; PoS and PBFT do zero PoW hashing.
    assert.ok(pow.avgHashes > 1000);
    assert.equal(pos.avgHashes, 0);
    assert.equal(pbft.avgHashes, 0);
    // PBFT has zero forks.
    assert.equal(pbft.avgForks, 0);
  });
});
