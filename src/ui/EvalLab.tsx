/**
 * ConsensusLab — Interactive Cross-Protocol Evaluation Lab (04):
 *
 *   [ Header: ConsensusLab · Module Switcher · Live Run Readouts · Tour · Theme ]
 *   [ 01 Controls: Run / Stop · Export CSV · Seeds (3/10/20/50) · View          ]
 *   [ 02 Cross-Protocol Comparison: Shared Env Bar + KPIs + 2×2 Charts          ]
 *   [ 03 PoW Sweep · 51% Double-Spend (25/40/51/67%) & Latency Forks            ]
 *   [ 04 PoS Sweep · 1/3 Offline Liveness Cliff & Slashing Trade-Off            ]
 *   [ 05 PBFT Sweep · O(N²) Scaling Curve & N ≥ 3f+1 Fault Matrix               ]
 *   [ Reproducibility & Raw CSV Data (collapsible drawer)                       ]
 *
 * Opens in a clean standby state with the same Spotlight OnboardingTour as PoW Lab.
 * All benchmarks run off-thread in a Web Worker with live execution telemetry
 * displayed in a React Bits <CallChip /> in 01 Controls.
 */
import { LabHeader } from "./components/LabHeader";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  COMPARE_BASELINE,
  type CompareOptions,
  type CompareSummaryRow,
  type PbftBenchRow,
  type PosBenchRow,
  type PowBenchRow,
} from "../engine/benchmarks";
import type { RouteId } from "./navigation";
import { LabEntrance } from "./components/LabEntrance";
import CallChip, { type CallChipStatus } from "./components/CallChip";
import { NumberPopIn } from "./components/NumberPopIn";
import { OnboardingTour, type TourStep } from "./components/OnboardingTour";
import { SectionHead, TermButton, TermSelect } from "./components/Term";
import {
  CompareBarCard,
  CompareSummaryTable,
  PbftFaultMatrix,
  PbftScalingChart,
  PosLivenessChart,
  PosSlashingChart,
  PowAttackChart,
  PowLatencyChart,
} from "./eval/EvalCharts";
import type { BenchWorkerMessage, BenchWorkerRequest } from "./eval/benchWorker";
import { EvalExport } from "./eval/EvalExport";

import { runRecord, type RunRecord } from "../engine/benchmarkRun";

interface Props {
  active: boolean;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onNavigate: (route: RouteId) => void;
}

const EVAL_TOUR_STEPS: TourStep[] = [
  {
    id: "eval-welcome",
    section: "Welcome",
    title: "Cross-Protocol Evaluation",
    body: "Benchmark PoW, Casper-lite PoS, and PBFT under identical network conditions. Runs off-thread in a Web Worker and produces bit-identical CSVs to pnpm bench.",
  },
  {
    id: "eval-controls",
    target: "eval-controls",
    section: "01 · Controls",
    title: "Run All & Seeds",
    body: "Run All executes the shared comparison plus 20 scenarios (7 PoW, 6 PoS, 7 PBFT). Use 3 Seeds for a fast check or 20 / 50 for report curves. Hover a seed count for runtime notes, or Scenarios above for the 20-case breakdown. CSV and ZIP exports sit in the bottom drawer.",
  },
  {
    id: "eval-env",
    target: "eval-env",
    section: "02 · Environment",
    title: "Shared Network Parameters",
    body: "Change Latency (15–120ms), Nodes (N = 4, 7, 10), or Tx Rate (5–25 tx/s), then click Run Compare to re-run only the comparison and see deltas vs Baseline. Hover any option for its preset note.",
  },
  {
    id: "eval-compare",
    target: "eval-compare",
    section: "02 · Comparison",
    title: "Protocol Trade-Offs",
    body: "Compare Finality, Msgs / Blk, Mining Hashes, and Forks: PBFT finalizes in one round with O(N²) messages, PoS in 2 epochs, and PoW spends real hashpower.",
  },
  {
    id: "eval-pow",
    target: "eval-pow",
    section: "03 · PoW Sweep",
    title: "51% Attack & Latency Forks",
    accent: "red",
    body: "Double-spend success across 25%, 40%, 51%, and 67% attacker hashpower, paired with 10ms vs 120ms propagation delay to show fork amplification.",
  },
  {
    id: "eval-pos",
    target: "eval-pos",
    section: "04 · PoS Sweep",
    title: "1/3 Liveness Cliff & Slashing",
    accent: "green",
    body: "Checks Casper-lite finality across the 33.3% offline bound (25% finalizes; 50% halts safely) and contrasts slashing burn against nothing-at-stake voting.",
  },
  {
    id: "eval-pbft",
    target: "eval-pbft",
    section: "05 · PBFT Sweep",
    title: "O(N²) Scaling & 3f + 1 Bound",
    accent: "cyan",
    body: "Measured messages per block for N = 4, 7, 10, 13 against an O(N²) fit, plus view-change recovery up to f faults vs safe halting at f + 1.",
  },
  {
    id: "eval-ready",
    section: "Ready",
    title: "Start Benchmarking",
    body: "Starts in standby. Quick sequence:",
    checklist: [
      "Click Run All in 01 Controls to compute the comparison and all 20 scenarios.",
      "In 02 Comparison, change Latency, Nodes, or Tx Rate and click Run Compare.",
      "Switch to 20 Seeds for report curves; export CSVs or the full ZIP from the bottom drawer.",
    ],
  },
];


