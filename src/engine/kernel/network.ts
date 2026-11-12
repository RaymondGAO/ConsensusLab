/**
 * Simulated P2P network: full-mesh links with latency/jitter/drop,
 * partition injection, and node fault injection.
 *
 * Delivery is asynchronous: `send` schedules a delivery event on the
 * shared Clock, so latency and message order emerge from the event
 * queue just like they would in a real network.
 */
import type { Clock } from "./clock";
import type { SimLog } from "./log";
import type { Rng } from "./rng";
import type { ByzantineStrategy, NodeSpec } from "./types";

export interface NetworkOpts {
  nodes: NodeSpec[];
  /** Base one-way link latency in ms. */
  latencyMs: number;
  /** Uniform jitter added to latency, in ms. */
  jitterMs: number;
  /** Probability a message is silently dropped (0..1). */
  dropRate: number;
}

export class Network {
  readonly nodes: NodeSpec[];
  /** Nodes currently in each partition group. Default: everyone in one group. */
  private groups: number[][];
  /** Explicitly cut links, keyed "min-max". */
  private cutLinks = new Set<string>();
  /** Message handler registered by the running protocol engine. */
  private onDeliver:
    | ((from: number, to: number, kind: string, payload: unknown) => void)
    | null = null;

  constructor(
    private readonly clock: Clock,
    private readonly log: SimLog,
    private readonly rng: Rng,
    private readonly opts: NetworkOpts,
  ) {
    this.nodes = opts.nodes.map((n) => ({ ...n }));
    this.groups = [this.nodes.map((n) => n.id)];
  }

  setMessageHandler(
    handler: (from: number, to: number, kind: string, payload: unknown) => void,
  ): void {
    this.onDeliver = handler;
  }

  isOnline(id: number): boolean {
    const n = this.node(id);
    return n ? n.online : false;
  }

  setStrategy(id: number, strategy: ByzantineStrategy): void {
    const n = this.node(id);
    if (n) n.strategy = strategy;
  }

  strategyOf(id: number): ByzantineStrategy | undefined {
    return this.node(id)?.strategy;
  }

  crash(id: number): void {
    const n = this.node(id);
    if (n) n.online = false;
    this.log.event("net.node-crash", { node: id });
  }

  recover(id: number): void {
    const n = this.node(id);
    if (n) n.online = true;
    this.log.event("net.node-recover", { node: id });
  }

  /** Cut a single link (both directions). */
  cutLink(a: number, b: number): void {
    const [x, y] = a < b ? [a, b] : [b, a];
    this.cutLinks.add(`${x}-${y}`);
    this.log.event("net.link-cut", { a: x, b: y });
  }

  restoreLink(a: number, b: number): void {
    const [x, y] = a < b ? [a, b] : [b, a];
    this.cutLinks.delete(`${x}-${y}`);
    this.log.event("net.link-restore", { a: x, b: y });
  }

  /**
   * Split nodes into partition groups; links between different groups
   * stop delivering until `heal()` is called.
   */
  partition(groups: number[][]): void {
    this.groups = groups.map((g) => [...g]);
    this.log.event("net.partition", { groups: this.groups });
  }

  /** Merge all partitions back into a single group. */
  heal(): void {
    this.groups = [this.nodes.map((n) => n.id)];
    this.log.event("net.heal", {});
  }

  /** Send `payload` of `kind` from `from` to every node (optionally excluding the sender). */
  broadcast(from: number, kind: string, payload: unknown): void {
    for (const n of this.nodes) {
      if (n.id === from) continue;
      this.send(from, n.id, kind, payload);
    }
  }

  send(from: number, to: number, kind: string, payload: unknown): void {
    if (!this.canDeliver(from, to)) return;
    const delay = this.linkDelay();
    if (this.log.verbose) {
      this.log.event("net.send", { from, to, kind, delay: Math.round(delay) });
    }
    this.clock.schedule(delay, () => this.deliver(from, to, kind, payload));
  }

  /** Mean one-way latency between two nodes (same for all links in this model). */
  private linkDelay(): number {
    return this.opts.latencyMs + this.rng.next() * this.opts.jitterMs;
  }

  private canDeliver(from: number, to: number): boolean {
    if (from === to) return false;
    if (!this.isOnline(from) || !this.isOnline(to)) return false;
    const gFrom = this.groupOf(from);
    const gTo = this.groupOf(to);
    if (gFrom !== gTo) return false;
    const [x, y] = from < to ? [from, to] : [to, from];
    if (this.cutLinks.has(`${x}-${y}`)) return false;
    if (this.rng.next() < this.opts.dropRate) return false;
    return true;
  }

  private groupOf(id: number): number {
    for (let i = 0; i < this.groups.length; i++) {
      if (this.groups[i].includes(id)) return i;
    }
    return -1;
  }

  private deliver(from: number, to: number, kind: string, payload: unknown): void {
    // The node could have crashed between scheduling and delivery.
    if (!this.isOnline(to)) return;
    this.onDeliver?.(from, to, kind, payload);
  }

  private node(id: number): NodeSpec | undefined {
    return this.nodes.find((n) => n.id === id);
  }
}
