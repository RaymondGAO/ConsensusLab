# ConsensusLab

An interactive blockchain consensus simulator for CSCI2730. PoW, Casper-lite PoS,
and PBFT share a deterministic event clock, network model, and benchmark suite.

**Current status:** all four labs (PoW, PoS, PBFT, and cross-protocol Evaluation)
are complete and interactive. The automated test suite contains **108 tests**
across 29 suites.

## Explore

- **PoW lab:** real SHA-256 mining, competing forks, probabilistic confirmation,
  wallet balances, and a guided 51% double-spend attack. Swipe or drag
  horizontally to browse earlier blocks; hover or click any block to inspect its
  details (or press `Escape` to close). Each miner displays its latest engine
  `Hash:`, alongside Miner 0's rolling hash indicator.
- **PoS lab:** a slot-by-slot timeline grouped into epochs. Watch stake-weighted
  proposers, checkpoints turn **Justified** at 2/3 of stake and **Finalized**
  one epoch later, and validator stake bars with a live 2/3 vote meter. Includes
  two guided scenarios: *A · Slashing* (Validator 3 double-votes and loses half
  its stake while finality continues) and *B · No penalty* (slashing off, a
  60/40 network split freezes finality, and validators back both branches for
  free after reconnecting). A plain-language talk track is in
  [`docs/pos-presentation-script.md`](docs/pos-presentation-script.md).
- **PBFT lab:** a ring of 4 or 7 replicas with every message drawn as a flying
  square (`PRE-PREPARE`, `PREPARE`, `COMMIT`, view change), a phase ladder that
  counts votes against the `2f+1` line, and a committed chain where every block
  is final at once. Includes two guided scenarios: *A · Bad leader* (the leader
  crashes, goes silent, lies, or is two-faced, and a view change replaces it)
  and *B · Traitors* (a faulty-replicas meter from `0` to `f+1` showing the
  `N ≥ 3f+1` boundary for `N = 4` and `N = 7`). A plain-language talk track is
  in [`docs/pbft-presentation-script.md`](docs/pbft-presentation-script.md).
- **Evaluation:** run the shared side-by-side comparison and 20 deterministic
  scenario presets off-thread in a Web Worker. Tune comparison latency,
  committee size, and transaction rate; export CSVs or a ZIP archive containing
  the completed runs' parameters and reproduction commands.
- **Session continuity & onboarding:** switching labs retains completed results
  and PoW/PoS/PBFT state while pausing off-page simulations. All three protocol
  labs share unified `0.5–1.5` playback speeds, compact one-screen layouts, and
  interactive onboarding tours that open on first visit and can be replayed.
- **Appearance:** warm paper (light) and graphite (dark) themes, square controls,
  and matching PoW/PoS/PBFT/Evaluation entrances. Gate and Portal retain their
  entry visuals; the four labs use clean, distraction-free backgrounds.

## Run locally

Requires Node.js 20+ and pnpm.

```bash
pnpm install
pnpm dev
pnpm typecheck
pnpm test
pnpm build
```

Tests use Node's built-in test runner. The equivalent direct invocation is
`node --import tsx --test tests/*.test.ts`. Production output is in `dist/`.

## Reproduce an evaluation

```bash
pnpm bench -- --seeds 3
pnpm bench -- --protocol compare --seeds 3 --latency 60 --nodes 7 --tx-rate 25 --duration 8000 --seed-offset 4000
```

The data drawer generates the exact command for each completed dataset.
Comparison controls affect the shared comparison; protocol sweeps retain fixed
scenario presets. Cancelling a run retains previous completed results and
discards unfinished work. CLI CSVs are written to `out/`.

Mining hash counts measure PoW puzzle attempts, **not total energy use**.
PoS and PBFT still incur validation and network costs. PoW confirmations are
probabilistic; PBFT finality applies after commit under the model's fault
assumptions.

## Structure

```text
src/engine/             pure TypeScript simulation and benchmark functions
  kernel/               clock, network, seeded RNG, metrics, logging, and hashes
  protocols/            PoW, Casper-lite PoS, and PBFT
src/ui/
  canvas/               block/ring layout, rendering, and inspection
  components/           shared controls, header, tours, and animation primitives
  eval/                 charts, Web Worker, completed-result exports, and ZIP writer
  panels/               side panels, scenario controls, and attack guides
  sim/                  shared playback loop and PoW, PoS, and PBFT controllers
  styles/               ordered theme, control, page, and responsive styles
  three/                Gate and Portal visual scenes
scripts/bench.ts        headless benchmark runner
tests/                  engine, layout, and UI regression tests
```

[`docs/newdesign.md`](docs/newdesign.md) is the active design specification;
[`docs/PLAN.md`](docs/PLAN.md) records project milestones. The older
[`docs/DESIGN.md`](docs/DESIGN.md) is historical. See [`RESEARCH.md`](RESEARCH.md)
for project rationale and teaching context.
