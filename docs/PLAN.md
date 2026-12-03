# ConsensusLab — Plan

The engines are done. The PoW, Casper-lite PoS and PBFT engines, the shared
kernel and the cross-protocol benchmarks are all built and tested (79 tests
passing). The app exposes the PoW lab, the PoS lab and an interactive Evaluation lab; the PBFT lab page is a preview. Our report
([RESEARCH.md](../RESEARCH.md)) claims four things that set ConsensusLab
apart:

1. Three protocols compared on one kernel.
2. An adversarial playground.
3. Genuine tamper detection.
4. Reproducible, seeded science.

Only the 51% double-spend is visible today. The goal now is to **put
the existing engines on screen**: every item below exposes work that already
passes tests rather than building new simulation logic. Visual rules are in
[newdesign.md](newdesign.md).

**How to use this file.** Items move up a section as they become clear. Tick
items when their "done when" check passes. Keep each section short; ideas
that aren't decided go in *Later*.

## Now

- [x] **Module navigation.** Shared navigation links Portal, PoW, PoS, the PBFT preview and Evaluation.
- [ ] **Shared simulation adapter.** *(Partly done: `SimLoop` in `src/ui/sim/loop.ts`
      now drives both PoW and PoS, and `useSimulation` takes any controller.
      Remaining: one switcher-driven page instead of one page per protocol.)* Add a `PoW · PoS · PBFT` selector in the masthead,
      and make `SimController` / `useSimulation` engine-agnostic. Today they
      are tied to `PowEngine`.
      *Done when:* all three engines run behind the same controls, wallets and
      event log, and PoW behaves exactly as before.
      `src/ui/sim/`, `src/ui/App.tsx`
- [x] **Update README.** Document shipped labs, preview pages, local commands,
      reproducibility and the active design specification.

## Next

All of these depend on the protocol switcher, except the compare view.

- [x] **PoS lab.** Show slots and proposers, checkpoints going justified →
      finalized at 2/3 stake, and validator stake bars. Add two guided
      scenarios: *equivocation → slashing* and *nothing-at-stake → finality
      stall*.
      *Done when:* both scenarios run end to end with narration.
      *(Live: `src/ui/PosLab.tsx`, tests in `tests/pos-lab.test.ts`. Finding:
      in this engine the stall comes from the 60/40 split — no side holds 2/3 —
      while nothing-at-stake shows up as free double votes after reconnecting;
      it does not lengthen the stall.)*
- [ ] **PBFT lab.** Show the replica grid, PRE-PREPARE → PREPARE → COMMIT
      message flow and the primary. Add a faulty-replicas meter from 0 to
      `f+1`: up to f faulty triggers a view change and recovers; f+1 faulty
      stalls.
      *Done when:* the `N ≥ 3f+1` boundary is visible for N = 4 and N = 7.
- [x] **Compare view.** Run `runCrossProtocolComparison()` in the browser and
      chart throughput, finality, forks, messages and hashes. Include the PoW
      51% success curve.
      *Done when:* the numbers match `out/bench-compare.csv` for the same
      seeds. This can start in parallel with the labs.
- [x] **Tamper detection.** Add "Edit transaction" to a pinned block card. The
      Merkle root changes, `verifyBlock()` fails, and descendants are marked
      broken. *(Live in PoW lab; shared tamper report types ready for PoS/PBFT.)*
      *Done when:* tampering any block shows the failure on screen.

## Later

- [ ] **Network partitions.** Split/heal controls and a latency slider: PoW
      forks then reorgs, PoS finality pauses, the PBFT minority stalls.
- [x] **Evaluation reproducibility.** Completed results retain their own parameters and seed ranges; CSV/ZIP exports include reproduction details.
- [ ] **PoW reproducibility controls.** User-selectable seed and export of the live experiment.
- [ ] **Live demo.** Deploy to GitHub Pages from CI so the report links to a
      working URL.
- [ ] **Tour, accessibility and responsive pass.** Extend the tour to the
      PBFT lab (PoS has one); complete each scenario keyboard-only; check 1120px, tablet
      and mobile widths.

## Not doing

- Real networking, real wallets or smart contracts.
- Other protocols (Raft, HotStuff, Tendermint). List these as future work in
  the report.
- New visual directions. Follow newdesign.md.

## Rules for every change

- `src/engine/` never imports UI code. The UI reads engine snapshots and the
  event log.
- Each new scenario has an engine test and a `narrate()` case.
- Before merging, run `pnpm typecheck && pnpm test && pnpm build`. CI runs the
  same checks.

## Open questions

- **Deadlines.** When are the report and the demo due? This decides whether
  *Later* is in scope.
- **Ownership.** Suggested split: one person takes the switcher and the PoS
  lab, the other takes the PBFT lab and the compare view.
