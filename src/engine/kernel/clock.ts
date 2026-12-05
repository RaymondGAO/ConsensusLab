/**
 * Virtual-time clock with a priority queue of scheduled callbacks.
 * All protocol logic runs as events on this queue, so the UI can
 * advance the simulation one event at a time (animation) or fast-forward
 * (headless benchmarks) using the exact same engine code.
 */

interface QueueItem {
  t: number;
  seq: number;
  run: () => void;
}

export class Clock {
  private heap: QueueItem[] = [];
  private seq = 0;
  time = 0;

  /** Number of events waiting to run. */
  get pending(): number {
    return this.heap.length;
  }

  /** Schedule `run` to execute `delay` ms from now. */
  schedule(delay: number, run: () => void): void {
    if (!Number.isFinite(delay) || delay < 0) delay = 0;
    this.push({ t: this.time + delay, seq: this.seq++, run });
  }

  /** Run the single next event (if any) and advance virtual time. */
  step(): boolean {
    const item = this.pop();
    if (!item) return false;
    this.time = item.t;
    item.run();
    return true;
  }

  /** Run events until virtual time reaches `t` (inclusive). */
  runUntil(t: number): void {
    while (this.heap.length > 0 && this.heap[0].t <= t) {
      this.step();
    }
  }

  /** Run every remaining event (use with care: some sims never go quiet). */
  drain(maxEvents = 1_000_000): number {
    let n = 0;
    while (this.heap.length > 0 && n < maxEvents) {
      this.step();
      n++;
    }
    return n;
  }

  private push(item: QueueItem): void {
    const h = this.heap;
    h.push(item);
    let i = h.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.lt(h[p], item)) break;
      h[i] = h[p];
      i = p;
    }
    h[i] = item;
  }

  private pop(): QueueItem | undefined {
    const h = this.heap;
    if (h.length === 0) return undefined;
    const top = h[0];
    const last = h.pop()!;
    if (h.length > 0) {
      h[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let smallest = i;
        if (l < h.length && this.lt(h[l], h[smallest])) smallest = l;
        if (r < h.length && this.lt(h[r], h[smallest])) smallest = r;
        if (smallest === i) break;
        const tmp = h[i];
        h[i] = h[smallest];
        h[smallest] = tmp;
        i = smallest;
      }
    }
    return top;
  }

  private lt(a: QueueItem, b: QueueItem): boolean {
    return a.t < b.t || (a.t === b.t && a.seq < b.seq);
  }
}
