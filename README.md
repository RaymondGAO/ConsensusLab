# ConsensusLab

An interactive blockchain consensus simulator for **Proof of Work (PoW)**, **Proof of Stake (PoS)**, and **Practical Byzantine Fault Tolerance (PBFT)**, with an attack playground and cross-protocol evaluation.

**Live Demo:** [raymondgao.github.io/ConsensusLab](https://raymondgao.github.io/ConsensusLab/)

All three protocols run on one deterministic TypeScript engine — shared event clock, network delay/partition model, seeded RNG, and real SHA-256 hashing — so every experiment and benchmark replays identically.

## Features

- **PoW Lab (`#pow`):** Live SHA-256 mining, propagation forks, longest-chain resolution, 6-block probabilistic finality, and a guided **51% double-spend attack** with balance reversal.
- **PoS Lab (`#pos`):** Slot/epoch timeline (`V0's view`) with smooth lane transitions, stake-weighted proposer lotteries, and Casper FFG checkpoints (**Justified** → **Finalized** at ≥ 2/3 stake). Includes **Slashing** (equivocation burn & ejection) and **No penalty** (manual 60%/40% split, Safe Stall, repeatable Nothing-at-Stake rounds).
- **PBFT Lab (`#pbft`):** `N = 4` or `7` replica ring (`N ≥ 3f + 1`), flying message squares (`PRE-PREPARE`, `PREPARE`, `COMMIT`, `VIEW-CHANGE`), watched-replica phase ladder, and immediate zero-fork finality. Includes **Bad leader** (cumulative faults & view changes) and **Traitors** (`0` to `f + 1` quorum stall).
- **Evaluation Lab (`#eval`):** Side-by-side comparison (`Finality`, `Msgs / Blk`, `Mining Hashes`, `Forks`, `TPS`) plus **20 deterministic scenario sweeps** run off-thread in a Web Worker, with CSV/ZIP export and copyable CLI reproduction commands.
- **Interface:** Gate → Portal flow preserving live lab state across tabs, system-synced light/dark themes, click-to-pin block hash verification (`Esc` to close), hover tooltips, and replayable onboarding tours.

## Quick Start

Requires **Node.js 20+** and **pnpm**.

```bash
pnpm install      # Install dependencies
pnpm dev          # Start local web app (Vite)
pnpm typecheck    # Strict TypeScript check
pnpm test         # Run 114 automated tests (29 suites)
pnpm build        # Build production bundle to dist/
```

## Headless Benchmarks

Browser charts and CLI runs share `src/engine/benchmarks.ts` and emit bit-identical CSVs to `out/`:

```bash
pnpm bench -- --seeds 3
pnpm bench -- --protocol compare --seeds 3 --latency 60 --nodes 7 --tx-rate 25 --duration 8000 --seed-offset 4000
```

> *Note: Mining hash counts measure PoW puzzle attempts only, not total system energy. PoW finality is probabilistic; PBFT finality is deterministic on commit under `N ≥ 3f + 1`.*

## Project Structure

```text
src/engine/          Pure TypeScript engine (zero UI dependencies)
  kernel/            Discrete-event clock, network, seeded RNG, SHA-256/Merkle, metrics
  protocols/         PoW, Casper-lite PoS, and PBFT
  benchmarks.ts      Shared cross-protocol comparison & 20 scenario sweeps
src/ui/              React UI, 2D/Three.js canvas stack, SVG charts, Web Worker, tours
scripts/bench.ts     Headless CLI benchmark runner
tests/               114 automated unit, benchmark, layout & UI regression tests
docs/
  DESIGN.md          Design system tokens, canvas vocabulary & motion spec
  REFERENCES.md      Related work & academic bibliography
```

## Documentation

- [Design System & UI Specification](docs/DESIGN.md)
- [Related Work & Academic References](docs/REFERENCES.md)

## AI Tool Declaration

In accordance with academic integrity guidelines, generative AI tools (**Claude Code** and **Antigravity**) were used to assist with generating and refining code for the simulation kernel, consensus protocols, and UI animations, as well as documentation polish. All project ideas, planning, architecture, and interaction design were conceived and completed by the authors, and all AI-assisted outputs were manually reviewed and verified via `pnpm typecheck`, `pnpm test` (114 tests), and deterministic benchmark runs.

## License

Released under the [MIT License](LICENSE).
