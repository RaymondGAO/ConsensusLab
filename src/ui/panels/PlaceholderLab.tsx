/**
 * Clean macOS Graphite preview / placeholder view for modules whose engine is
 * already implemented (PoS, PBFT, Cross-Protocol Evaluation) while the
 * interactive UI is being built or integrated by the team.
 */
import type { RouteId } from "../Portal";
import { ScrambledText } from "../components/ScrambledText";
import { SectionHead, TermButton, TermSelect } from "../components/Term";
import { PortalHeroScene, type PortalMode } from "../three/PortalHeroScene";

interface Props {
  moduleId: "pos" | "pbft" | "eval";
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

const META: Record<
  "pos" | "pbft" | "eval",
  {
    n: string;
    title: string;
    status: string;
    enginePath: string;
    lede: string;
    highlights: { label: string; detail: string }[];
  }
> = {
  pos: {
    n: "02",
    title: "Proof of Stake (Casper-lite FFG)",
    status: "Engine Verified · Partner UI In Progress",
    enginePath: "src/engine/protocols/pos.ts",
    lede: "Stake-weighted proposer selection, epoch checkpoint justification & finalization at 2/3 supermajority, nothing-at-stake tracking, and automatic slashing on equivocation.",
    highlights: [
      { label: "Finality Rule", detail: "2 consecutive justified epochs (≥ 2/3 active stake)" },
      { label: "Liveness Threshold", detail: "Stalls safely when ≥ 1/3 stake goes offline or partitions" },
      { label: "Adversarial Scenario", detail: "One-click equivocation & slashing burn vs. slashing disabled" },
    ],
  },
  pbft: {
    n: "03",
    title: "PBFT (3-Phase Byzantine Agreement)",
    status: "Engine Verified · Partner UI In Progress",
    enginePath: "src/engine/protocols/pbft.ts",
    lede: "Deterministic single-round finality across Pre-Prepare, Prepare, and Commit phases with O(N²) all-to-all message tracking and automatic leader view changes.",
    highlights: [
      { label: "Safety & Quorum", detail: "2f + 1 matching prepares/commits under N ≥ 3f + 1" },
      { label: "Fault Recovery", detail: "View-change escalation on crashed, silent, or equivocating primary" },
      { label: "Scaling Trade-off", detail: "Quadratic O(N²) message growth as replica count N increases" },
    ],
  },
  eval: {
    n: "04",
    title: "Cross-Protocol Evaluation",
    status: "Benchmark Engine Ready · UI Preview",
    enginePath: "src/engine/benchmarks.ts",
    lede: "Longitudinal and cross-protocol comparison across PoW, PoS, and PBFT using shared deterministic seeds, measuring finality latency, message overhead, energy proxy, and attack thresholds.",
    highlights: [
      { label: "PoW Sweep", detail: "51% double-spend success curve & network-latency fork rate" },
      { label: "PoS Sweep", detail: "1/3 offline liveness cliff & equivocation slashing impact" },
      { label: "PBFT Sweep", detail: "O(N²) message complexity curve & 3f+1 fault ceiling" },
    ],
  },
};

export function PlaceholderLab({ moduleId, theme, onToggleTheme, onNavigate }: Props) {
  const info = META[moduleId];
  const sceneMode: PortalMode = moduleId;

  return (
    <div className="app placeholder-app">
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
          <p>{info.title}</p>
        </div>
        <div className="mast-meta">
          <TermSelect
            label="Module"
            options={NAV_OPTIONS}
            value={moduleId}
            onChange={onNavigate}
          />
          <div className="mast-actions">
            <TermButton variant="ghost" onClick={() => onNavigate("portal")}>
              ← Portal
            </TermButton>
            <TermButton variant="ghost" onClick={onToggleTheme}>
              {theme === "light" ? "◐ Dark" : "◑ Light"}
            </TermButton>
          </div>
        </div>
      </header>

      <section className="panel placeholder-hero">
        <SectionHead n={info.n} title={info.title} meta={info.status} />
        <div className="placeholder-grid">
          <div className="placeholder-copy">
            <span className="placeholder-engine mono">
              <ScrambledText intro duration={700}>
                {`ENGINE READY · ${info.enginePath}`}
              </ScrambledText>
            </span>
            <p className="placeholder-lede">{info.lede}</p>
            <dl className="placeholder-specs">
              {info.highlights.map((h) => (
                <div key={h.label}>
                  <dt>{h.label}</dt>
                  <dd>{h.detail}</dd>
                </div>
              ))}
            </dl>
            <div className="placeholder-actions">
              <TermButton variant="primary" onClick={() => onNavigate("pow")}>
                Explore Live PoW Lab →
              </TermButton>
              <TermButton onClick={() => onNavigate("portal")}>
                ← Return to Portal
              </TermButton>
            </div>
          </div>

          <div className="placeholder-visual" aria-hidden>
            <PortalHeroScene mode={sceneMode} />
          </div>
        </div>
      </section>

      <footer className="colophon">
        <span>ConsensusLab — CSCI2730</span>
        <span>Ready for UI integration · Shared deterministic engine verified</span>
      </footer>
    </div>
  );
}
