# ConsensusLab

Interactive blockchain **consensus simulator**: Proof-of-Work, Proof-of-Stake,
and PBFT running on a simulated P2P network — with an attack playground and
cross-protocol comparison metrics.

*CSCI2730 (Introduction to Blockchain) course project — development/coding stream.*

> Status: **M1 complete** — simulation kernel + full PoW engine implemented; 20/20 tests
> pass; headless benchmark produces theory-aligned results (40% hash share → 8%
> double-spend success, 51% → 100%). PoS and PBFT engines land in M2; the polished
> interactive UI lands in M3.

## What it does

- **PoW (Nakamoto)** — real SHA-256 hash puzzle (`hash < 2^(256-bits)`), longest-chain
  rule, fork trees, reorganizations, probabilistic finality, 51% selfish-mining and
  double-spend attacks over an account model with per-sender nonces.
- **PoS (Casper-lite)** *(M2)* — slots/epochs, stake-weighted proposers, checkpoint
  finality at 2/3 stake, slashing, nothing-at-stake toggle.
- **PBFT** *(M2)* — pre-prepare/prepare/commit with `2f+1` quorums, view changes,
  and a live demonstration of the `N ≥ 3f+1` bound.
- **Attack playground** — Byzantine strategies (`crash`, `silent`, `equivocate`, `lie`,
  `withhold`, `delay`), network partitions, difficulty control.
- **Metrics & benchmarks** — throughput, time-to-finality, forks/reorgs, messages,
  energy; `pnpm bench` runs headless multi-seed experiments and writes CSV for the report.

## Architecture

```
src/engine/            pure TypeScript — no UI imports, runs in Node and browser
├── kernel/            clock (event queue), network, seeded RNG, metrics, log, hashing
└── protocols/         pow.ts (done) · pos.ts (M2) · pbft.ts (M2)
src/ui/                thin React layer (M3): canvas animation over the event log
scripts/bench.ts       headless benchmark → out/*.csv
tests/                 vitest unit + property-style tests
```

Design decisions (discussed with the project plan):

| Decision | Choice |
|---|---|
| Simulation model | Virtual-time discrete event queue; UI = event-log player |
| Determinism | Seeded mulberry32 PRNG; same seed ⇒ identical run |
| PoW mining | Real SHA-256 puzzle with tiny adjustable difficulty |
| Tx model | Account model with per-sender nonces (real double-spends) |
| PoS finality | Casper-lite checkpoints, 2/3 stake, slashing | 
| PBFT | Full 3-phase + view changes, `2f+1` quorums |

## Getting started

Requirements: **Node.js 20+** (install from <https://nodejs.org> or `brew install node`)
and **pnpm** (`npm install -g pnpm` or `corepack enable`).

```bash
pnpm install
pnpm dev        # development UI (browser harness in M1)
pnpm test       # engine unit/property tests (node:test, no extra tooling)
pnpm bench      # headless benchmarks → out/bench-pow.csv
pnpm build      # production build (static files in dist/)
```

A GitHub Actions workflow ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs
typecheck + tests + build on every push.

## Course-concept mapping

Each engine implements material from the lectures:

- **Lec04 (Consensus):** PoW/Nakamoto vs PBFT/IBFT, CFT vs BFT, `N ≥ 3f+1`,
  probabilistic vs deterministic finality.
- **Lec05 (Bitcoin):** hash puzzle, mining difficulty, longest-chain rule, double-spending.
- **Lec03/03B (Crypto):** SHA-256, Merkle roots, hash-based integrity; (M2+) signatures.

## License

MIT (planned) — course project, authored by the student.
