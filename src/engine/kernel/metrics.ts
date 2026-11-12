/**
 * Metrics collector: named counters and named time series.
 * All protocols report through the same interface so bench.ts can
 * compare PoW / PoS / PBFT on a common scale.
 */
import type { MetricSummary } from "./types";

export class Metrics {
  private counters = new Map<string, number>();
  private series = new Map<string, Array<{ t: number; v: number }>>();

  inc(name: string, by = 1): void {
    this.counters.set(name, (this.counters.get(name) ?? 0) + by);
  }

  get(name: string): number {
    return this.counters.get(name) ?? 0;
  }

  record(name: string, value: number, t: number): void {
    let s = this.series.get(name);
    if (!s) {
      s = [];
      this.series.set(name, s);
    }
    s.push({ t, v: value });
  }

  seriesOf(name: string): Array<{ t: number; v: number }> {
    return this.series.get(name) ?? [];
  }

  /** Descriptive stats over the values of a series (for bench tables). */
  statsOf(name: string): MetricSummary | undefined {
    const s = this.series.get(name);
    if (!s || s.length === 0) return undefined;
    const values = s.map((x) => x.v).sort((a, b) => a - b);
    const sum = values.reduce((a, b) => a + b, 0);
    const q = (p: number) => values[Math.min(values.length - 1, Math.floor(p * values.length))];
    return {
      name,
      count: values.length,
      sum,
      avg: sum / values.length,
      min: values[0],
      max: values[values.length - 1],
      p50: q(0.5),
      p95: q(0.95),
    };
  }

  /** All counters as a plain object (handy for UI display and CSV). */
  snapshot(): Record<string, number> {
    return Object.fromEntries(this.counters);
  }
}
