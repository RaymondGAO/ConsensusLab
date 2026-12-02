/**
 * ConsensusLab — Interactive Cross-Protocol Evaluation Lab (04):
 *
 *   [ Header: ConsensusLab · Module Switcher · Live Run Readouts · Tour · Theme ]
 *   [ 01 Controls: Run / Stop · Export CSV · Seeds (3/10/20/50) · View          ]
 *   [ 02 Cross-Protocol Comparison: Shared Env Bar + KPIs + 2×2 Charts          ]
 *   [ 03 PoW Sweep · 51% Double-Spend (25/40/51/67%) & Latency Forks            ]
 *   [ 04 PoS Sweep · 1/3 Offline Liveness Cliff & Slashing Trade-Off            ]
 *   [ 05 PBFT Sweep · O(N²) Scaling Curve & N ≥ 3f+1 Fault Matrix               ]
 *   [ 06 Reproducibility & Raw CSV Data (collapsible)                           ]
 *
 * Opens in a clean standby state with the same Spotlight OnboardingTour as PoW Lab.
 * All benchmarks run off-thread in a Web Worker with scenario-level progress fed
 * into a 60fps requestAnimationFrame scaleX progress bar.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  COMPARE_BASELINE,
  rowsToCsv,
  type CompareOptions,
  type CompareSummaryRow,
  type PbftBenchRow,
  type PosBenchRow,
  type PowBenchRow,
} from "../engine/benchmarks";
import type { RouteId } from "./Portal";
import AnimatedContent from "./components/AnimatedContent";
import { NumberPopIn } from "./components/NumberPopIn";
import { OnboardingTour, type TourStep } from "./components/OnboardingTour";
import { ShapeGrid } from "./components/ShapeGrid";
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

type EvalView = "all" | "compare" | "pow" | "pos" | "pbft";
type RawTab = "compare" | "pow" | "pos" | "pbft";

interface Props {
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onNavigate: (route: RouteId) => void;
}

const EVAL_TOUR_STEPS: TourStep[] = [
  {
    id: "eval-welcome",
    section: "Welcome",
    title: "Cross-Protocol Evaluation Lab",
    body: "Compare Proof of Work, Casper-lite Proof of Stake, and PBFT side by side on the exact same deterministic simulation kernel. Every chart here is computed live in a background Web Worker and matches the CLI CSV output bit for bit.",
  },
  {
    id: "eval-controls",
    target: "eval-controls",
    section: "01 · Controls",
    title: "Benchmark Controls & Seeds",
    body: "Click Run Suite to execute all 20 deterministic scenarios across every protocol. Choose 3 Seeds for a fast interactive check, or raise to 20 or 50 Seeds to smooth Monte Carlo variance before exporting CSV tables for your report.",
  },
  {
    id: "eval-env",
    target: "eval-env",
    section: "02 · Shared Environment",
    title: "Live Cross-Protocol Sandbox",
    body: "Tune the three network conditions shared by all three protocols: Latency (15–120ms), Nodes (N = 4, 7, or 10), and Tx Rate (5–25 tx/s). Changing any control re-runs the comparison immediately and highlights percentage deltas against the report baseline.",
  },
  {
    id: "eval-compare",
    target: "eval-compare",
    section: "02 · Comparison",
    title: "Side-by-Side Protocol Metrics",
    body: "Inspect finality latency, message overhead per block, SHA-256 hash work, and competing forks together. Watch PBFT finalize in one round while its messages grow with N, PoS finalize by 2-epoch checkpoints, and PoW spend real hashpower.",
  },
  {
    id: "eval-pow",
    target: "eval-pow",
    section: "03 · PoW Sweep",
    title: "51% Phase Transition & Latency Forks",
    accent: "red",
    body: "Measures PoW double-spend success across the exact same 25%, 40%, 51%, and 67% attacker shares used in PoW Lab, alongside 10ms vs 120ms propagation delay to reproduce latency-driven fork amplification.",
  },
  {
    id: "eval-pos",
    target: "eval-pos",
    section: "04 · PoS Sweep",
    title: "1/3 Liveness Cliff & Slashing",
    body: "Tests Casper-lite FFG finality as offline stake crosses the 33.3% threshold (25% offline still finalizes; 50% offline stalls safely), and contrasts automatic slashing burn against unpunished nothing-at-stake multi-branch voting.",
  },
  {
    id: "eval-pbft",
    target: "eval-pbft",
    section: "05 · PBFT Sweep",
    title: "O(N²) Scaling & 3f + 1 Fault Bound",
    body: "Plots measured messages per block across N = 4, 7, 10, and 13 against the quadratic O(N²) theoretical fit, and verifies automatic view-change recovery up to f faults vs safe halting at f + 1 faults with zero safety errors.",
  },
  {
    id: "eval-ready",
    section: "Try It Yourself",
    title: "Ready to Run Your First Benchmark",
    body: "The lab starts in standby so you can explore at your own pace. Here is the best sequence to inspect the full evaluation suite:",
    checklist: [
      "Click Run Suite in Controls to compute all 20 scenarios with 3 Seeds (~1.5s).",
      "In 02 Comparison, raise Nodes to 10 or Latency to 120ms and watch the live baseline deltas.",
      "Switch to 20 Seeds for report-grade curves, then click Export CSV or open 06 Raw Data.",
    ],
  },
];

const NAV_OPTIONS: { value: RouteId; label: string }[] = [
  { value: "portal", label: "Portal" },
  { value: "pow", label: "PoW" },
  { value: "pos", label: "PoS" },
  { value: "pbft", label: "PBFT" },
  { value: "eval", label: "Eval" },
];

const SEED_OPTIONS = [
  { value: 3, label: "3", hint: "Fast interactive run (~1.5s)" },
  { value: 10, label: "10", hint: "Smooth demo precision (~5s)" },
  { value: 20, label: "20", hint: "Report baseline (matches pnpm bench)" },
  { value: 50, label: "50", hint: "High-confidence Monte Carlo (~25s)" },
];

const VIEW_OPTIONS: { value: EvalView; label: string }[] = [
  { value: "all", label: "All" },
  { value: "compare", label: "Compare" },
  { value: "pow", label: "PoW" },
  { value: "pos", label: "PoS" },
  { value: "pbft", label: "PBFT" },
];

const LATENCY_OPTIONS = [
  { value: 15, label: "15ms", hint: "Report baseline network latency" },
  { value: 60, label: "60ms", hint: "Regional WAN latency" },
  { value: 120, label: "120ms", hint: "High cross-continent latency" },
];

const NODE_OPTIONS = [
  { value: 4, label: "4", hint: "Baseline committee (f = 1)" },
  { value: 7, label: "7", hint: "Medium committee (f = 2)" },
  { value: 10, label: "10", hint: "Large committee (f = 3, O(N²) stress)" },
];

const TX_OPTIONS = [
  { value: 5, label: "5 tx/s", hint: "Light transaction workload" },
  { value: 10, label: "10 tx/s", hint: "Report baseline workload" },
  { value: 25, label: "25 tx/s", hint: "Heavy transaction workload" },
];

const RAW_TABS: { value: RawTab; label: string }[] = [
  { value: "compare", label: "compare.csv" },
  { value: "pow", label: "pow.csv" },
  { value: "pos", label: "pos.csv" },
  { value: "pbft", label: "pbft.csv" },
];

function downloadText(filename: string, content: string): void {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function formatDelta(cur: number, base: number | undefined, suffix = ""): string | null {
  if (base === undefined || Math.abs(cur - base) < 0.05) return null;
  if (base === 0) return cur > 0 ? `+${cur.toFixed(1)}${suffix}` : null;
  const pct = Math.round(((cur - base) / base) * 100);
  if (Math.abs(pct) < 2) return null;
  return `${pct > 0 ? "+" : ""}${pct}%`;
}

export function EvalLab({ theme, onToggleTheme, onNavigate }: Props) {
  const isDark = theme === "dark";

  const [seeds, setSeeds] = useState<number>(3);
  const [view, setView] = useState<EvalView>("all");
  const [latencyMs, setLatencyMs] = useState<number>(COMPARE_BASELINE.latencyMs);
  const [nodeCount, setNodeCount] = useState<number>(COMPARE_BASELINE.nodeCount);
  const [txLambda, setTxLambda] = useState<number>(COMPARE_BASELINE.txLambda);

  const [compareRows, setCompareRows] = useState<CompareSummaryRow[]>([]);
  const [baselineCompare, setBaselineCompare] = useState<CompareSummaryRow[]>([]);
  const [powRows, setPowRows] = useState<PowBenchRow[]>([]);
  const [posRows, setPosRows] = useState<PosBenchRow[]>([]);
  const [pbftRows, setPbftRows] = useState<PbftBenchRow[]>([]);

  const [running, setRunning] = useState(false);
  const [compareUpdating, setCompareUpdating] = useState(false);
  const [progressVisible, setProgressVisible] = useState(false);
  const [displayPct, setDisplayPct] = useState(0);
  const [progressLabel, setProgressLabel] = useState("Standby · Click Run Suite to start");
  const [lastElapsedMs, setLastElapsedMs] = useState<number | null>(null);
  const [completedSeeds, setCompletedSeeds] = useState<number>(0);

  const [rawTab, setRawTab] = useState<RawTab>("compare");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Open Spotlight OnboardingTour on entry (matching PowLab, without auto-running benchmarks).
  const [tourOpen, setTourOpen] = useState(true);
  const [showMiniBar, setShowMiniBar] = useState(false);
  const [suppressMiniBar, setSuppressMiniBar] = useState(false);

  const controlsRef = useRef<HTMLElement>(null);
  const workerRef = useRef<Worker | null>(null);
  const runIdRef = useRef(0);
  const hideBarTimerRef = useRef<number | null>(null);

  // Constant-velocity 60fps linear progress interpolator refs
  const targetPctRef = useRef(0);
  const capPctRef = useRef(0);
  const displayPctRef = useRef(0);
  const runStartRef = useRef(0);
  const velRef = useRef(22); // %/sec initial estimate, auto-calibrated to real CPU throughput
  const runningRef = useRef(false);
  runningRef.current = running;

  const isBaseline =
    latencyMs === COMPARE_BASELINE.latencyMs &&
    nodeCount === COMPARE_BASELINE.nodeCount &&
    txLambda === COMPARE_BASELINE.txLambda;

  // 60fps constant-velocity linear progress bar (auto-calibrated to real worker throughput)
  useEffect(() => {
    if (!progressVisible) return;
    let raf = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      let cur = displayPctRef.current;
      const tgt = targetPctRef.current;
      const cap = capPctRef.current;
      const elapsedSec = Math.max(0.08, (now - runStartRef.current) / 1000);

      if (!runningRef.current && tgt >= 100) {
        // Finish smoothly at a crisp steady pace once worker completes
        const finishRate = Math.max(velRef.current * 1.4, (100 - cur) / 0.22, 45);
        cur = Math.min(100, cur + finishRate * dt);
      } else {
        // Blend velocity smoothly toward measured worker rate (% / sec)
        if (tgt >= 4) {
          const measuredRate = tgt / elapsedSec;
          velRef.current += (measuredRate - velRef.current) * Math.min(1, dt * 2.4);
        }
        // Proportional gentle steering keeps displayPct tracking tgt at constant visual speed
        const error = tgt - cur;
        const speed = Math.max(0.8, Math.min(160, velRef.current + error * 1.35));
        const ceiling = Math.max(tgt, cap);
        cur = Math.min(ceiling, cur + speed * dt);
      }

      cur = Math.max(0, Math.min(100, cur));
      if (Math.abs(cur - displayPctRef.current) > 0.02) {
        displayPctRef.current = cur;
        setDisplayPct(cur);
      }

      if (runningRef.current || cur < 99.95) {
        raf = requestAnimationFrame(tick);
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [progressVisible, running]);

  const stopWorker = useCallback(() => {
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
    if (hideBarTimerRef.current) window.clearTimeout(hideBarTimerRef.current);
    setRunning(false);
    setCompareUpdating(false);
    setProgressVisible(false);
    setProgressLabel("Stopped");
  }, []);

  const launchWorker = useCallback(
    (mode: "full" | "compare-only", nSeeds: number, opts: CompareOptions) => {
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
      if (hideBarTimerRef.current) window.clearTimeout(hideBarTimerRef.current);

      const nextRunId = ++runIdRef.current;
      const runIsBaseline =
        (opts.latencyMs ?? COMPARE_BASELINE.latencyMs) === COMPARE_BASELINE.latencyMs &&
        (opts.nodeCount ?? COMPARE_BASELINE.nodeCount) === COMPARE_BASELINE.nodeCount &&
        (opts.txLambda ?? COMPARE_BASELINE.txLambda) === COMPARE_BASELINE.txLambda;

      displayPctRef.current = 0;
      targetPctRef.current = 0;
      capPctRef.current = mode === "compare-only" ? 40 : Math.min(20, 60 / nSeeds);
      runStartRef.current = performance.now();
      // Initial speed estimate (%/sec) before first worker tick arrives (~0.45s/seed full, ~0.07s/seed compare)
      velRef.current =
        mode === "compare-only"
          ? 100 / Math.max(0.25, nSeeds * 0.07)
          : 100 / Math.max(1.2, nSeeds * 0.45);
      setDisplayPct(0);
      setProgressVisible(true);
      setRunning(true);
      setSuppressMiniBar(false);
      if (mode === "compare-only") setCompareUpdating(true);
      setProgressLabel(
        mode === "compare-only"
          ? `Running custom comparison (${nSeeds} seeds)…`
          : `Running ${nSeeds}-seed benchmark suite…`,
      );

      const worker = new Worker(new URL("./eval/benchWorker.ts", import.meta.url), {
        type: "module",
      });
      workerRef.current = worker;

      worker.onmessage = (e: MessageEvent<BenchWorkerMessage>) => {
        const msg = e.data;
        if (msg.runId !== runIdRef.current) return;

        if (msg.type === "progress") {
          targetPctRef.current = Math.max(targetPctRef.current, msg.pct);
          capPctRef.current = Math.max(capPctRef.current, msg.stepCap);
          setProgressLabel(msg.label);
        } else if (msg.type === "compare-ready") {
          setCompareRows(msg.compare);
          if (runIsBaseline) setBaselineCompare(msg.compare);
        } else if (msg.type === "done") {
          setCompareRows(msg.compare);
          if (runIsBaseline) setBaselineCompare(msg.compare);
          if (msg.mode === "full") {
            if (msg.pow) setPowRows(msg.pow);
            if (msg.pos) setPosRows(msg.pos);
            if (msg.pbft) setPbftRows(msg.pbft);
            setCompletedSeeds(nSeeds);
          }
          targetPctRef.current = 100;
          capPctRef.current = 100;
          setLastElapsedMs(msg.elapsedMs);
          setProgressLabel(
            msg.mode === "compare-only"
              ? `Comparison updated in ${(msg.elapsedMs / 1000).toFixed(2)}s`
              : `Completed ${nSeeds} seeds in ${(msg.elapsedMs / 1000).toFixed(2)}s`,
          );
          setRunning(false);
          setCompareUpdating(false);
          worker.terminate();
          if (workerRef.current === worker) workerRef.current = null;
          hideBarTimerRef.current = window.setTimeout(() => {
            setProgressVisible(false);
          }, 420);
        }
      };

      worker.onerror = () => {
        if (runIdRef.current === nextRunId) {
          setRunning(false);
          setCompareUpdating(false);
          setProgressVisible(false);
          setProgressLabel("Worker error — click Run Suite to retry");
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

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
    return () => {
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
      if (hideBarTimerRef.current) window.clearTimeout(hideBarTimerRef.current);
    };
  }, []);

  // Show floating MiniBar when 01 Controls scrolls out of view (suppressed during tour).
  useEffect(() => {
    const el = controlsRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([entry]) => {
        setShowMiniBar(!entry.isIntersecting);
        if (entry.isIntersecting) setSuppressMiniBar(false);
      },
      { threshold: 0.05 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const finishTour = useCallback(() => {
    if (window.scrollY > 20) setSuppressMiniBar(true);
    setTourOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const openTour = () => {
    setView("all");
    window.scrollTo({ top: 0, behavior: "smooth" });
    setTourOpen(true);
  };

  const handleSeedsChange = (nextSeeds: number) => {
    setSeeds(nextSeeds);
    if (completedSeeds > 0 || running) {
      launchWorker("full", nextSeeds, { latencyMs, nodeCount, txLambda });
    }
  };

  const handleViewChange = (nextView: EvalView) => {
    setView(nextView);
    if (nextView !== "all") setRawTab(nextView);
  };

  const handleEnvChange = (nextLat: number, nextNodes: number, nextTx: number) => {
    setLatencyMs(nextLat);
    setNodeCount(nextNodes);
    setTxLambda(nextTx);
    launchWorker("compare-only", seeds, {
      latencyMs: nextLat,
      nodeCount: nextNodes,
      txLambda: nextTx,
    });
  };

  const resetBaseline = () => {
    handleEnvChange(
      COMPARE_BASELINE.latencyMs,
      COMPARE_BASELINE.nodeCount,
      COMPARE_BASELINE.txLambda,
    );
  };

  const runFullSuite = () => {
    launchWorker("full", seeds, { latencyMs, nodeCount, txLambda });
  };

  const activeCsv = useMemo(() => {
    if (rawTab === "compare") return rowsToCsv(compareRows);
    if (rawTab === "pow") return rowsToCsv(powRows);
    if (rawTab === "pos") return rowsToCsv(posRows);
    return rowsToCsv(pbftRows);
  }, [rawTab, compareRows, powRows, posRows, pbftRows]);

  const exportCurrentCsv = () => {
    const content = activeCsv || rowsToCsv(compareRows);
    if (!content) return;
    downloadText(`consensuslab-bench-${rawTab}-${seeds}seeds.csv`, content);
  };

  const copyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1600);
  };

  const baselineMap = useMemo(() => {
    const m = new Map<CompareSummaryRow["protocol"], CompareSummaryRow>();
    for (const r of baselineCompare) m.set(r.protocol, r);
    return m;
  }, [baselineCompare]);

  const compareCards = useMemo(() => {
    const pow = compareRows.find((r) => r.protocol === "PoW");
    const pos = compareRows.find((r) => r.protocol === "PoS");
    const pbft = compareRows.find((r) => r.protocol === "PBFT");
    return [
      { row: pow, accent: "red" as const, tag: "Probabilistic · 6+ blk" },
      { row: pos, accent: "green" as const, tag: "Casper-lite · 2 epochs" },
      { row: pbft, accent: "cyan" as const, tag: "3-Phase · Immediate" },
    ];
  }, [compareRows]);

  const showCompare = view === "all" || view === "compare";
  const showPow = view === "all" || view === "pow";
  const showPos = view === "all" || view === "pos";
  const showPbft = view === "all" || view === "pbft";
  const hasSweeps = powRows.length > 0 && posRows.length > 0 && pbftRows.length > 0;
  const cliCmd = `pnpm bench -- --seeds ${seeds}`;
  const roundedPct = Math.round(displayPct);

  return (
    <>
      {/* Quiet architectural square grid backdrop matching Portal */}
      <div className="portal-bg-grid" aria-hidden>
        <ShapeGrid
          shape="square"
          direction="diagonal"
          cellSize={40}
          lineWidth={1}
          speed={0.5}
          tiltX={0}
          tiltY={0}
          lineColor={isDark ? "rgba(241, 239, 234, 0.055)" : "rgba(11, 11, 11, 0.045)"}
          hoverColor={isDark ? "rgba(167, 139, 250, 0.24)" : "rgba(124, 92, 255, 0.16)"}
          hoverFillColor={isDark ? "#a78bfa" : "#7c5cff"}
          fillOpacity={0.045}
          rainbow={false}
          radius={1.5}
          trail={0.5}
          glow={0.14}
          fade={0.7}
          clickCascade={false}
          intro={false}
        />
      </div>

      {/* Floating MiniBar when 01 Controls scrolls out of view */}
      <div
        className={`mini-bar ${showMiniBar && !suppressMiniBar && !tourOpen ? "visible" : ""}`}
        role="toolbar"
        aria-label="Quick evaluation controls"
      >
        {running ? (
          <TermButton variant="danger" onClick={stopWorker}>
            ■ Stop
          </TermButton>
        ) : (
          <TermButton variant="primary" onClick={runFullSuite}>
            ▶ Run Suite
          </TermButton>
        )}
        <TermButton onClick={exportCurrentCsv} disabled={!compareRows.length}>
          ↓ {rawTab}.csv
        </TermButton>
        <span className="mini-divider" aria-hidden />
        <span className="mini-stat mono">
          {running ? `${roundedPct}%` : `${seeds} seeds`}
        </span>
        <TermButton variant="ghost" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>
          ↑ Controls
        </TermButton>
      </div>

      <div className="app eval-app">
        <header className="masthead">
          <div className="wordmark">
            <button
              type="button"
              className="wordmark-home-btn"
              onClick={() => onNavigate("portal")}
              title="Back to Portal"
            >
              <h1>
                Consensus<span className="wm-dot" aria-hidden />Lab
              </h1>
            </button>
          </div>

          <div className="mast-meta">
            <TermSelect
              label="Module"
              options={NAV_OPTIONS}
              value="eval"
              onChange={onNavigate}
            />
            <dl className="readout mono">
              <div>
                <dt>Seeds</dt>
                <dd>
                  <NumberPopIn value={String(completedSeeds || seeds)} />
                </dd>
              </div>
              <div>
                <dt>Scenarios</dt>
                <dd>20</dd>
              </div>
              <div>
                <dt>Env</dt>
                <dd>
                  {latencyMs}ms · N={nodeCount}
                </dd>
              </div>
            </dl>
            <div className="mast-actions">
              <TermButton variant="ghost" onClick={openTour}>
                ? Tour
              </TermButton>
              <TermButton variant="ghost" onClick={onToggleTheme}>
                {theme === "light" ? "◐ Dark" : "◑ Light"}
              </TermButton>
            </div>
          </div>
        </header>

        {/* 01 Benchmark Controls */}
        <section
          ref={controlsRef}
          className="panel controls eval-controls"
          aria-labelledby="eval-ctrl-title"
          data-tour="eval-controls"
        >
          <SectionHead
            n="01"
            title="Benchmark Controls"
            id="eval-ctrl-title"
            meta={running ? `${progressLabel} (${roundedPct}%)` : progressLabel}
          />
          <div className="controls-bar">
            <div className="control-group" role="toolbar" aria-label="Benchmark actions">
              {running ? (
                <TermButton variant="danger" onClick={stopWorker}>
                  ■ Stop
                </TermButton>
              ) : (
                <TermButton variant="primary" onClick={runFullSuite}>
                  ▶ Run Suite
                </TermButton>
              )}
              <TermButton onClick={exportCurrentCsv} disabled={!compareRows.length}>
                ↓ Export {rawTab}.csv
              </TermButton>
            </div>

            <div className="controls-divider" aria-hidden />

            <div className="controls-settings">
              <TermSelect
                label="Seeds"
                options={SEED_OPTIONS}
                value={seeds}
                onChange={handleSeedsChange}
              />
              <TermSelect
                label="View"
                options={VIEW_OPTIONS}
                value={view}
                onChange={handleViewChange}
              />
            </div>
          </div>

          <div className={`eval-progress-track ${progressVisible ? "is-active" : ""}`} aria-hidden>
            <div
              className="eval-progress-fill"
              style={{ transform: `scaleX(${(displayPct / 100).toFixed(4)})` }}
            />
          </div>
        </section>

        {/* 02 Cross-Protocol Comparison (Same Network & Workload) */}
        {showCompare && (
          <AnimatedContent
            active
            trigger="mount"
            distance={36}
            direction="vertical"
            duration={0.68}
            ease="power3.out"
            initialOpacity={0}
          >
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
                  compareUpdating
                    ? "Updating comparison…"
                    : isBaseline
                      ? `Report Baseline · ${latencyMs}ms · N=${nodeCount} · ${txLambda} tx/s`
                      : `Custom Sandbox · ${latencyMs}ms · N=${nodeCount} · ${txLambda} tx/s`
                }
              />

              {/* Shared Environment Controls — interactive live sandbox */}
              <div className="eval-env-bar" data-tour="eval-env">
                <div className="eval-env-controls">
                  <TermSelect
                    label="Latency"
                    options={LATENCY_OPTIONS}
                    value={latencyMs}
                    onChange={(v) => handleEnvChange(v, nodeCount, txLambda)}
                  />
                  <TermSelect
                    label="Nodes"
                    options={NODE_OPTIONS}
                    value={nodeCount}
                    onChange={(v) => handleEnvChange(latencyMs, v, txLambda)}
                  />
                  <TermSelect
                    label="Tx Rate"
                    options={TX_OPTIONS}
                    value={txLambda}
                    onChange={(v) => handleEnvChange(latencyMs, nodeCount, v)}
                  />
                </div>
                <div className="eval-env-actions">
                  <span className={`eval-mode-badge mono ${isBaseline ? "" : "is-custom"}`}>
                    {compareUpdating ? "Updating…" : isBaseline ? "Report Baseline" : "Custom vs Baseline"}
                  </span>
                  <TermButton variant="ghost" onClick={resetBaseline} disabled={isBaseline}>
                    ↺ Reset Baseline
                  </TermButton>
                </div>
              </div>

              {/* 3 Protocol KPI Summary Cards */}
              <div className="eval-kpi-grid">
                {compareCards.map(({ row, accent, tag }) => (
                  <div key={tag} className={`eval-kpi-card accent-${accent}`}>
                    <div className="eval-kpi-top">
                      <strong className="eval-kpi-name">
                        {row?.protocol ?? (accent === "red" ? "PoW" : accent === "green" ? "PoS" : "PBFT")}
                      </strong>
                      <span className="eval-kpi-tag mono">{tag}</span>
                    </div>
                    <dl className="eval-kpi-metrics mono">
                      <div>
                        <dt>Finality</dt>
                        <dd>
                          <NumberPopIn value={row ? `${row.avgFinalityMs}ms` : "—"} />
                        </dd>
                      </div>
                      <div>
                        <dt>TPS</dt>
                        <dd>
                          <NumberPopIn value={row ? row.avgTps.toFixed(1) : "—"} />
                        </dd>
                      </div>
                      <div>
                        <dt>Msgs / Blk</dt>
                        <dd>
                          <NumberPopIn value={row ? row.avgMsgsPerBlock.toFixed(0) : "—"} />
                        </dd>
                      </div>
                      <div>
                        <dt>SHA-256 Hashes</dt>
                        <dd>
                          <NumberPopIn value={row ? row.avgHashes.toLocaleString("en-US") : "—"} />
                        </dd>
                      </div>
                    </dl>
                  </div>
                ))}
              </div>

              {/* 2×2 Comparative SVG Bar Charts or clean Standby state */}
              {compareRows.length === 3 ? (
                <>
                  <div className="eval-charts-2x2">
                    <CompareBarCard
                      title="Finality Latency"
                      unit="ms · lower is faster"
                      lowerIsBetter
                      items={compareRows.map((r) => ({
                        protocol: r.protocol,
                        value: r.avgFinalityMs,
                        label: `${r.avgFinalityMs}ms`,
                        delta: !isBaseline
                          ? formatDelta(r.avgFinalityMs, baselineMap.get(r.protocol)?.avgFinalityMs)
                          : null,
                        accent: r.protocol === "PoW" ? "red" : r.protocol === "PoS" ? "green" : "cyan",
                      }))}
                    />
                    <CompareBarCard
                      title="Message Overhead"
                      unit="msgs / block · lower is leaner"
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
                      title="Hash Work / Energy Proxy"
                      unit="SHA-256 hashes · lower is greener"
                      lowerIsBetter
                      items={compareRows.map((r) => ({
                        protocol: r.protocol,
                        value: r.avgHashes,
                        label: r.avgHashes.toLocaleString("en-US"),
                        accent: r.protocol === "PoW" ? "red" : r.protocol === "PoS" ? "green" : "cyan",
                      }))}
                    />
                    <CompareBarCard
                      title="Competing Forks"
                      unit="avg forks / run"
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
                      : "Standby · Click Run Suite in 01 Controls or adjust Latency / Nodes / Tx Rate above."}
                  </span>
                </div>
              )}
            </section>
          </AnimatedContent>
        )}

        {/* 03 PoW Deep-Dive Sweep */}
        {showPow && (
          <AnimatedContent
            active
            trigger="mount"
            distance={36}
            direction="vertical"
            duration={0.68}
            ease="power3.out"
            initialOpacity={0}
            delay={0.08}
          >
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
                  hasSweeps
                    ? `7 scenarios · ${completedSeeds} seeds`
                    : running
                      ? "Running PoW sweep…"
                      : "Standby · 25 / 40 / 51 / 67% & 120ms latency"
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
                    {running
                      ? "Running deterministic SHA-256 PoW sweep…"
                      : "Standby · 51% double-spend curve (25 / 40 / 51 / 67%) & latency fork amplification."}
                  </span>
                </div>
              )}
            </section>
          </AnimatedContent>
        )}

        {/* 04 PoS Deep-Dive Sweep */}
        {showPos && (
          <AnimatedContent
            active
            trigger="mount"
            distance={36}
            direction="vertical"
            duration={0.68}
            ease="power3.out"
            initialOpacity={0}
            delay={0.14}
          >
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
                  hasSweeps
                    ? `6 scenarios · ${completedSeeds} seeds`
                    : running
                      ? "Running PoS sweep…"
                      : "Standby · 1/3 offline cliff & slashing"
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
                    {running
                      ? "Running Casper-lite PoS sweep…"
                      : "Standby · 25% vs 50% offline liveness cliff & slashing vs nothing-at-stake."}
                  </span>
                </div>
              )}
            </section>
          </AnimatedContent>
        )}

        {/* 05 PBFT Deep-Dive Sweep */}
        {showPbft && (
          <AnimatedContent
            active
            trigger="mount"
            distance={36}
            direction="vertical"
            duration={0.68}
            ease="power3.out"
            initialOpacity={0}
            delay={0.2}
          >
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
                  hasSweeps
                    ? `7 scenarios · ${completedSeeds} seeds`
                    : running
                      ? "Running PBFT sweep…"
                      : "Standby · N = 4..13 scaling & fault recovery"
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
                    {running
                      ? "Running PBFT scaling & fault sweep…"
                      : "Standby · O(N²) message scaling (N = 4, 7, 10, 13) & N ≥ 3f+1 fault matrix."}
                  </span>
                </div>
              )}
            </section>
          </AnimatedContent>
        )}

        {/* 06 Reproducibility & Raw CSV Data (collapsible drawer matching PowLab DevDrawer) */}
        <details className="panel dev eval-dev">
          <summary>
            06 · Reproducibility &amp; Raw CSV Data (CLI parity ·{" "}
            {lastElapsedMs !== null ? `${(lastElapsedMs / 1000).toFixed(2)}s last run` : "standby"})
          </summary>

          <div className="eval-repro-bar">
            <div className="eval-repro-cmd mono">
              <span className="muted">CLI Parity:</span> <code>{cliCmd}</code>
            </div>
            <div className="eval-repro-actions">
              <TermButton variant="ghost" onClick={() => copyText("cli", cliCmd)}>
                {copiedKey === "cli" ? "Copied ✓" : "Copy CLI"}
              </TermButton>
              <TermButton variant="ghost" onClick={() => copyText("csv", activeCsv)} disabled={!activeCsv}>
                {copiedKey === "csv" ? "Copied ✓" : "Copy CSV"}
              </TermButton>
              <TermButton onClick={exportCurrentCsv} disabled={!activeCsv}>
                ↓ Download {rawTab}.csv
              </TermButton>
            </div>
          </div>

          <div className="eval-repro-seeds mono">
            <span>Seed ranges ({completedSeeds || seeds} seeds):</span>
            <span>Compare 4000–{4000 + (completedSeeds || seeds) - 1}</span>
            <span>PoW 1000–{1000 + (completedSeeds || seeds) - 1}</span>
            <span>PoS 2000–{2000 + (completedSeeds || seeds) - 1}</span>
            <span>PBFT 3000–{3000 + (completedSeeds || seeds) - 1}</span>
          </div>

          <div className="eval-raw-tabs">
            <TermSelect label="Dataset" options={RAW_TABS} value={rawTab} onChange={setRawTab} />
          </div>

          <pre className="log">{activeCsv || "Run Suite to generate deterministic CSV rows."}</pre>
        </details>

        <footer className="colophon">
          <span>ConsensusLab · Cross-Protocol Evaluation</span>
          <span>Deterministic Web Worker engine · Bit-identical to CLI CSV output</span>
        </footer>
      </div>

      {/* Unified Spotlight OnboardingTour matching PowLab 1:1 */}
      <OnboardingTour open={tourOpen} onFinish={finishTour} steps={EVAL_TOUR_STEPS} />
    </>
  );
}
