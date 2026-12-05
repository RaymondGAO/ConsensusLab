/**
 * Custom Sharp Modern Tech SVG chart & matrix primitives for the Evaluation Lab.
 * Zero external charting libraries — pure geometric SVG with square corners (0px),
 * CSS-variable Light/Dark theme reactivity, IBM Plex Mono tabular numerals (>= 12.5px),
 * subtle area fills, hover crosshairs, and zero filler copy.
 */
import { useMemo, useState, type ReactNode } from "react";
import type {
  CompareSummaryRow,
  PbftBenchRow,
  PosBenchRow,
  PowBenchRow,
} from "../../engine/benchmarks";

function avg<T>(items: readonly T[], fn: (x: T) => number): number {
  if (items.length === 0) return 0;
  return items.reduce((s, x) => s + fn(x), 0) / items.length;
}

function fmtInt(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

function Tip({
  tip,
  align = "left",
  up = false,
  className = "",
  children,
}: {
  tip: string;
  align?: "left" | "center" | "right";
  up?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const alignCls = align === "left" ? "t-tip-left" : align === "right" ? "t-tip-right" : "";
  const dirCls = up ? "t-tip-up" : "";
  return (
    <span
      className={`t-tip-host t-tip-label ${alignCls} ${dirCls} ${className}`.replace(/\s+/g, " ").trim()}
      data-tip={tip}
      tabIndex={0}
    >
      {children}
    </span>
  );
}

// ------------------------------------------------------------------ 1. Cross-Protocol Horizontal Bar Card

export interface CompareBarItem {
  protocol: "PoW" | "PoS" | "PBFT";
  value: number;
  label: string;
  delta?: string | null;
  accent: "red" | "green" | "cyan";
}

export function CompareBarCard({
  title,
  titleTip,
  unit,
  items,
  lowerIsBetter = true,
}: {
  title: string;
  titleTip?: string;
  unit: string;
  items: readonly CompareBarItem[];
  lowerIsBetter?: boolean;
}) {
  const maxVal = Math.max(1, ...items.map((d) => d.value));
  const ranked = items.filter((d) => d.label !== "N/A");
  const bestVal =
    ranked.length === 0
      ? NaN
      : lowerIsBetter
        ? Math.min(...ranked.map((d) => d.value))
        : Math.max(...ranked.map((d) => d.value));

  return (
    <div className="eval-chart-card">
      <div className="eval-chart-head">
        <h3>{titleTip ? <Tip tip={titleTip} align="left">{title}</Tip> : title}</h3>
        <span className="eval-chart-unit mono">{unit}</span>
      </div>
      <div className="eval-bars">
        {items.map((d) => {
          const pct = d.value <= 0 ? 0 : Math.max(3, (d.value / maxVal) * 100);
          const isBest = d.label !== "N/A" && d.value === bestVal && ranked.some((x) => x.value !== bestVal);
          return (
            <div key={d.protocol} className={`eval-bar-item ${isBest ? "is-best" : ""}`}>
              <span className="eval-bar-proto mono">{d.protocol}</span>
              <div className="eval-bar-track" aria-hidden>
                <div
                  className={`eval-bar-fill is-${d.accent}`}
                  style={{ width: `${pct.toFixed(1)}%` }}
                />
              </div>
              <span className="eval-bar-val mono">
                {d.label}
                {d.delta && <small className="eval-bar-delta">{d.delta}</small>}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ 2. PoW 51% Phase-Transition Curve

export function PowAttackChart({ rows }: { rows: readonly PowBenchRow[] }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const points = useMemo(() => {
    const shares = [25, 40, 51, 67];
    return shares.map((share) => {
      const g = rows.filter((r) => r.scenario === `pow-attack-${share}pct`);
      return {
        share,
        successPct: Math.round(avg(g, (r) => r.doubleSpendSuccess) * 100),
        reorgs: avg(g, (r) => r.reorgs),
        forks: avg(g, (r) => r.forks),
        seeds: g.length,
      };
    });
  }, [rows]);

  const W = 460;
  const H = 224;
  const padL = 52;
  const padR = 24;
  const padT = 30;
  const padB = 36;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xOf = (share: number) => padL + ((share - 20) / 55) * plotW;
  const yOf = (pct: number) => padT + (1 - pct / 100) * plotH;
  const x50 = xOf(50);

  const linePath = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${xOf(p.share).toFixed(1)} ${yOf(p.successPct).toFixed(1)}`)
    .join(" ");
  const areaPath =
    points.length > 0
      ? `${linePath} L ${xOf(points[points.length - 1].share).toFixed(1)} ${(H - padB).toFixed(1)} L ${xOf(points[0].share).toFixed(1)} ${(H - padB).toFixed(1)} Z`
      : "";

  const active = hoverIdx !== null ? points[hoverIdx] : null;

  return (
    <div className="eval-chart-card">
      <div className="eval-chart-head">
        <h3>51% Double-Spend Phase Transition</h3>
        <span className="eval-chart-unit mono">Attacker hash share</span>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} className="eval-svg" role="img" aria-label="PoW 51% double-spend success rate curve">
        {/* Danger zone >= 50% */}
        <rect
          x={x50}
          y={padT}
          width={W - padR - x50}
          height={plotH}
          className="eval-svg-danger-zone"
        />

        {/* Horizontal gridlines */}
        {[0, 25, 50, 75, 100].map((v) => (
          <g key={v}>
            <line x1={padL} y1={yOf(v)} x2={W - padR} y2={yOf(v)} className="eval-svg-grid" />
            <text x={padL - 8} y={yOf(v) + 4} textAnchor="end" className="eval-svg-tick mono">
              {v}%
            </text>
          </g>
        ))}

        {/* 50% theoretical threshold */}
        <line x1={x50} y1={padT} x2={x50} y2={H - padB} className="eval-svg-threshold-red" />
        <text x={x50 + 6} y={padT + 14} className="eval-svg-threshold-label red mono">
          50% threshold
        </text>

        {/* Axes */}
        <line x1={padL} y1={H - padB} x2={W - padR} y2={H - padB} className="eval-svg-axis" />
        <line x1={padL} y1={padT} x2={padL} y2={H - padB} className="eval-svg-axis" />

        {/* Subtle area fill + crisp line */}
        {areaPath && <path d={areaPath} className="eval-svg-area is-red" />}
        <path d={linePath} fill="none" className="eval-svg-line is-red" />

        {/* Active hover crosshair */}
        {active && (
          <line
            x1={xOf(active.share)}
            y1={padT}
            x2={xOf(active.share)}
            y2={H - padB}
            className="eval-svg-crosshair"
          />
        )}

        {/* Data points */}
        {points.map((p, i) => {
          const cx = xOf(p.share);
          const cy = yOf(p.successPct);
          const isHot = hoverIdx === i;
          const sz = isHot ? 10 : 8;
          return (
            <g
              key={p.share}
              className="eval-svg-point"
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
            >
              <rect x={cx - 22} y={padT} width={44} height={plotH} fill="transparent" />
              <rect
                x={cx - sz / 2}
                y={cy - sz / 2}
                width={sz}
                height={sz}
                className={`eval-svg-node is-red ${isHot ? "is-hot" : ""}`}
              />
              <text x={cx} y={H - padB + 20} textAnchor="middle" className="eval-svg-tick mono">
                {p.share}%
              </text>
              <text x={cx} y={cy - 12} textAnchor="middle" className="eval-svg-val mono">
                {p.successPct}%
              </text>
            </g>
          );
        })}
      </svg>

      <div className="eval-inspect-strip mono">
        {active ? (
          <>
            <span>Share: {active.share}%</span>
            <span className={active.share >= 51 ? "red-text" : ""}>Reversal: {active.successPct}%</span>
            <span>Reorgs: {active.reorgs.toFixed(1)}</span>
            <span>Forks: {active.forks.toFixed(1)}</span>
          </>
        ) : (
          <>
            <span>PoW Lab shares: 25 / 40 / 51 / 67%</span>
            <span className="muted">Hover a node to inspect</span>
          </>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ 3. PoW Difficulty & Latency Forks

export function PowLatencyChart({ rows }: { rows: readonly PowBenchRow[] }) {
  const items = useMemo(() => {
    const specs = [
      { id: "pow-honest-8bits", label: "8-bit · 10ms", tag: "Baseline" },
      { id: "pow-honest-10bits", label: "10-bit · 10ms", tag: "4× Harder" },
      { id: "pow-high-latency-8bits", label: "8-bit · 120ms", tag: "High Latency" },
    ];
    return specs.map((s) => {
      const g = rows.filter((r) => r.scenario === s.id);
      return {
        ...s,
        blocks: avg(g, (r) => r.blocks),
        forks: avg(g, (r) => r.forks),
        orphanRate: avg(g, (r) => r.orphanRate),
        hashes: avg(g, (r) => r.hashes),
      };
    });
  }, [rows]);

  const maxForks = Math.max(1, ...items.map((x) => x.forks));

  return (
    <div className="eval-chart-card">
      <div className="eval-chart-head">
        <h3>Difficulty &amp; Latency Fork Amplification</h3>
        <span className="eval-chart-unit mono">
          <Tip tip="Share of mined blocks discarded after losing a fork" align="right">
            Avg forks &amp; orphan %
          </Tip>
        </span>
      </div>

      <div className="eval-bars">
        {items.map((d) => {
          const pct = d.forks <= 0 ? 0 : Math.max(4, (d.forks / maxForks) * 100);
          return (
            <div key={d.id} className="eval-bar-item is-wide-label">
              <span className="eval-bar-proto mono">{d.label}</span>
              <div className="eval-bar-track" aria-hidden>
                <div className="eval-bar-fill is-red" style={{ width: `${pct.toFixed(1)}%` }} />
              </div>
              <span className="eval-bar-val mono">
                {d.forks.toFixed(1)} <small className="muted">({d.orphanRate.toFixed(0)}% orphan)</small>
              </span>
            </div>
          );
        })}
      </div>

      <dl className="eval-mini-stats mono">
        {items.map((d) => (
          <div key={d.id}>
            <dt>{d.tag}</dt>
            <dd>
              {d.blocks.toFixed(1)} blk · {fmtInt(d.hashes)} H
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

// ------------------------------------------------------------------ 4. PoS 1/3 Liveness Cliff

export function PosLivenessChart({ rows }: { rows: readonly PosBenchRow[] }) {
  const items = useMemo(() => {
    const specs = [
      { id: "pos-honest-e4", label: "0% Offline", cliff: false },
      { id: "pos-offline-25pct", label: "25% Offline", cliff: false },
      { id: "pos-offline-50pct", label: "50% Offline", cliff: true },
    ];
    return specs.map((s) => {
      const g = rows.filter((r) => r.scenario === s.id);
      return {
        ...s,
        finalizedEpoch: avg(g, (r) => r.finalizedEpoch),
        finalizedBlocks: avg(g, (r) => r.finalizedBlocks),
      };
    });
  }, [rows]);

  const maxEp = Math.max(1, ...items.map((x) => x.finalizedEpoch));

  return (
    <div className="eval-chart-card">
      <div className="eval-chart-head">
        <h3>1/3 Offline Liveness Cliff</h3>
        <span className="eval-chart-unit mono">
          <Tip
            tip="Checkpoints finalized by two consecutive 2/3 stake supermajorities"
            align="right"
          >
            Finalized epochs
          </Tip>
        </span>
      </div>

      <div className="eval-bars">
        {items.map((d) => {
          const pct = d.finalizedEpoch <= 0 ? 0 : Math.max(6, (d.finalizedEpoch / maxEp) * 100);
          return (
            <div key={d.id} className={`eval-bar-item is-wide-label ${d.cliff ? "is-stalled" : ""}`}>
              <span className="eval-bar-proto mono">{d.label}</span>
              <div className="eval-bar-track" aria-hidden>
                <div
                  className={`eval-bar-fill ${d.cliff ? "is-red" : "is-green"}`}
                  style={{ width: `${pct.toFixed(1)}%` }}
                />
              </div>
              <span className={`eval-bar-val mono ${d.cliff ? "red-text" : ""}`}>
                {d.finalizedEpoch.toFixed(1)} ep{" "}
                <small className="muted">({d.finalizedBlocks.toFixed(1)} blk)</small>
              </span>
            </div>
          );
        })}
      </div>

      <div className="eval-threshold-banner mono">
        <span>
          <Tip tip="Minimum ≥ 2/3 active stake required to finalize checkpoints" align="left" up>
            Quorum
          </Tip>
          : ≥ 2/3 active stake
        </span>
        <span className="red-text">
          ≥ 33.3% offline →{" "}
          <Tip tip="Finality pauses safely rather than finalizing conflicting branches" align="right" up>
            Safe Stall
          </Tip>
        </span>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ 5. PoS Slashing vs Nothing-at-Stake

export function PosSlashingChart({ rows }: { rows: readonly PosBenchRow[] }) {
  const stats = useMemo(() => {
    const slashOn = rows.filter((r) => r.scenario === "pos-equivocate-slash-on");
    const nas = rows.filter((r) => r.scenario === "pos-nothing-at-stake");
    const e2 = rows.filter((r) => r.scenario === "pos-honest-e2");
    const e4 = rows.filter((r) => r.scenario === "pos-honest-e4");
    return {
      slashings: avg(slashOn, (r) => r.slashings),
      stakeBurned: avg(slashOn, (r) => r.stakeBurned),
      slashFinalEp: avg(slashOn, (r) => r.finalizedEpoch),
      nasVotes: avg(nas, (r) => r.nasVotes),
      nasReorgs: avg(nas, (r) => r.reorgs),
      finE2: avg(e2, (r) => r.avgFinalityMs),
      finE4: avg(e4, (r) => r.avgFinalityMs),
    };
  }, [rows]);

  return (
    <div className="eval-chart-card">
      <div className="eval-chart-head">
        <h3>Slashing &amp; Epoch Finality</h3>
        <span className="eval-chart-unit mono">Economic security</span>
      </div>

      <div className="eval-split-boxes">
        <div className="eval-stat-box is-green">
          <span className="eval-box-tag mono">
            <Tip tip="Burns stake and ejects a validator proven to have equivocated" align="left">
              Slashing
            </Tip>{" "}
            ON ·{" "}
            <Tip tip="Double-signing conflicting blocks or votes in the same slot or epoch" align="left">
              Equivocate
            </Tip>
          </span>
          <strong className="mono">{stats.slashings.toFixed(1)} slashed</strong>
          <span className="eval-box-sub mono">
            {stats.stakeBurned.toFixed(1)} burned · {stats.slashFinalEp.toFixed(1)} ep finalized
          </span>
        </div>
        <div className="eval-stat-box is-red">
          <span className="eval-box-tag mono">
            Slashing OFF ·{" "}
            <Tip tip="Without slashing, validators can vote on multiple forks at zero cost" align="right">
              Nothing-at-Stake
            </Tip>
          </span>
          <strong className="mono red-text">{stats.nasVotes.toFixed(1)} multi-branch votes</strong>
          <span className="eval-box-sub mono">
            0 burned · {stats.nasReorgs.toFixed(1)} avg reorgs
          </span>
        </div>
      </div>

      <dl className="eval-mini-stats mono">
        <div>
          <dt>
            <Tip tip="Shorter epochs reach checkpoint finality with lower latency" align="left" up>
              2 slots / epoch
            </Tip>
          </dt>
          <dd>{Math.round(stats.finE2)}ms Finality</dd>
        </div>
        <div>
          <dt>4 slots / epoch</dt>
          <dd>{Math.round(stats.finE4)}ms Finality</dd>
        </div>
      </dl>
    </div>
  );
}

// ------------------------------------------------------------------ 6. PBFT O(N^2) Scaling Curve

export function PbftScalingChart({ rows }: { rows: readonly PbftBenchRow[] }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const points = useMemo(() => {
    const ns = [4, 7, 10, 13];
    const measured = ns.map((n) => {
      const g = rows.filter((r) => r.scenario === `pbft-scale-N${n}`);
      return {
        n,
        f: Math.floor((n - 1) / 3),
        quorum: 2 * Math.floor((n - 1) / 3) + 1,
        msgsPerBlock: avg(g, (r) => r.msgsPerBlock),
        finalityMs: avg(g, (r) => r.avgFinalityMs),
      };
    });
    const baseN4 = measured[0]?.msgsPerBlock || 1;
    return measured.map((p) => ({
      ...p,
      theoretical: baseN4 * Math.pow(p.n / 4, 2),
    }));
  }, [rows]);

  const W = 460;
  const H = 224;
  const padL = 56;
  const padR = 26;
  const padT = 30;
  const padB = 36;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const maxY = Math.max(
    100,
    Math.ceil(Math.max(...points.map((p) => Math.max(p.msgsPerBlock, p.theoretical))) / 50) * 50,
  );
  const xOf = (n: number) => padL + 16 + ((n - 4) / 9) * (plotW - 22);
  const yOf = (v: number) => padT + (1 - v / maxY) * plotH;

  const actualPath = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${xOf(p.n).toFixed(1)} ${yOf(p.msgsPerBlock).toFixed(1)}`)
    .join(" ");
  const areaPath =
    points.length > 0
      ? `${actualPath} L ${xOf(points[points.length - 1].n).toFixed(1)} ${(H - padB).toFixed(1)} L ${xOf(points[0].n).toFixed(1)} ${(H - padB).toFixed(1)} Z`
      : "";
  const theoryPath = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${xOf(p.n).toFixed(1)} ${yOf(p.theoretical).toFixed(1)}`)
    .join(" ");

  const active = hoverIdx !== null ? points[hoverIdx] : null;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(maxY * t));

  return (
    <div className="eval-chart-card">
      <div className="eval-chart-head">
        <h3>
          <Tip
            tip={"Quadratic Message Complexity\nPrepare and commit all-to-all broadcasts scale as N²"}
            align="left"
          >
            O(N²)
          </Tip>{" "}
          All-to-All Message Scaling
        </h3>
        <span className="eval-chart-unit mono">
          <Tip tip={"Messages Per Block\nMean peer-to-peer messages sent per produced block"} align="right">
            Msgs / Blk
          </Tip>
        </span>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} className="eval-svg" role="img" aria-label="PBFT quadratic message complexity curve">
        {ticks.map((v) => (
          <g key={v}>
            <line x1={padL} y1={yOf(v)} x2={W - padR} y2={yOf(v)} className="eval-svg-grid" />
            <text x={padL - 8} y={yOf(v) + 4} textAnchor="end" className="eval-svg-tick mono">
              {v}
            </text>
          </g>
        ))}

        <line x1={padL} y1={H - padB} x2={W - padR} y2={H - padB} className="eval-svg-axis" />
        <line x1={padL} y1={padT} x2={padL} y2={H - padB} className="eval-svg-axis" />

        {/* Subtle Cyan area fill + theoretical O(N^2) dashed guide + measured curve */}
        {areaPath && <path d={areaPath} className="eval-svg-area is-cyan" />}
        <path d={theoryPath} fill="none" className="eval-svg-line-theory" />
        <path d={actualPath} fill="none" className="eval-svg-line is-cyan" />

        <text x={padL + 8} y={padT + 14} className="eval-svg-threshold-label mono">
          --- O(N²) theoretical fit
        </text>

        {active && (
          <line
            x1={xOf(active.n)}
            y1={padT}
            x2={xOf(active.n)}
            y2={H - padB}
            className="eval-svg-crosshair"
          />
        )}

        {points.map((p, i) => {
          const cx = xOf(p.n);
          const cy = yOf(p.msgsPerBlock);
          const isHot = hoverIdx === i;
          const sz = isHot ? 10 : 8;
          return (
            <g
              key={p.n}
              className="eval-svg-point"
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
            >
              <rect x={cx - 22} y={padT} width={44} height={plotH} fill="transparent" />
              <rect
                x={cx - sz / 2}
                y={cy - sz / 2}
                width={sz}
                height={sz}
                className={`eval-svg-node is-cyan ${isHot ? "is-hot" : ""}`}
              />
              <text x={cx} y={H - padB + 20} textAnchor="middle" className="eval-svg-tick mono">
                N={p.n}
              </text>
              <text x={cx} y={cy - 12} textAnchor="middle" className="eval-svg-val mono">
                {p.msgsPerBlock.toFixed(1)}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="eval-inspect-strip mono">
        {active ? (
          <>
            <span>N = {active.n} · f = {active.f} · Q = {active.quorum}</span>
            <span>{active.msgsPerBlock.toFixed(1)} Msgs / Blk</span>
            <span>{Math.round(active.finalityMs)}ms Finality</span>
          </>
        ) : (
          <>
            <span>Measured vs quadratic O(N²) growth</span>
            <span className="muted">Hover a node to inspect</span>
          </>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ 7. PBFT Fault Tolerance Matrix

export function PbftFaultMatrix({ rows }: { rows: readonly PbftBenchRow[] }) {
  const entries = useMemo(() => {
    const specs = [
      { id: "pbft-scale-N4", label: "Normal (0 faulty)", stall: false },
      { id: "pbft-fault-primary-crash", label: "Primary Crash (1 ≤ f)", stall: false },
      { id: "pbft-fault-primary-equivocate", label: "Primary Equivocate (1 ≤ f)", stall: false },
      { id: "pbft-fault-exceed-3f1", label: "2 Crashed (f + 1)", stall: true },
    ];
    return specs.map((s) => {
      const g = rows.filter((r) => r.scenario === s.id);
      return {
        ...s,
        blocks: avg(g, (r) => r.blocks),
        viewChanges: avg(g, (r) => r.viewChanges),
        safetyErr: avg(g, (r) => r.safetyViolation),
      };
    });
  }, [rows]);

  return (
    <div className="eval-chart-card">
      <div className="eval-chart-head">
        <h3>
          <Tip
            tip={"Byzantine Fault Tolerance Bound\nTolerates up to f Byzantine faults among N total replicas"}
            align="left"
          >
            N ≥ 3f + 1
          </Tip>{" "}
          Fault &amp; Safety Matrix · N = 4, f = 1
        </h3>
        <span className={`eval-chart-unit mono ${entries.some((e) => e.safetyErr > 0) ? "red-text" : ""}`}>
          {entries.some((e) => e.safetyErr > 0) ? "Safety violations detected" : "0 safety errors"}
        </span>
      </div>

      <table className="eval-matrix mono">
        <thead>
          <tr>
            <th>Scenario</th>
            <th>Blocks</th>
            <th>
              <Tip
                tip={"View Changes\nLeader rotations triggered after a faulty primary times out"}
                align="center"
              >
                View Chg
              </Tip>
            </th>
            <th>
              <Tip
                tip={"Safety Violations\nConflicting blocks committed at the same height, always 0"}
                align="right"
              >
                Safety Err
              </Tip>
            </th>
            <th>Outcome</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((e) => (
            <tr key={e.id}>
              <td className="eval-matrix-name">{e.label}</td>
              <td>{e.blocks.toFixed(1)}</td>
              <td>{e.viewChanges.toFixed(1)}</td>
              <td className={e.safetyErr > 0 ? "red-text" : "green-text"}>
                {e.safetyErr > 0 && e.safetyErr < 1 ? e.safetyErr.toFixed(2) : e.safetyErr.toFixed(0)}
              </td>
              <td>
                {e.stall ? (
                  <span className="eval-pill is-red">
                    <Tip
                      tip="Halts safely when fewer than 2f + 1 honest replicas remain"
                      align="right"
                      up
                    >
                      Safe Stall
                    </Tip>
                  </span>
                ) : (
                  <span className="eval-pill is-cyan">
                    {e.viewChanges > 0 ? "Recovered" : "Live"}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ------------------------------------------------------------------ 8. Unified Compare Table

export function CompareSummaryTable({ rows }: { rows: readonly CompareSummaryRow[] }) {
  return (
    <div className="eval-table-wrap">
      <table className="eval-table mono">
        <thead>
          <tr>
            <th>Protocol</th>
            <th>Finality Model</th>
            <th>Fault Tolerance</th>
            <th>
              <Tip
                tip={"Transactions Per Second\nMean user transactions confirmed per second"}
                align="center"
              >
                TPS
              </Tip>
            </th>
            <th>
              <Tip
                tip={"Mean time from block creation to protocol finality\nPoW stays probabilistic after 6 confirmations"}
                align="center"
              >
                Finality
              </Tip>
            </th>
            <th>
              <Tip
                tip="Competing blocks mined concurrently at the same height"
                align="center"
              >
                Forks
              </Tip>
            </th>
            <th>
              <Tip
                tip={"Chain Reorganizations\nSwitches to a longer branch that orphan earlier blocks"}
                align="right"
              >
                Reorgs
              </Tip>
            </th>
            <th>
              <Tip
                tip={"Messages Per Block\nMean peer-to-peer messages sent per produced block"}
                align="right"
              >
                Msgs / Blk
              </Tip>
            </th>
            <th>
              <Tip
                tip={"SHA-256 Proof-of-Work Attempts\nHash puzzle tries per run, excluding validation and networking"}
                align="right"
              >
                Mining Hashes
              </Tip>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const accent = r.protocol === "PoW" ? "red" : r.protocol === "PoS" ? "green" : "cyan";
            return (
              <tr key={r.protocol}>
                <td>
                  <span className={`eval-proto-dot is-${accent}`} aria-hidden />
                  <strong>{r.protocol}</strong>
                </td>
                <td className="eval-td-sans">{r.finalityType}</td>
                <td className="eval-td-sans">{r.faultTolerance}</td>
                <td>{r.avgTps.toFixed(2)}</td>
                <td>{r.avgFinalityMs > 0 ? `${r.avgFinalityMs}ms` : "N/A"}</td>
                <td>{r.avgForks.toFixed(1)}</td>
                <td>{r.avgReorgs.toFixed(1)}</td>
                <td>{r.avgMsgsPerBlock.toFixed(1)}</td>
                <td>{fmtInt(r.avgHashes)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
