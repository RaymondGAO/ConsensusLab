/**
 * ConsensusLab — Interactive Cross-Protocol Evaluation Lab (04):
 *
 *   [ Header: ConsensusLab · Module Switcher · Live Run Readouts · Theme ]
 *   [ 01 Controls: Run / Stop · Export CSV · Seeds (3/10/20/50) · View   ]
 *   [ 02 Cross-Protocol Comparison: Shared Env Bar + KPIs + 2×2 Charts   ]
 *   [ 03 PoW Sweep · 51% Double-Spend (25/40/51/67%) & Latency Forks     ]
 *   [ 04 PoS Sweep · 1/3 Offline Liveness Cliff & Slashing Trade-Off     ]
 *   [ 05 PBFT Sweep · O(N²) Scaling Curve & N ≥ 3f+1 Fault Matrix        ]
 *   [ 06 Reproducibility & Raw CSV Data (collapsible)                    ]
 *
 * Executes all deterministic simulations inside a dedicated Web Worker so UI
 * transitions stay 60fps even at 50 seeds, producing CSVs bit-identical to
 * `pnpm bench -- --seeds N`.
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
import { ShapeGrid } from "./components/ShapeGrid";
import { StreamingText } from "./components/StreamingText";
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

const GUIDE_BODY =
  "Every metric on this page is computed live by the same deterministic TypeScript kernel behind PoW, Casper-lite PoS, and PBFT. Tune shared network conditions (Latency, Nodes, Tx Rate) to test cross-protocol trade-offs in real time, or raise Seeds to smooth Monte Carlo variance before exporting report-ready CSVs.";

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
  const [progressPct, setProgressPct] = useState(0);
  const [progressLabel, setProgressLabel] = useState("Ready");
  const [lastElapsedMs, setLastElapsedMs] = useState<number | null>(null);
  const [completedSeeds, setCompletedSeeds] = useState<number>(0);

  const [rawTab, setRawTab] = useState<RawTab>("compare");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [guideExiting, setGuideExiting] = useState(false);
  const [guideInstant, setGuideInstant] = useState(false);
  const [guideDone, setGuideDone] = useState(false);

  const [showMiniBar, setShowMiniBar] = useState(false);
  const controlsRef = useRef<HTMLElement>(null);
  const workerRef = useRef<Worker | null>(null);
  const runIdRef = useRef(0);

  const isBaseline =
    latencyMs === COMPARE_BASELINE.latencyMs &&
    nodeCount === COMPARE_BASELINE.nodeCount &&
    txLambda === COMPARE_BASELINE.txLambda;

  const stopWorker = useCallback(() => {
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
    setRunning(false);
    setCompareUpdating(false);
    setProgressLabel("Stopped");
  }, []);

  const launchWorker = useCallback(
    (mode: "full" | "compare-only", nSeeds: number, opts: CompareOptions) => {
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
      const nextRunId = ++runIdRef.current;
      const runIsBaseline =
        (opts.latencyMs ?? COMPARE_BASELINE.latencyMs) === COMPARE_BASELINE.latencyMs &&
        (opts.nodeCount ?? COMPARE_BASELINE.nodeCount) === COMPARE_BASELINE.nodeCount &&
        (opts.txLambda ?? COMPARE_BASELINE.txLambda) === COMPARE_BASELINE.txLambda;

      setRunning(true);
      if (mode === "compare-only") setCompareUpdating(true);
      setProgressPct(4);
      setProgressLabel(
        mode === "compare-only"
          ? `Running custom comparison (${nSeeds} seeds)…`
          : `Starting ${nSeeds}-seed benchmark suite…`,
      );

      const worker = new Worker(new URL("./eval/benchWorker.ts", import.meta.url), {
        type: "module",
      });
      workerRef.current = worker;

      worker.onmessage = (e: MessageEvent<BenchWorkerMessage>) => {
        const msg = e.data;
        if (msg.runId !== runIdRef.current) return;

        if (msg.type === "progress") {
          setProgressPct(msg.pct);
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
          setProgressPct(100);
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
        }
      };

      worker.onerror = () => {
        if (runIdRef.current === nextRunId) {
          setRunning(false);
          setCompareUpdating(false);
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

  // Initial fast 3-seed run on mount so the Evaluation Lab opens with real live data immediately.
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
    launchWorker("full", 3, {
      latencyMs: COMPARE_BASELINE.latencyMs,
      nodeCount: COMPARE_BASELINE.nodeCount,
      txLambda: COMPARE_BASELINE.txLambda,
    });
    return () => {
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
    };
  }, [launchWorker]);

  // Show floating MiniBar when 01 Controls scrolls out of view (matching PowLab).
  useEffect(() => {
    const el = controlsRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([entry]) => setShowMiniBar(!entry.isIntersecting),
      { threshold: 0.05 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const handleSeedsChange = (nextSeeds: number) => {
    setSeeds(nextSeeds);
    launchWorker("full", nextSeeds, { latencyMs, nodeCount, txLambda });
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

  const closeGuide = useCallback(() => {
    setGuideExiting(true);
    window.setTimeout(() => {
      setGuideOpen(false);
      setGuideExiting(false);
      setGuideInstant(false);
      setGuideDone(false);
    }, 180);
  }, []);

  useEffect(() => {
    if (!guideOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeGuide();
      } else if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        if (!guideDone && !guideInstant) {
          setGuideInstant(true);
          setGuideDone(true);
        } else {
          closeGuide();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [guideOpen, guideDone, guideInstant, closeGuide]);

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
        className={`mini-bar ${showMiniBar ? "visible" : ""}`}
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
          {running ? `${progressPct}%` : `${seeds} seeds`}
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
              <TermButton
                variant="ghost"
                onClick={() => {
                  setGuideInstant(false);
                  setGuideDone(false);
                  setGuideOpen(true);
                }}
              >
                ? Guide
              </TermButton>
              <TermButton variant="ghost" onClick={onToggleTheme}>
                {theme === "light" ? "◐ Dark" : "◑ Light"}
              </TermButton>
            </div>
          </div>
        </header>

        {/* 01 Benchmark Controls */}
        <section ref={controlsRef} className="panel controls eval-controls" aria-labelledby="eval-ctrl-title">
          <SectionHead
            n="01"
            title="Benchmark Controls"
            id="eval-ctrl-title"
            meta={running ? `${progressLabel} (${progressPct}%)` : progressLabel}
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

          <div className={`eval-progress-track ${running ? "is-active" : ""}`} aria-hidden>
            <div className="eval-progress-fill" style={{ width: `${progressPct}%` }} />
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
              <div className="eval-env-bar">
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
                      <strong className="eval-kpi-name">{row?.protocol ?? "—"}</strong>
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

              {/* 2×2 Comparative SVG Bar Charts */}
              {compareRows.length === 3 && (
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
              )}

              {compareRows.length === 3 && <CompareSummaryTable rows={compareRows} />}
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
            <section className="panel eval-section accent-top-red" aria-labelledby="eval-pow-title">
              <SectionHead
                n="03"
                title="PoW · 51% Double-Spend & Latency Forks"
                id="eval-pow-title"
                meta={hasSweeps ? `7 scenarios · ${completedSeeds} seeds` : "Running PoW sweep…"}
              />
              {powRows.length > 0 ? (
                <div className="eval-charts-2col">
                  <PowAttackChart rows={powRows} />
                  <PowLatencyChart rows={powRows} />
                </div>
              ) : (
                <p className="eval-loading mono">Computing deterministic SHA-256 PoW benchmarks…</p>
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
            <section className="panel eval-section accent-top-green" aria-labelledby="eval-pos-title">
              <SectionHead
                n="04"
                title="PoS · 1/3 Liveness Cliff & Slashing"
                id="eval-pos-title"
                meta={hasSweeps ? `6 scenarios · ${completedSeeds} seeds` : "Running PoS sweep…"}
              />
              {posRows.length > 0 ? (
                <div className="eval-charts-2col">
                  <PosLivenessChart rows={posRows} />
                  <PosSlashingChart rows={posRows} />
                </div>
              ) : (
                <p className="eval-loading mono">Computing Casper-lite PoS benchmarks…</p>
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
            <section className="panel eval-section accent-top-cyan" aria-labelledby="eval-pbft-title">
              <SectionHead
                n="05"
                title="PBFT · O(N²) Scaling & 3f+1 Bound"
                id="eval-pbft-title"
                meta={hasSweeps ? `7 scenarios · ${completedSeeds} seeds` : "Running PBFT sweep…"}
              />
              {pbftRows.length > 0 ? (
                <div className="eval-charts-2col">
                  <PbftScalingChart rows={pbftRows} />
                  <PbftFaultMatrix rows={pbftRows} />
                </div>
              ) : (
                <p className="eval-loading mono">Computing PBFT scaling &amp; fault benchmarks…</p>
              )}
            </section>
          </AnimatedContent>
        )}

        {/* 06 Reproducibility & Raw CSV Data (collapsible drawer matching PowLab DevDrawer) */}
        <details className="panel dev eval-dev">
          <summary>
            06 · Reproducibility &amp; Raw CSV Data (CLI parity ·{" "}
            {lastElapsedMs !== null ? `${(lastElapsedMs / 1000).toFixed(2)}s last run` : "pending"})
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

          <pre className="log">{activeCsv || "No rows computed yet."}</pre>
        </details>

        <footer className="colophon">
          <span>ConsensusLab · Cross-Protocol Evaluation</span>
          <span>Deterministic Web Worker engine · Bit-identical to CLI CSV output</span>
        </footer>
      </div>

      {/* Unified Sharp Modern Tech Guide Modal (StreamingText + 52px rising cardEnter + 180ms Skip) */}
      {guideOpen && (
        <div
          className={`reversal-overlay ${guideExiting ? "is-exiting" : ""}`}
          role="dialog"
          aria-modal="true"
          aria-labelledby="eval-guide-title"
          onClick={closeGuide}
        >
          <div className="reversal-backdrop" aria-hidden />
          <article
            className="reversal-card eval-guide-card"
            onClick={(e) => {
              e.stopPropagation();
              if (!guideDone && !guideInstant) {
                setGuideInstant(true);
                setGuideDone(true);
              }
            }}
          >
            <div className="tour-card-top">
              <span className="tour-section mono">04 · EVALUATION METHODOLOGY</span>
              <button
                type="button"
                className="tour-skip"
                onClick={(e) => {
                  e.stopPropagation();
                  closeGuide();
                }}
                aria-label="Close guide"
              >
                ×
              </button>
            </div>
            <h2 id="eval-guide-title" className="eval-guide-title">
              Deterministic Cross-Protocol Evaluation
            </h2>
            <p className="reversal-card-body">
              <StreamingText
                text={GUIDE_BODY}
                active={guideOpen && !guideExiting}
                delayMs={120}
                gapMs={36}
                instant={guideInstant}
                onComplete={() => setGuideDone(true)}
              />
            </p>
            <div className="reversal-card-foot">
              <span className="tour-hint mono">
                {guideDone || guideInstant ? "Press Esc or click outside to close" : "Click card to reveal all"}
              </span>
              <TermButton variant="primary" onClick={closeGuide}>
                Got It
              </TermButton>
            </div>
          </article>
        </div>
      )}
    </>
  );
}
