/**
 * Hashing helpers used by all protocols. Block hashes, tx ids, and
 * Merkle roots are real SHA-256 digests (via js-sha256, which is pure
 * JS and works identically in Node and the browser), so blocks are
 * genuinely tamper-evident — the UI "tamper" demo recomputes hashes
 * and shows that a modified block fails verification.
 */
import { sha256 } from "js-sha256";

export function sha256Hex(...parts: Array<string | number>): string {
  return sha256(parts.join(""));
}

/**
 * Binary Merkle root over a list of leaf hashes (callers pass digests of
 * the data, e.g. tx ids; internal nodes are sha256(left || right)).
 * Odd layers duplicate the last element (as in Bitcoin).
 * Empty input returns the all-zero digest.
 */
export function merkleRoot(leafHashes: string[]): string {
  if (leafHashes.length === 0) return "0".repeat(64);
  let layer = [...leafHashes];
  while (layer.length > 1) {
    const next: string[] = [];
    for (let i = 0; i < layer.length; i += 2) {
      const right = i + 1 < layer.length ? layer[i + 1] : layer[i];
      next.push(sha256Hex(layer[i] + right));
    }
    layer = next;
  }
  return layer[0];
}

/**
 * True when the hex digest is below the PoW target 2^(256-bits),
 * i.e. the first `bits` bits of the digest are zero.
 */
export function hashMeetsTarget(hashHex: string, bits: number): boolean {
  if (bits <= 0) return true;
  if (bits >= 256) return hashHex === "0".repeat(64);
  const value = BigInt("0x" + hashHex);
  const target = 1n << BigInt(256 - bits);
  return value < target;
}

/** Hex-string big-endian comparison helper (a < b). */
export function hexLessThan(a: string, b: string): boolean {
  return BigInt("0x" + a) < BigInt("0x" + b);
}
