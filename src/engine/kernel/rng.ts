/**
 * Deterministic seeded PRNG (mulberry32) used by every stochastic part of
 * the simulation. A run with the same seed produces the same result on
 * every platform, which makes tests reproducible and benchmarks comparable.
 */
export class Rng {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  /** Uniform float in [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Uniform integer in [0, n). */
  int(n: number): number {
    return Math.floor(this.next() * n);
  }

  /** Uniform pick from an array (empty array returns undefined). */
  pick<T>(arr: readonly T[]): T | undefined {
    return arr.length === 0 ? undefined : arr[this.int(arr.length)];
  }

  /** Knuth's Poisson sampler: count of arrivals in one unit of time. */
  poisson(lambda: number): number {
    const l = Math.exp(-lambda);
    let k = 0;
    let p = 1;
    do {
      k++;
      p *= this.next();
    } while (p > l);
    return k - 1;
  }

  /** Index of a weight-weighted pick from an array of weights. */
  weightedIndex(weights: readonly number[]): number {
    let total = 0;
    for (const w of weights) total += w;
    if (total <= 0) return this.int(weights.length);
    let r = this.next() * total;
    for (let i = 0; i < weights.length; i++) {
      r -= weights[i];
      if (r < 0) return i;
    }
    return weights.length - 1;
  }

  /**
   * A child Rng derived from this one. Used to give each node/mine-event
   * its own independent stream while keeping whole-run determinism.
   */
  derive(...salts: number[]): Rng {
    let s = this.state;
    for (const salt of salts) {
      s ^= (salt * 0x9e3779b9) >>> 0;
      s = Math.imul(s ^ (s >>> 15), 0x85ebca6b) >>> 0;
    }
    const child = new Rng(s);
    // Consume a couple of values so siblings diverge.
    child.next();
    child.next();
    return child;
  }
}