const SEED_OPTIONS = [
  { value: 3, label: "3", hint: "Fast interactive run (~1.5s)" },
  { value: 10, label: "10", hint: "Smooth demo precision (~5s)" },
  { value: 20, label: "20", hint: "Report baseline (matches pnpm bench)" },
  { value: 50, label: "50", hint: "High-confidence Monte Carlo (~25s)" },
];

const LATENCY_OPTIONS = [
  { value: 15, label: "15ms", hint: "Report baseline network latency", hintAlign: "left" as const },
  { value: 60, label: "60ms", hint: "Regional WAN latency" },
  { value: 120, label: "120ms", hint: "High cross-continent latency" },
];

const NODE_OPTIONS = [
  { value: 4, label: "4", hint: "Baseline node set · f = 1" },
  { value: 7, label: "7", hint: "Medium node set · f = 2" },
  { value: 10, label: "10", hint: "Large node set · f = 3, O(N²) stress" },
];

const TX_OPTIONS = [
  { value: 5, label: "5 tx/s", hint: "Light transaction workload" },
  { value: 10, label: "10 tx/s", hint: "Report baseline workload" },
  { value: 25, label: "25 tx/s", hint: "Heavy transaction workload", hintAlign: "right" as const },
];

function readStoredRate(key: string, fallback: number): number {
  try {
    const raw = window.localStorage.getItem(key);
    const n = raw ? Number(raw) : NaN;
    return Number.isFinite(n) && n > 10 ? n : fallback;
  } catch {
    return fallback;
  }
}

function writeStoredRate(key: string, value: number): void {
  try {
    window.localStorage.setItem(key, String(Math.round(value)));
  } catch {
    // ignore storage errors
  }
}

function formatDelta(cur: number, base: number | undefined, suffix = ""): string | null {
  if (base === undefined || Math.abs(cur - base) < 0.05) return null;
  if (base === 0) return cur > 0 ? `+${cur.toFixed(1)}${suffix}` : null;
  const pct = Math.round(((cur - base) / base) * 100);
  if (Math.abs(pct) < 2) return null;
  return `${pct > 0 ? "+" : ""}${pct}%`;
}

