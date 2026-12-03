/** Preview pages for the future PoS and PBFT interactive labs. */
import { PortalHeroScene } from "../three/PortalHeroScene";
import { LabHeader } from "../components/LabHeader";
import type { RouteId } from "../navigation";
import { SectionHead, TermButton } from "../components/Term";

interface Props {
  moduleId: "pos" | "pbft";
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onNavigate: (route: RouteId) => void;
}

const META: Record<
  "pos" | "pbft",
  {
    n: string;
    title: string;
    status: string;
    lede: string;
    highlights: { label: string; detail: string }[];
  }
> = {
  pos: {
    n: "02",
    title: "Proof of Stake (Casper-lite FFG)",
    status: "Preview · Interactive lab coming soon",
    lede: "Stake-weighted proposer selection, epoch checkpoint justification & finalization at 2/3 supermajority, nothing-at-stake tracking, and automatic slashing on equivocation.",
    highlights: [
      { label: "Finality Rule", detail: "2 consecutive justified epochs (≥ 2/3 active stake)" },
      { label: "Liveness Threshold", detail: "Cannot finalize without a 2/3 stake quorum" },
      { label: "Adversarial Scenario", detail: "One-click equivocation & slashing burn vs. slashing disabled" },
    ],
  },
  pbft: {
    n: "03",
    title: "PBFT (3-Phase Byzantine Agreement)",
    status: "Preview · Interactive lab coming soon",
    lede: "Deterministic finality on commit across Pre-Prepare, Prepare, and Commit phases with O(N²) all-to-all message tracking and automatic leader view changes.",
    highlights: [
      { label: "Safety & Quorum", detail: "2f + 1 matching prepares/commits under N ≥ 3f + 1" },
      { label: "Fault Recovery", detail: "View-change escalation on crashed, silent, or equivocating primary" },
      { label: "Scaling Trade-off", detail: "Quadratic O(N²) message growth as replica count N increases" },
    ],
  },
};

export function PlaceholderLab({ moduleId, theme, onToggleTheme, onNavigate }: Props) {
  const info = META[moduleId];

  return (
    <div className="app placeholder-app">
      <LabHeader route={moduleId} theme={theme} onNavigate={onNavigate} onToggleTheme={onToggleTheme} />

      <section className="panel placeholder-hero">
        <SectionHead n={info.n} title={info.title} meta={info.status} />
        <div className="placeholder-grid">
          <div className="placeholder-copy">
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

          <div className={`placeholder-visual is-${moduleId}`} aria-hidden>
            <PortalHeroScene mode={moduleId} />
          </div>
        </div>
      </section>

      <footer className="colophon">
        <span>ConsensusLab</span>
        <span>Interactive lab coming soon · Explore results in Eval</span>
      </footer>
    </div>
  );
}
