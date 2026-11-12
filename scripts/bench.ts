/**
 * Headless benchmark runner (report material).
 *
 * Usage: pnpm bench            → runs all benchmarks, writes out/*.csv
 *        pnpm bench -- --seeds 20 --json
 *
 * M1 covers PoW; PoS and PBFT benchmarks slot in at M2.
 * All output is deterministic per seed, so results are reproducible.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PowEngine, type PoWConfig } from "../src/engine/protocols/pow";

interface BenchRow {
  scenario: string;
  seed: number;
  difficultyBits: number;
  blocks: number;
  forks: number;
  reorgs: number;
  orphanRate: number;
  avgFinalityMs: number;
  hashes: number;
  doubleSpendSuccess: number;
  attackerSharePct: number;
}

const HONEST = 8_000; // virtual ms per run
const ATTACK = 15_000;

function powConfig(seed: number, bits: number, attackerShare: number): PoWConfig {
  const honestRate = 1;
  const attackerRate =
    attackerShare > 0 ? Math.ceil((attackerShare / (1 - attackerShare)) * 3 * honestRate) : 0;
  const miners = [
    { id: 0, hashrate: honestRate, address: "miner-0" },
    { id: 1, hashrate: honestRate, address: "miner-1" },
    { id: 2, hashrate: honestRate, address: "miner-2" },
  ];
  if (attackerShare > 0) miners.push({ id: 3, hashrate: attackerRate, address: "miner-3" });
  return {
    seed,
    miners,
    difficultyBits: bits,
    txLambda: 20,
    blockReward: 50,
    maxBlockTx: 50,
    genesisBalances: { alice: 1000, bob: 1000, carol: 1000 },
    latencyMs: 10, // must stay well below mean block time (2^bits / hashrate ms)
    jitterMs: 5,
    dropRate: 0,
    releaseThreshold: 2,
    maxMineAttempts: Math.pow(2, bits) * 64,
  };
}

function runHonest(seed: number, bits: number): BenchRow {
  const engine = new PowEngine(powConfig(seed, bits, 0));
  engine.run(HONEST);
  return row(engine, `honest-${bits}bits`, seed, bits, 0);
}

function runAttack(seed: number, bits: number, share: number): BenchRow {
  const engine = new PowEngine(powConfig(seed, bits, share));
  engine.prepareDoubleSpend(3, "bob", 1000);
  engine.run(engine.clock.time + 3000); // payment lands
  engine.setStrategy(3, "withhold");
  engine.run(engine.clock.time + ATTACK);
  return row(engine, `attack-${bits}bits-${Math.round(share * 100)}pct`, seed, bits, share);
}

function row(
  engine: PowEngine,
  scenario: string,
  seed: number,
  bits: number,
  attackerShare: number,
): BenchRow {
  const m = engine.metrics;
  const finals = m.statsOf("pow.finality-ms");
  const orphanRate = (m.get("pow.orphans") / Math.max(1, m.get("pow.blocks"))) * 100;
  return {
    scenario,
    seed,
    difficultyBits: bits,
    blocks: m.get("pow.blocks"),
    forks: m.get("pow.forks"),
    reorgs: m.get("pow.reorgs"),
    orphanRate: Number(orphanRate.toFixed(1)),
    avgFinalityMs: finals ? Math.round(finals.avg) : 0,
    hashes: m.get("pow.hashes"),
    doubleSpendSuccess: m.get("pow.double-spend.success"),
    attackerSharePct: Math.round(attackerShare * 100),
  };
}

function toCsv(rows: BenchRow[]): string {
  const header = Object.keys(rows[0] ?? {});
  const lines = rows.map((r) =>
    header.map((h) => String((r as unknown as Record<string, unknown>)[h])).join(","),
  );
  return [header.join(","), ...lines].join("\n");
}

function toTable(rows: BenchRow[]): string {
  const grouped = new Map<string, BenchRow[]>();
  for (const r of rows) {
    const key = r.scenario.replace(/-\d+$/, "");
    grouped.set(key, [...(grouped.get(key) ?? []), r]);
  }
  let out = "";
  for (const [name, group] of grouped) {
    const avg = (f: (r: BenchRow) => number) =>
      group.reduce((a, r) => a + f(r), 0) / Math.max(1, group.length);
    out += `${name}: blocks=${avg((r) => r.blocks).toFixed(0)} `;
    out += `forks=${avg((r) => r.forks).toFixed(1)} `;
    out += `reorgs=${avg((r) => r.reorgs).toFixed(1)} `;
    out += `finality=${avg((r) => r.avgFinalityMs).toFixed(0)}ms `;
    out += `hashes=${avg((r) => r.hashes).toFixed(0)}`;
    if (group[0].attackerSharePct > 0) {
      out += ` | doubleSpendSuccessRate=${(avg((r) => r.doubleSpendSuccess) * 100).toFixed(0)}%`;
    }
    out += "\n";
  }
  return out;
}

async function main() {
  const args = process.argv.slice(2);
  const seedsFlag = args.indexOf("--seeds");
  const nSeeds = seedsFlag >= 0 ? Number(args[seedsFlag + 1] ?? 20) : 20;
  const json = args.includes("--json");

  const rows: BenchRow[] = [];
  const scenarios: Array<(seed: number) => BenchRow> = [
    (s) => runHonest(s, 8),
    (s) => runHonest(s, 12),
    (s) => runAttack(s, 8, 0.4),
    (s) => runAttack(s, 8, 0.51),
    (s) => runAttack(s, 8, 0.62),
  ];
  for (let seed = 0; seed < nSeeds; seed++) {
    for (const sc of scenarios) rows.push(sc(seed + 1000));
  }

  const outDir = join(process.cwd(), "out");
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "bench-pow.csv"), toCsv(rows));

  console.log("PoW benchmark (averages over", nSeeds, "seeds):\n");
  console.log(toTable(rows));
  if (json) console.log("\n" + JSON.stringify(rows, null, 2));
  console.log(`\nRaw rows written to ${join(outDir, "bench-pow.csv")}`);
}

main();