export function EvalLab({ active, theme, onToggleTheme, onNavigate }: Props) {
  const isDark = theme === "dark";
  const [compareRun, setCompareRun] = useState<RunRecord | null>(null);
  const [suiteRun, setSuiteRun] = useState<RunRecord | null>(null);
  const [baselineSeeds, setBaselineSeeds] = useState(0);
  const [runStatus, setRunStatus] = useState("Ready");

  const [seeds, setSeeds] = useState<number>(3);
  const [latencyMs, setLatencyMs] = useState<number>(COMPARE_BASELINE.latencyMs);
  const [nodeCount, setNodeCount] = useState<number>(COMPARE_BASELINE.nodeCount);
  const [txLambda, setTxLambda] = useState<number>(COMPARE_BASELINE.txLambda);
  const [appliedCompareOpts, setAppliedCompareOpts] = useState({
    latencyMs: COMPARE_BASELINE.latencyMs,
    nodeCount: COMPARE_BASELINE.nodeCount,
    txLambda: COMPARE_BASELINE.txLambda,
  });

  const [compareRows, setCompareRows] = useState<CompareSummaryRow[]>([]);
  const [baselineCompare, setBaselineCompare] = useState<CompareSummaryRow[]>([]);
  const [powRows, setPowRows] = useState<PowBenchRow[]>([]);
  const [posRows, setPosRows] = useState<PosBenchRow[]>([]);
  const [pbftRows, setPbftRows] = useState<PbftBenchRow[]>([]);

  const [running, setRunning] = useState(false);
  const [compareUpdating, setCompareUpdating] = useState(false);
  const [chipStatus, setChipStatus] = useState<CallChipStatus>("idle");
  const [chipRunKey, setChipRunKey] = useState(0);
  const [chipName, setChipName] = useState("bench");
  const [chipArg, setChipArg] = useState("--seeds 3");
  const [chipSeeds, setChipSeeds] = useState(3);
  const [chipExpectedMs, setChipExpectedMs] = useState(2850);
  const [lastElapsedMs, setLastElapsedMs] = useState<number | null>(null);
  const completedSeeds = suiteRun?.seeds ?? 0;

  // Pause briefly after page entrance before opening the Spotlight OnboardingTour.
  const [tourOpen, setTourOpen] = useState(false);
  const [showMiniBar, setShowMiniBar] = useState(false);
  const [suppressMiniBar, setSuppressMiniBar] = useState(false);

  const controlsRef = useRef<HTMLElement>(null);
  const tourTimerRef = useRef<number | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const workerBusyRef = useRef(false);
  const runIdRef = useRef(0);
  const rateRef = useRef({
    full: readStoredRate("consensuslab.eval.rate.full", 950),
    compare: readStoredRate("consensuslab.eval.rate.compare", 140),
  });
  const lastRunRef = useRef<{ mode: "full" | "compare-only"; seeds: number; opts: CompareOptions }>({
    mode: "full",
    seeds: 3,
    opts: COMPARE_BASELINE,
  });

  const isBaseline =
    latencyMs === COMPARE_BASELINE.latencyMs &&
    nodeCount === COMPARE_BASELINE.nodeCount &&
    txLambda === COMPARE_BASELINE.txLambda;
  const suiteDirty = !running && seeds !== suiteRun?.seeds;
  const compareDirty =
    !running &&
    (seeds !== compareRun?.seeds || latencyMs !== appliedCompareOpts.latencyMs ||
      nodeCount !== appliedCompareOpts.nodeCount ||
      txLambda !== appliedCompareOpts.txLambda);

  const stopWorker = useCallback(() => {
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
    runIdRef.current++;
    setRunStatus("Cancelled · previous completed results retained");
    workerBusyRef.current = false;
    setRunning(false);
    setCompareUpdating(false);
    setChipStatus("idle");
    setChipName("bench");
    setChipSeeds(lastRunRef.current.seeds);
    setChipArg(`--seeds ${lastRunRef.current.seeds}`);
  }, []);

  const launchWorker = useCallback(
    (mode: "full" | "compare-only", nSeeds: number, opts: CompareOptions) => {
      // Only terminate if a previous run is still mid-flight; otherwise reuse the warm worker
      if (workerRef.current && workerBusyRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }

      const nextRunId = ++runIdRef.current;
      lastRunRef.current = { mode, seeds: nSeeds, opts };
      const lat = opts.latencyMs ?? COMPARE_BASELINE.latencyMs;
      const nodes = opts.nodeCount ?? COMPARE_BASELINE.nodeCount;
      const tx = opts.txLambda ?? COMPARE_BASELINE.txLambda;
      const runIsBaseline =
        lat === COMPARE_BASELINE.latencyMs &&
        nodes === COMPARE_BASELINE.nodeCount &&
        tx === COMPARE_BASELINE.txLambda;

      setRunStatus(mode === "full" ? "Running full suite…" : "Running comparison…");
      setRunning(true);
      setSuppressMiniBar(false);
      setCompareUpdating(mode === "compare-only");
      setChipName(mode === "compare-only" ? "compare" : "bench");
      setChipSeeds(nSeeds);
      setChipArg(
        mode === "compare-only"
          ? `${lat}ms · N=${nodes} · ${tx}tx/s`
          : `--seeds ${nSeeds}`,
      );
      setChipExpectedMs(
        mode === "compare-only"
          ? Math.max(380, Math.round(nSeeds * rateRef.current.compare * 1.05))
          : Math.max(1200, Math.round(nSeeds * rateRef.current.full * 1.05)),
      );
      setChipStatus("running");
      setChipRunKey(nextRunId);

      let worker = workerRef.current;
      if (!worker) {
        worker = new Worker(new URL("./eval/benchWorker.ts", import.meta.url), {
          type: "module",
        });
        workerRef.current = worker;
      }
      workerBusyRef.current = true;

      worker.onmessage = (e: MessageEvent<BenchWorkerMessage>) => {
        const msg = e.data;
        if (msg.runId !== runIdRef.current) return;

        if (msg.type === "done") {
          const record = runRecord(nextRunId, mode, nSeeds, opts);
          setCompareRun(record);
          setAppliedCompareOpts({ latencyMs: lat, nodeCount: nodes, txLambda: tx });
          setRunStatus(mode === "full" ? "Full suite completed" : "Comparison completed · sweeps unchanged");
          if (runIsBaseline) setBaselineSeeds(nSeeds);
          setCompareRows(msg.compare);
          if (runIsBaseline) setBaselineCompare(msg.compare);
          if (msg.mode === "full") {
            if (msg.pow) setPowRows(msg.pow);
            if (msg.pos) setPosRows(msg.pos);
            if (msg.pbft) setPbftRows(msg.pbft);
            setSuiteRun(record);
          }
          // Calibrate ms/seed from real CPU runtime so future CallChip wipes track accurately
          if (msg.elapsedMs > 40 && nSeeds > 0) {
            const measured = msg.elapsedMs / nSeeds;
            if (msg.mode === "compare-only") {
              const next = Math.max(30, Math.min(1800, rateRef.current.compare * 0.3 + measured * 0.7));
              rateRef.current.compare = next;
              writeStoredRate("consensuslab.eval.rate.compare", next);
            } else {
              const next = Math.max(120, Math.min(4500, rateRef.current.full * 0.3 + measured * 0.7));
              rateRef.current.full = next;
              writeStoredRate("consensuslab.eval.rate.full", next);
            }
          }
          setLastElapsedMs(msg.elapsedMs);
          setChipStatus("done");
          setRunning(false);
          setCompareUpdating(false);
          workerBusyRef.current = false;
        }
      };

      worker.onerror = () => {
        if (workerRef.current === worker) {
          worker.terminate();
          workerRef.current = null;
        }
        workerBusyRef.current = false;
        if (runIdRef.current === nextRunId) {
          setRunning(false);
          setCompareUpdating(false);
          setChipStatus("error");
          setRunStatus("Failed · previous completed results retained");
        }
      };

      const req: BenchWorkerRequest = {
        runId: nextRunId,
        mode,
        seeds: nSeeds,
        compareOpts: opts,
      };
      worker.postMessage(req);
    },
    [],
  );

  const retryLastRun = useCallback(() => {
    const last = lastRunRef.current;
    launchWorker(last.mode, last.seeds, last.opts);
  }, [launchWorker]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
    // Let the staggered page panels land first, then present the welcome tour card smoothly
    tourTimerRef.current = window.setTimeout(() => {
      tourTimerRef.current = null;
      setTourOpen(true);
    }, 1050);
    return () => {
      if (tourTimerRef.current !== null) {
        window.clearTimeout(tourTimerRef.current);
        tourTimerRef.current = null;
      }
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
      workerBusyRef.current = false;
    };
  }, []);

  // Show floating MiniBar when 01 Controls scrolls out of view (suppressed during tour and entrance).
  useEffect(() => {
    if (!active) {
      setShowMiniBar(false);
      return;
    }
    const el = controlsRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([entry]) => {
        setShowMiniBar(!entry.isIntersecting && window.scrollY > 40);
        if (entry.isIntersecting) setSuppressMiniBar(false);
      },
      { threshold: 0.05 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [active]);

  const cancelPendingTour = () => {
    if (tourTimerRef.current !== null) {
      window.clearTimeout(tourTimerRef.current);
      tourTimerRef.current = null;
    }
  };

  const finishTour = useCallback(() => {
    if (window.scrollY > 20) setSuppressMiniBar(true);
    setTourOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const openTour = () => {
    cancelPendingTour();
    window.scrollTo({ top: 0, behavior: "smooth" });
    setTourOpen(true);
  };

  const handleSeedsChange = (nextSeeds: number) => {
    setSeeds(nextSeeds);
    if (!running) {
      setChipName("bench");
      setChipSeeds(nextSeeds);
      setChipArg(`--seeds ${nextSeeds}`);
    }
  };

  const handleEnvChange = (nextLat: number, nextNodes: number, nextTx: number) => {
    setLatencyMs(nextLat);
    setNodeCount(nextNodes);
    setTxLambda(nextTx);
  };

  const resetBaseline = () => {
    handleEnvChange(
      COMPARE_BASELINE.latencyMs,
      COMPARE_BASELINE.nodeCount,
      COMPARE_BASELINE.txLambda,
    );
  };

  const runCompareOnly = () => {
    cancelPendingTour();
    launchWorker("compare-only", seeds, { latencyMs, nodeCount, txLambda });
  };

  const runFullSuite = () => {
    cancelPendingTour();
    launchWorker("full", seeds, { latencyMs, nodeCount, txLambda });
  };

  const baselineMap = useMemo(() => {
    const m = new Map<CompareSummaryRow["protocol"], CompareSummaryRow>();
    for (const r of baselineSeeds === compareRun?.seeds ? baselineCompare : []) m.set(r.protocol, r);
    return m;
  }, [baselineCompare, baselineSeeds, compareRun]);

  const compareCards = useMemo(() => {
    const pow = compareRows.find((r) => r.protocol === "PoW");
    const pos = compareRows.find((r) => r.protocol === "PoS");
    const pbft = compareRows.find((r) => r.protocol === "PBFT");
    return [
      { row: pow, accent: "red" as const, tag: "Probabilistic · 6+ blk" },
      { row: pos, accent: "green" as const, tag: "Casper-lite · 2 epochs" },
      { row: pbft, accent: "cyan" as const, tag: "Final on commit" },
    ];
  }, [compareRows]);

  const hasSweeps = powRows.length > 0 && posRows.length > 0 && pbftRows.length > 0;
  const sweepsRunning = running && !compareUpdating;

  return (
    <>
      {/* Floating MiniBar when 01 Controls scrolls out of view */}
      <div
        className={`mini-bar ${showMiniBar && !suppressMiniBar && !tourOpen ? "visible" : ""}`}
        role="toolbar"
        aria-label="Quick evaluation controls"
        {...(!(active && showMiniBar && !suppressMiniBar && !tourOpen) ? { inert: "", "aria-hidden": true } : {})}
      >
        <TermButton
          variant={running ? "danger" : "primary"}
          morphWidth
          className={!running && suiteDirty ? "is-guided" : ""}
          onClick={running ? stopWorker : runFullSuite}
        >
          {running ? "■ Stop" : "▶ Run All"}
        </TermButton>
        <span className="mini-divider" aria-hidden />
        <span className="mini-stat eval-mini-stat mono">
          <NumberPopIn value={running ? "Running…" : `${seeds} seeds`} />
        </span>
        <TermButton variant="ghost" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>
          ↑ Controls
        </TermButton>
      </div>

      <LabEntrance active={active} className="app eval-app">
        <LabHeader route={"eval"} theme={theme} onNavigate={onNavigate} onToggleTheme={onToggleTheme} onTour={openTour}>
<dl className="readout mono">
              <div>
                <dt>Seeds</dt>
                <dd className="eval-readout-seeds">
                  <NumberPopIn value={String(seeds)} />
                </dd>
              </div>
              <div className="eval-tooltip-trigger" tabIndex={0} aria-describedby="eval-scenarios-tip">
                <dt>Scenarios</dt>
                <dd className="eval-tooltip-val">20</dd>
                <span id="eval-scenarios-tip" role="tooltip" className="eval-tooltip">
                  <span className="eval-tooltip-title">20 Deterministic Scenarios</span>
                  <span>PoW · 7 (51% curve + latency)</span>
                  <span>PoS · 6 (1/3 cliff + slashing)</span>
                  <span>PBFT · 7 (O(N²) + 3f+1 bound)</span>
                </span>
              </div>
              <div>
                <dt>Env</dt>
                <dd>
                  <NumberPopIn value={`${latencyMs}ms`} /> · N=<NumberPopIn value={nodeCount} mode="char" />
                </dd>
              </div>
            </dl>
</LabHeader>

        {/* 01 Benchmark Controls — symmetric 3-column grid row */}
        <section
          ref={controlsRef}
          className="panel controls eval-controls"
          aria-labelledby="eval-ctrl-title"
          data-tour="eval-controls"
        >
          <div className="eval-controls-row">
            <h2 id="eval-ctrl-title" className="eval-controls-title">
              <span className="shead-badge mono" aria-hidden>
                01
              </span>
              <span>Benchmark Controls</span>
            </h2>

            <div className="eval-controls-mid" role="toolbar" aria-label="Benchmark actions">
              <TermButton
                variant={running ? "danger" : "primary"}
                morphWidth
                className={!running && suiteDirty ? "is-guided" : ""}
                onClick={running ? stopWorker : runFullSuite}
              >
                {running ? "■ Stop" : "▶ Run All"}
              </TermButton>
              <TermSelect
                label="Seeds"
                options={SEED_OPTIONS}
                value={seeds}
                onChange={handleSeedsChange}
              />
            </div>

            <CallChip
              className="eval-call-chip"
              icon="terminal"
              name={chipName}
              argument={
                chipName === "bench" ? (
                  <>
                    --seeds <NumberPopIn value={chipSeeds} mode="char" />
                  </>
                ) : (
                  <NumberPopIn value={chipArg} />
                )
              }
              argumentLabel={chipArg}
              status={chipStatus}
              runKey={chipRunKey}
              expectedMs={chipExpectedMs}
              size={34}
              radius={0}
              color="var(--ink)"
              surfaceColor="var(--surface-2)"
              progressColor="currentColor"
              progressOpacity={0.08}
              doneColor={isDark ? "#52b788" : "#2d6a4f"}
              errorColor={isDark ? "#ff5a52" : "#d9261c"}
              washOpacity={0.14}
              shake={6}
              showTimer
              onRetry={retryLastRun}
            />
          </div>
        </section>

        {/* 02 Cross-Protocol Comparison (Same Network & Workload) */}
        <div>
          <section
            className={`panel eval-section ${compareUpdating ? "is-updating" : ""}`}
            aria-labelledby="eval-compare-title"
            data-tour="eval-compare"
          >
            <SectionHead
              n="02"
              title="Cross-Protocol Comparison"
              id="eval-compare-title"
              meta={
                <NumberPopIn
                  value={
                    compareUpdating
                      ? "Updating comparison…"
                      : compareRun
                        ? `Result · ${compareRun.seeds} seeds · ${compareRun.options.latencyMs}ms · N=${compareRun.options.nodeCount} · ${compareRun.options.txLambda} tx/s`
                        : "No completed comparison"
                  }
                />
              }
            />

            {/* Shared Environment Controls — manual Run Compare sandbox */}
            <div className="eval-env-bar" data-tour="eval-env">
              <div className="eval-env-controls">
                <TermSelect
                  label="Latency"
                  labelHint="One-way network propagation delay between nodes"
                  labelTipAlign="left"
                  options={LATENCY_OPTIONS}
                  value={latencyMs}
                  onChange={(v) => handleEnvChange(v, nodeCount, txLambda)}
                />
                <TermSelect
                  label="Nodes"
                  labelHint={"Participating Nodes (N)\nMiners (PoW), validators (PoS), or replicas (PBFT)"}
                  labelTipAlign="left"
                  options={NODE_OPTIONS}
                  value={nodeCount}
                  onChange={(v) => handleEnvChange(latencyMs, v, txLambda)}
                />
                <TermSelect
                  label="Tx Rate"
                  labelHint={"Transaction Arrival Rate\nMean user transactions submitted per second"}
                  labelTipAlign="left"
                  options={TX_OPTIONS}
                  value={txLambda}
                  onChange={(v) => handleEnvChange(latencyMs, nodeCount, v)}
                />
              </div>
              <div className="eval-env-actions">
                <span className={`eval-mode-badge mono ${isBaseline ? "" : "is-custom"}`}>
                  <NumberPopIn
                    value={
                      compareUpdating ? "Updating…" : compareDirty ? "Pending Run" : isBaseline ? "Baseline" : "vs Baseline"
                    }
                  />
                </span>
                <TermButton
                  variant="primary"
                  className={compareDirty ? "is-guided" : ""}
                  onClick={runCompareOnly}
                  disabled={running}
                >
                  ▶ Run Compare
                </TermButton>
                <TermButton variant="ghost" onClick={resetBaseline} disabled={isBaseline}>
                  ↺ Reset
                </TermButton>
              </div>
            </div>

              {/* 3 Protocol KPI Summary Cards — metric definitions live on the first (PoW) card only */}
              <div className="eval-kpi-grid">
                {compareCards.map(({ row, accent, tag }) => {
                  const showMetricTips = accent === "red";
                  return (
                  <div key={tag} className={`eval-kpi-card accent-${accent}`}>
                    <div className="eval-kpi-top">
                      <strong className="eval-kpi-name">
                        {row?.protocol ?? (accent === "red" ? "PoW" : accent === "green" ? "PoS" : "PBFT")}
                      </strong>
                      <span className="eval-kpi-tag mono">{tag}</span>
                    </div>
                    <dl className="eval-kpi-metrics mono">
                      <div>
                        <dt
                          className={showMetricTips ? "t-tip-host t-tip-left t-tip-label" : undefined}
                          data-tip={showMetricTips ? "Mean time from block creation to protocol finality\nPoW stays probabilistic after 6 confirmations" : undefined}
                          tabIndex={showMetricTips ? 0 : undefined}
                        >
                          Finality
                        </dt>
                        <dd>
                          <NumberPopIn
                            value={row ? (row.avgFinalityMs > 0 ? `${row.avgFinalityMs}ms` : "N/A") : "—"}
                          />
                        </dd>
                      </div>
                      <div>
                        <dt
                          className={showMetricTips ? "t-tip-host t-tip-left t-tip-label" : undefined}
                          data-tip={showMetricTips ? "Transactions Per Second\nMean user transactions confirmed per second" : undefined}
                          tabIndex={showMetricTips ? 0 : undefined}
                        >
                          TPS
                        </dt>
                        <dd>
                          <NumberPopIn value={row ? row.avgTps.toFixed(2) : "—"} />
                        </dd>
                      </div>
                      <div>
                        <dt
                          className={showMetricTips ? "t-tip-host t-tip-left t-tip-label" : undefined}
                          data-tip={showMetricTips ? "Messages Per Block\nMean peer-to-peer messages sent per produced block" : undefined}
                          tabIndex={showMetricTips ? 0 : undefined}
                        >
                          Msgs / Blk
                        </dt>
                        <dd>
                          <NumberPopIn value={row ? row.avgMsgsPerBlock.toFixed(1) : "—"} />
                        </dd>
                      </div>
                      <div>
                        <dt
                          className={showMetricTips ? "t-tip-host t-tip-left t-tip-label" : undefined}
                          data-tip={showMetricTips ? "SHA-256 Proof-of-Work Attempts\nHash puzzle tries per run, excluding validation and networking" : undefined}
                          tabIndex={showMetricTips ? 0 : undefined}
                        >
                          Mining Hashes
                        </dt>
                        <dd>
                          <NumberPopIn value={row ? row.avgHashes.toLocaleString("en-US") : "—"} />
                        </dd>
                      </div>
                    </dl>
                  </div>
                  );
                })}
              </div>

              {/* 2×2 Comparative SVG Bar Charts or clean Standby state */}
              {compareRows.length === 3 ? (
                <>
                  <div className="eval-charts-2x2">
                    <CompareBarCard
                      title="Finality"
                      titleTip={"Mean time from block creation to protocol finality\nPoW stays probabilistic after 6 confirmations"}
                      unit="ms · lower is faster"
                      lowerIsBetter
                      items={compareRows.map((r) => ({
                        protocol: r.protocol,
                        value: r.avgFinalityMs,
                        label: r.avgFinalityMs > 0 ? `${r.avgFinalityMs}ms` : "N/A",
                        delta: !isBaseline && r.avgFinalityMs > 0
                          ? formatDelta(r.avgFinalityMs, baselineMap.get(r.protocol)?.avgFinalityMs)
                          : null,
                        accent: r.protocol === "PoW" ? "red" : r.protocol === "PoS" ? "green" : "cyan",
                      }))}
                    />
                    <CompareBarCard
                      title="Msgs / Blk"
                      titleTip={"Messages Per Block\nMean peer-to-peer messages sent per produced block"}
                      unit="lower is leaner"
                      lowerIsBetter
                      items={compareRows.map((r) => ({
                        protocol: r.protocol,
                        value: r.avgMsgsPerBlock,
                        label: `${r.avgMsgsPerBlock.toFixed(1)}`,
                        delta: !isBaseline
                          ? formatDelta(r.avgMsgsPerBlock, baselineMap.get(r.protocol)?.avgMsgsPerBlock)
                          : null,
                        accent: r.protocol === "PoW" ? "red" : r.protocol === "PoS" ? "green" : "cyan",
                      }))}
                    />
                    <CompareBarCard
                      title="Mining Hashes"
                      titleTip={"SHA-256 Proof-of-Work Attempts\nHash puzzle tries per run, excluding validation and networking"}
                      unit="SHA-256 attempts · lower is leaner"
                      lowerIsBetter
                      items={compareRows.map((r) => ({
                        protocol: r.protocol,
                        value: r.avgHashes,
                        label: r.avgHashes.toLocaleString("en-US"),
                        accent: r.protocol === "PoW" ? "red" : r.protocol === "PoS" ? "green" : "cyan",
                      }))}
                    />
                    <CompareBarCard
                      title="Forks"
                      titleTip="Competing blocks mined concurrently at the same height"
                      unit="avg / run · lower is cleaner"
                      lowerIsBetter
                      items={compareRows.map((r) => ({
                        protocol: r.protocol,
                        value: r.avgForks,
                        label: `${r.avgForks.toFixed(1)}`,
                        delta: !isBaseline
                          ? formatDelta(r.avgForks, baselineMap.get(r.protocol)?.avgForks)
                          : null,
                        accent: r.protocol === "PoW" ? "red" : r.protocol === "PoS" ? "green" : "cyan",
                      }))}
                    />
                  </div>
                  <CompareSummaryTable rows={compareRows} />
                </>
            ) : (
              <div className="eval-standby-box mono">
                <span>
                  {running
                    ? "Computing cross-protocol comparison…"
                    : "Standby · Click Run All in 01 Controls or Run Compare above."}
                </span>
              </div>
            )}
          </section>
        </div>

        {/* 03 PoW Deep-Dive Sweep */}
        <div>
          <section
            className="panel eval-section accent-top-red"
            aria-labelledby="eval-pow-title"
            data-tour="eval-pow"
          >
            <SectionHead
              n="03"
              title="PoW · 51% Double-Spend & Latency Forks"
              id="eval-pow-title"
              meta={
                <NumberPopIn
                  value={
                    hasSweeps
                      ? `7 scenarios · ${completedSeeds} seeds`
                      : sweepsRunning
                        ? "Running PoW sweep…"
                        : "Standby · 25 / 40 / 51 / 67% & 120ms latency"
                  }
                />
              }
            />
            {powRows.length > 0 ? (
              <div className="eval-charts-2col">
                <PowAttackChart rows={powRows} />
                <PowLatencyChart rows={powRows} />
              </div>
            ) : (
              <div className="eval-standby-box mono">
                <span>
                  {sweepsRunning
                    ? "Running deterministic SHA-256 PoW sweep…"
                    : "Standby · 51% double-spend curve (25 / 40 / 51 / 67%) & latency fork amplification."}
                </span>
              </div>
            )}
          </section>
        </div>

        {/* 04 PoS Deep-Dive Sweep */}
        <div>
          <section
            className="panel eval-section accent-top-green"
            aria-labelledby="eval-pos-title"
            data-tour="eval-pos"
          >
            <SectionHead
              n="04"
              title="PoS · 1/3 Liveness Cliff & Slashing"
              id="eval-pos-title"
              meta={
                <NumberPopIn
                  value={
                    hasSweeps
                      ? `6 scenarios · ${completedSeeds} seeds`
                      : sweepsRunning
                        ? "Running PoS sweep…"
                        : "Standby · 1/3 offline cliff & slashing"
                  }
                />
              }
            />
            {posRows.length > 0 ? (
              <div className="eval-charts-2col">
                <PosLivenessChart rows={posRows} />
                <PosSlashingChart rows={posRows} />
              </div>
            ) : (
              <div className="eval-standby-box mono">
                <span>
                  {sweepsRunning
                    ? "Running Casper-lite PoS sweep…"
                    : "Standby · 25% vs 50% offline liveness cliff & slashing vs nothing-at-stake."}
                </span>
              </div>
            )}
          </section>
        </div>

        {/* 05 PBFT Deep-Dive Sweep */}
        <div>
          <section
            className="panel eval-section accent-top-cyan"
            aria-labelledby="eval-pbft-title"
            data-tour="eval-pbft"
          >
            <SectionHead
              n="05"
              title="PBFT · O(N²) Scaling & 3f+1 Bound"
              id="eval-pbft-title"
              meta={
                <NumberPopIn
                  value={
                    hasSweeps
                      ? `7 scenarios · ${completedSeeds} seeds`
                      : sweepsRunning
                        ? "Running PBFT sweep…"
                        : "Standby · N = 4..13 scaling & fault recovery"
                  }
                />
              }
            />
            {pbftRows.length > 0 ? (
              <div className="eval-charts-2col">
                <PbftScalingChart rows={pbftRows} />
                <PbftFaultMatrix rows={pbftRows} />
              </div>
            ) : (
              <div className="eval-standby-box mono">
                <span>
                  {sweepsRunning
                    ? "Running PBFT scaling & fault sweep…"
                    : "Standby · O(N²) message scaling (N = 4, 7, 10, 13) & N ≥ 3f+1 fault matrix."}
                </span>
              </div>
            )}
          </section>
        </div>

        {/* Unified collapsible bottom drawer (matches PoW Developer View) */}
        <EvalExport compareRows={compareRows} powRows={powRows} posRows={posRows} pbftRows={pbftRows}
          compareRun={compareRun} suiteRun={suiteRun} lastElapsedMs={lastElapsedMs} />
        <p className="run-status" role="status">{runStatus}</p>
        <footer className="colophon">
          <span>ConsensusLab · Cross-Protocol Evaluation</span>
          <span>Reproducible results · Environment included in comparison CSV</span>
        </footer>
      </LabEntrance>

      {/* Unified Spotlight OnboardingTour with AnimatedContent entrance */}
      <OnboardingTour
        open={active && tourOpen}
        onFinish={finishTour}
        steps={EVAL_TOUR_STEPS}
      />
    </>
  );
}
