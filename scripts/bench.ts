/**
 * Headless multi-seed benchmark runner (report & comparison material).
 *
 * Usage:
 *   pnpm bench                              -> all protocols (20 seeds) -> out/*.csv
 *   pnpm bench -- --seeds 3                 -> fast smoke run (used by CI)
 *   pnpm bench -- --protocol pbft --seeds 5 -> single protocol
 *   pnpm bench -- --json                    -> also print raw JSON
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  runCrossProtocolComparison,
  runPbftBenchmarks,
  runPosBenchmarks,
  runPowBenchmarks,
  type CompareSummaryRow,
  type PbftBenchRow,
  type PosBenchRow,
  type PowBenchRow,
} from "../src/engine/benchmarks";

function toCsv<T extends object>(rows: readonly T[]): string {
  if (rows.length === 0) return "";
  const header = Object.keys(rows[0]);
  const lines = rows.map((r) =>
    header.map((h) => String((r as Record<string, unknown>)[h])).join(","),
  );
  return [header.join(","), ...lines].join("\n") + "\n";
}

function groupBy<T extends { scenario: string }>(rows: readonly T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const r of rows) {
    const list = map.get(r.scenario) ?? [];
    list.push(r);
    map.set(r.scenario, list);
  }
  return map;
}

function avg<T>(items: readonly T[], fn: (x: T) => number): number {
  return items.reduce((sum, x) => sum + fn(x), 0) / Math.max(1, items.length);
}

function printPowTable(rows: PowBenchRow[]): void {
  console.log("=== PoW Benchmarks ===");
  for (const [name, g] of groupBy(rows)) {
    let line =
      `${name.padEnd(24)} blocks=${avg(g, (r) => r.blocks).toFixed(0).padStart(3)} ` +
      `forks=${avg(g, (r) => r.forks).toFixed(1).padStart(5)} ` +
      `reorgs=${avg(g, (r) => r.reorgs).toFixed(1).padStart(4)} ` +
      `finality=${avg(g, (r) => r.avgFinalityMs).toFixed(0).padStart(4)}ms ` +
      `msgs=${avg(g, (r) => r.messages).toFixed(0).padStart(4)} ` +
      `hashes=${avg(g, (r) => r.hashes).toFixed(0).padStart(6)}`;
    if (g[0].attackerSharePct > 0) {
      line += ` | doubleSpend=${(avg(g, (r) => r.doubleSpendSuccess) * 100).toFixed(0)}%`;
    }
    console.log(line);
  }
}

function printPosTable(rows: PosBenchRow[]): void {
  console.log("\n=== PoS (Casper-lite) Benchmarks ===");
  for (const [name, g] of groupBy(rows)) {
    console.log(
      `${name.padEnd(24)} blocks=${avg(g, (r) => r.blocks).toFixed(1).padStart(4)} ` +
        `finalEp=${avg(g, (r) => r.finalizedEpoch).toFixed(1).padStart(3)} ` +
        `finality=${avg(g, (r) => r.avgFinalityMs).toFixed(0).padStart(4)}ms ` +
        `msgs=${avg(g, (r) => r.messages).toFixed(0).padStart(4)} ` +
        `slash=${avg(g, (r) => r.slashings).toFixed(1)} ` +
        `nasVotes=${avg(g, (r) => r.nasVotes).toFixed(0)}`,
    );
  }
}

function printPbftTable(rows: PbftBenchRow[]): void {
  console.log("\n=== PBFT Benchmarks ===");
  for (const [name, g] of groupBy(rows)) {
    console.log(
      `${name.padEnd(30)} N=${String(g[0].nodes).padStart(2)} f=${g[0].maxFaults} ` +
        `blocks=${avg(g, (r) => r.blocks).toFixed(1).padStart(4)} ` +
        `finality=${avg(g, (r) => r.avgFinalityMs).toFixed(0).padStart(3)}ms ` +
        `msgs/blk=${avg(g, (r) => r.msgsPerBlock).toFixed(1).padStart(5)} ` +
        `vc=${avg(g, (r) => r.viewChanges).toFixed(1)} ` +
        `safetyErr=${avg(g, (r) => r.safetyViolation).toFixed(0)}`,
    );
  }
}

function printCompareTable(rows: CompareSummaryRow[]): void {
  console.log("\n=== Cross-Protocol Comparison (Same Network & Workload) ===");
  for (const r of rows) {
    console.log(
      `${r.protocol.padEnd(5)} | ${r.finalityType.padEnd(29)} | ` +
        `tps=${r.avgTps.toFixed(1).padStart(4)} | ` +
        `finality=${String(r.avgFinalityMs).padStart(4)}ms | ` +
        `forks=${r.avgForks.toFixed(1).padStart(4)} | ` +
        `msgs/blk=${r.avgMsgsPerBlock.toFixed(1).padStart(5)} | ` +
        `hashes=${String(r.avgHashes).padStart(6)}`,
    );
  }
}

function parseArg(args: string[], flag: string, fallback: string): string {
  const idx = args.indexOf(flag);
  return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : fallback;
}

function main(): void {
  const args = process.argv.slice(2);
  const nSeeds = Math.max(1, Number(parseArg(args, "--seeds", "20")));
  const protocol = parseArg(args, "--protocol", "all").toLowerCase();
  const json = args.includes("--json");

  const outDir = join(process.cwd(), "out");
  mkdirSync(outDir, { recursive: true });
  const jsonOut: Record<string, unknown> = {};

  console.log(`ConsensusLab benchmarks (${nSeeds} seeds per scenario)\n`);

  if (protocol === "all" || protocol === "pow") {
    const powRows = runPowBenchmarks(nSeeds);
    writeFileSync(join(outDir, "bench-pow.csv"), toCsv(powRows));
    printPowTable(powRows);
    jsonOut.pow = powRows;
  }
  if (protocol === "all" || protocol === "pos") {
    const posRows = runPosBenchmarks(nSeeds);
    writeFileSync(join(outDir, "bench-pos.csv"), toCsv(posRows));
    printPosTable(posRows);
    jsonOut.pos = posRows;
  }
  if (protocol === "all" || protocol === "pbft") {
    const pbftRows = runPbftBenchmarks(nSeeds);
    writeFileSync(join(outDir, "bench-pbft.csv"), toCsv(pbftRows));
    printPbftTable(pbftRows);
    jsonOut.pbft = pbftRows;
  }
  if (protocol === "all" || protocol === "compare") {
    const compareRows = runCrossProtocolComparison(nSeeds);
    writeFileSync(join(outDir, "bench-compare.csv"), toCsv(compareRows));
    printCompareTable(compareRows);
    jsonOut.compare = compareRows;
  }

  if (json) console.log("\n" + JSON.stringify(jsonOut, null, 2));
  console.log(`\nCSVs written to ${outDir}`);
}

main();
