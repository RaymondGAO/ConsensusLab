import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { hashMeetsTarget, merkleRoot, sha256Hex } from "../src/engine/kernel/hash";

describe("hash helpers", () => {
  it("sha256Hex is a valid digest and is deterministic", () => {
    const h = sha256Hex("hello", 42);
    assert.match(h, /^[0-9a-f]{64}$/);
    assert.equal(h, sha256Hex("hello", 42));
    assert.notEqual(h, sha256Hex("hello", 43));
    assert.notEqual(
      sha256Hex("alice", "bob", 1, 23),
      sha256Hex("alice", "bob", 12, 3),
      "field delimiter prevents boundary collisions",
    );
  });

  it("merkleRoot matches a hand computation for two leaves", () => {
    const a = sha256Hex("txA");
    const b = sha256Hex("txB");
    assert.equal(merkleRoot([a, b]), sha256Hex(a + b));
  });

  it("merkleRoot duplicates the last leaf when odd", () => {
    const a = sha256Hex("txA");
    const b = sha256Hex("txB");
    const c = sha256Hex("txC");
    const ab = sha256Hex(a + b);
    const cc = sha256Hex(c + c);
    assert.equal(merkleRoot([a, b, c]), sha256Hex(ab + cc));
  });

  it("merkleRoot of an empty list is the zero digest", () => {
    assert.equal(merkleRoot([]), "0".repeat(64));
  });

  it("hashMeetsTarget matches the bit-threshold definition", () => {
    // bits=4 => target 2^252; a 256-bit value is below it iff the top nibble is 0.
    assert.equal(hashMeetsTarget("0".repeat(64), 4), true);
    assert.equal(hashMeetsTarget("0" + "f".repeat(63), 4), true);
    assert.equal(hashMeetsTarget("1" + "0".repeat(63), 4), false); // exactly 2^252
    assert.equal(hashMeetsTarget("f".repeat(64), 4), false);
    // bits=8 => the first byte must be 0.
    assert.equal(hashMeetsTarget("00" + "f".repeat(62), 8), true);
    assert.equal(hashMeetsTarget("01" + "0".repeat(62), 8), false);
  });

  it("mining loop over real sha256 finds a nonce for bits=4", () => {
    let nonce = 0;
    let hash = "";
    for (let i = 0; i < 100000; i++) {
      nonce = i;
      hash = sha256Hex("parent", "root", nonce, 0, 1);
      if (hashMeetsTarget(hash, 4)) break;
    }
    assert.equal(hashMeetsTarget(hash, 4), true);
  });
});
