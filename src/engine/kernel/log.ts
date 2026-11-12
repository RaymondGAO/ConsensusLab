/**
 * Structured event log. Every meaningful protocol decision is recorded
 * here with its virtual timestamp, so the UI is a pure animation player
 * over the log and headless runs can be diffed for reproducibility.
 */
import type { LogEvent } from "./types";

export class SimLog {
  readonly events: LogEvent[] = [];
  private subscribers: Array<(e: LogEvent) => void> = [];

  constructor(
    private readonly clock: { time: number },
    /** When true, per-message network events are recorded too (UI replay). */
    public verbose = false,
  ) {}

  event(type: string, data?: Record<string, unknown>): void {
    const e: LogEvent = { t: this.clock.time, type, data };
    this.events.push(e);
    for (const sub of this.subscribers) sub(e);
  }

  onEvent(sub: (e: LogEvent) => void): () => void {
    this.subscribers.push(sub);
    return () => {
      this.subscribers = this.subscribers.filter((s) => s !== sub);
    };
  }

  /** Events matching a type filter (for metrics/UI). */
  filter(type: string): LogEvent[] {
    return this.events.filter((e) => e.type === type);
  }

  /** Compact text serialization, e.g. for comparing two runs in tests. */
  serialize(): string {
    return this.events
      .map((e) => `${e.t}|${e.type}|${JSON.stringify(e.data ?? {})}`)
      .join("\n");
  }
}
