import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { Rng } from "../src/engine/kernel/rng";

describe("Rng", () => {
  it("is deterministic for a fixed seed", () => {
    const a = new Rng(1234);
    const b = new Rng(1234);
    const seqA = Array.from({ length: 1000 }, () => a.next());
    const seqB = Array.from({ length: 1000 }, () => b.next());
    assert.deepEqual(seqA, seqB);
  });

  it("different seeds give different sequences", () => {
    const a = new Rng(1);
    const b = new Rng(2);
    assert.notEqual(a.next(), b.next());
  });

  it("derive produces independent streams", () => {
    const r = new Rng(99);
    const c1 = r.derive(1);
    const c2 = r.derive(2);
    const s1 = Array.from({ length: 50 }, () => c1.next());
    const s2 = Array.from({ length: 50 }, () => c2.next());
    assert.notDeepEqual(s1, s2);
  });

  it("poisson has approximately the right mean", () => {
    const r = new Rng(7);
    const lambda = 10;
    const n = 20000;
    let sum = 0;
    for (let i = 0; i < n; i++) sum += r.poisson(lambda);
    const mean = sum / n;
    assert.ok(mean > lambda - 0.5, `mean ${mean} too low`);
    assert.ok(mean < lambda + 0.5, `mean ${mean} too high`);
  });

  it("weightedIndex respects weights on average", () => {
    const r = new Rng(3);
    const counts = [0, 0, 0];
    const n = 30000;
    for (let i = 0; i < n; i++) counts[r.weightedIndex([1, 2, 3])]++;
    const share = counts[1] / n;
    assert.ok(share > 0.32, `share ${share} too low`);
    assert.ok(share < 0.35, `share ${share} too high`);
    assert.ok(counts[2] > counts[1]);
  });
});
