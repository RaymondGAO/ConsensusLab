/**
 * ConsensusLab — Proof-of-Stake (Casper-lite) interactive lab.
 *
 *   [ Header: ConsensusLab · Module Switcher · Slot / Epoch / Final · Tour · Theme ]
 *   [ 01 Controls (single compact toolbar)                                        ]
 *   [ 02 Slots & Checkpoints (2D canvas) ] [ 03 Scenarios                         ]
 *   [ 04 Validators & Stake (full-width strip + 2/3 vote meter)                   ]
 *   [ 05 Checkpoints (narrow) ] [ 06 Event Log (wide)                             ]
 *   [ Developer View (collapsible)                                                ]
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { MinerBurstLayer, type ScreenRect } from "./canvas/MinerBurstLayer";
import { PosChainCanvas } from "./canvas/PosChainCanvas";
import { minerMark } from "./colors";
import { LabEntrance } from "./components/LabEntrance";
import { LabHeader } from "./components/LabHeader";
import { MagneticSlider } from "./components/MagneticSlider";
import { NumberPopIn } from "./components/NumberPopIn";
import { OnboardingTour, type TourStep } from "./components/OnboardingTour";
import { SectionHead, TermButton, TermToggle } from "./components/Term";
import type { RouteId } from "./navigation";
import { PosCheckpoints, PosValidators } from "./panels/PosPanels";
import { CHEATER_ID, PosScenarios, type ScenarioId } from "./panels/PosScenarios";
import { DevDrawer, StoryFeed } from "./panels/SidePanels";
import { makePosConfig, POS_LAB_TX_RATE, PosSimController } from "./sim/posController";
import { useSimulation } from "./sim/useSimulation";

const TX_RATE = POS_LAB_TX_RATE;

const SPEED_STOPS = [
  { value: 0.5, label: "0.5" },
  { value: 1, label: "1.0" },
  { value: 2, label: "2.0" },
];

export const POS_TOUR_STEPS: TourStep[] = [
  {
    id: "welcome",
    section: "Welcome",
    title: "Proof-of-Stake Lab",
    accent: "green",
    body: "A blockchain is a shared notebook of payments. Here nobody races to write the next page. Four validators lock coins as a deposit, a lottery weighted by deposit picks who writes, and everyone votes. Once 2/3 of the stake agrees twice in a row, those pages can never be torn out.",
  },
  {
    id: "controls",
    target: "controls",
    section: "01 · Controls",
    title: "Simulation Controls",
    body: "Play (or Space) runs time; Next advances one slot, one chance to add a block. Slashing decides whether cheaters lose their deposit.",
  },
  {
    id: "chain",
    target: "chain",
    section: "02 · Slots & Checkpoints",
    title: "One Column Per Slot",
    accent: "green",
    body: "Each column is a slot; four slots make an epoch. The first block of each epoch is a checkpoint (⚑). It turns JUSTIFIED at 2/3 of stake, then FINAL when the next epoch is justified. Click a block to inspect it; drag to scroll back.",
  },
  {
    id: "scenarios",
    target: "scenarios",
    section: "03 · Scenarios",
    title: "Two Ways to Cheat",
    accent: "red",
    body: "A: Validator 3 votes twice and is slashed. B: with no penalty, a split network shows why votes need 2/3 and why free double votes are a problem.",
  },
  {
    id: "validators",
    target: "validators",
    section: "04 · Validators & Stake",
    title: "Deposits Are Votes",
    body: "More stake means more turns proposing and more weight when voting. The meter shows how much stake has voted for the pending checkpoint against the 2/3 line.",
  },
  {
    id: "checkpoints",
    target: "checkpoints",
    section: "05 · Checkpoints",
    title: "The Finality Pipeline",
    accent: "green",
    body: "Each epoch's checkpoint moves from Voting to Justified to Finalized. If this list stops moving, finality has stalled.",
  },
  {
    id: "event-log",
    target: "event-log",
    section: "06 · Event Log",
    title: "Event Log",
    body: "Every proposal, vote milestone, split and slashing in plain English. Developer View at the bottom shows the raw counters.",
  },
  {
    id: "ready",
    section: "Ready",
    title: "Run Scenario A",
    accent: "green",
    body: "Time starts paused. Quick sequence:",
    checklist: [
      "Click Play in 01 Controls.",
      "Wait for an epoch to be marked FINAL.",
      "In 03 Scenarios, click ◆ Double-vote.",
      "Watch Validator 3's stake bar burn in 04.",
    ],
  },
];

interface Props {
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onNavigate: (route: RouteId) => void;
  /** Suspend simulation work while another lab is visible. */
  active: boolean;
}

export function PosLab({ theme, onToggleTheme, onNavigate, active }: Props) {
  const [txOn, setTxOn] = useState(true);
  const [scenario, setScenario] = useState<ScenarioId>("slash");
  const [tourOpen, setTourOpen] = useState(false);
  const [showMiniBar, setShowMiniBar] = useState(false);
  const [speedIdx, setSpeedIdx] = useState(1);
  const getValidatorRectRef = useRef<((id: number) => ScreenRect | null) | null>(null);
  const controlsRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLElement>(null);

  const { sim, refresh } = useSimulation(() => new PosSimController(makePosConfig(true)), active);
  const slotsPerSec = SPEED_STOPS[speedIdx].value;

  useEffect(() => {
    sim.speed = (slotsPerSec * sim.slotMs) / 1000;
  }, [sim, slotsPerSec]);

  useEffect(() => {
    if ((!active || tourOpen) && sim.running) {
      sim.running = false;
      refresh();
    }
  }, [active, tourOpen, sim, refresh]);

  useEffect(() => {
    const timer = window.setTimeout(() => setTourOpen(true), 1050);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!active) {
      setShowMiniBar(false);
      return;
    }
    const el = controlsRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => setShowMiniBar(!entry.isIntersecting && window.scrollY > 40), { threshold: 0.05 });
    io.observe(el);
    return () => io.disconnect();
  }, [active]);

  const finishTour = useCallback(() => {
    setTourOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
    refresh();
  }, [refresh]);

  const openTour = () => {
    sim.running = false;
    window.scrollTo({ top: 0, behavior: "smooth" });
    setTourOpen(true);
    refresh();
  };

  const togglePlay = useCallback(() => {
    const starting = !sim.running;
    sim.running = starting;
    refresh();
    if (starting && stageRef.current) {
      const top = window.scrollY + stageRef.current.getBoundingClientRect().top;
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      window.scrollTo({ top: Math.max(0, Math.min(maxScroll, top - 10)), behavior: "smooth" });
    }
  }, [sim, refresh]);

  const nextSlot = () => {
    sim.stepSlot();
    refresh();
  };

  const reset = () => {
    sim.reset(makePosConfig(txOn));
    refresh();
  };

  // Space toggles Play/Pause (without scrolling the page).
  useEffect(() => {
    if (!active || tourOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;
      e.preventDefault();
      if (!e.repeat) togglePlay();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [active, tourOpen, togglePlay]);

  const setTx = (on: boolean) => {
    setTxOn(on);
    sim.setTrading(on ? TX_RATE : 0);
    refresh();
  };

  const slot = sim.engine.slot;
  const epoch = sim.engine.epoch;
  const finalized = sim.engine.finalizedCheckpoint(0).epoch;
  const slashingOn = sim.engine.isSlashingEnabled;

  return (
    <>
      <MinerBurstLayer sim={sim} active={active} getMinerRectRef={getValidatorRectRef} />

      <div
        className={`mini-bar ${showMiniBar && !tourOpen ? "visible" : ""}`}
        {...(!(active && showMiniBar && !tourOpen) ? { inert: "", "aria-hidden": true } : {})}
        role="toolbar"
        aria-label="Quick simulation controls"
      >
        <TermButton variant="primary" morphWidth onClick={togglePlay} title="Play / Pause (Space)">
          {sim.running ? "‖ Pause" : "▶ Play"}
        </TermButton>
        <TermButton onClick={nextSlot}>▸| Next slot</TermButton>
        <TermButton variant="ghost" onClick={reset}>
          ↺ Reset
        </TermButton>
        <span className="mini-divider" aria-hidden />
        <span className="mini-stat mono">
          <NumberPopIn value={`S${slot} · E${epoch}`} />
        </span>
        <TermButton variant="ghost" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>
          ↑ Controls
        </TermButton>
      </div>

      <LabEntrance active={active} className="app pos-app">
        <LabHeader route="pos" theme={theme} onNavigate={onNavigate} onToggleTheme={onToggleTheme} onTour={openTour}>
          <dl className="readout mono">
            <div>
              <dt>Slot</dt>
              <dd>
                <NumberPopIn value={`#${String(slot).padStart(3, "0")}`} />
              </dd>
            </div>
            <div>
              <dt>Epoch</dt>
              <dd>
                <NumberPopIn value={epoch} />
              </dd>
            </div>
            <div>
              <dt>Finalized</dt>
              <dd className="pos-final-readout">
                <NumberPopIn value={`E${finalized}`} />
              </dd>
            </div>
          </dl>
        </LabHeader>

        <section ref={controlsRef} className="panel controls" aria-labelledby="pos-controls-title" data-tour="controls">
          <SectionHead n="01" title="Controls" id="pos-controls-title" meta={<NumberPopIn value={sim.running ? "Running" : "Paused"} />} />
          <div className="controls-bar">
            <div className="control-group" role="toolbar" aria-label="Simulation">
              <TermButton variant="primary" morphWidth onClick={togglePlay} title="Play / Pause (Space)">
                {sim.running ? "‖ Pause" : "▶ Play"}
              </TermButton>
              <TermButton onClick={nextSlot} title="Run one slot: one proposer, one round of votes">
                ▸| Next slot
              </TermButton>
              <TermButton variant="ghost" onClick={reset}>
                ↺ Reset
              </TermButton>
            </div>
            <div className="controls-divider" aria-hidden />
            <div className="controls-settings">
              <MagneticSlider label="Speed" stops={SPEED_STOPS} unit="SLOT/S" valueIndex={speedIdx} onChange={setSpeedIdx} />
              <TermToggle
                label="Slashing"
                checked={slashingOn}
                onChange={(on) => {
                  sim.setSlashing(on);
                  if (on) sim.setNothingAtStake(false);
                  refresh();
                }}
              />
              <TermToggle label="Background Trading" checked={txOn} onChange={setTx} />
            </div>
          </div>
        </section>

        <main ref={stageRef} className="stage">
          <section className="panel col-chain" aria-labelledby="pos-chain-title" data-tour="chain">
            <SectionHead
              n="02"
              title="Slots & Checkpoints"
              id="pos-chain-title"
              meta={`${sim.engine.slotsPerEpoch} slots / epoch · 4 validators${sim.isSplit ? " · Network split" : ""}`}
              metaAlign="left"
            />
            <PosChainCanvas sim={sim} active={active} getValidatorRectRef={getValidatorRectRef} />
          </section>
          <section className="panel col-side guide" aria-labelledby="pos-guide-title" data-tour="scenarios">
            <SectionHead n="03" title="Scenarios" id="pos-guide-title" meta={scenario === "slash" ? "Equivocation" : "Nothing at stake"} />
            <PosScenarios sim={sim} scenario={scenario} onScenario={setScenario} refresh={refresh} />
          </section>
          <PosLegend />
        </main>

        <PosValidators sim={sim} />

        <section className="bottom">
          <PosCheckpoints sim={sim} />
          <StoryFeed sim={sim} emptyText="Press Play to start the first slot." />
        </section>

        <DevDrawer sim={sim} finalityMetric="pos.finality-ms" />

        <footer className="colophon">
          <span>ConsensusLab</span>
          <span>Simulated stake · No real currency</span>
        </footer>
      </LabEntrance>

      <OnboardingTour open={active && tourOpen} onFinish={finishTour} steps={POS_TOUR_STEPS} />
    </>
  );
}

function PosLegend() {
  return (
    <ul className="legend" aria-label="How to read the timeline">
      {[0, 1, 2, 3].map((id) => (
        <li key={id} className={id === CHEATER_ID ? "red" : ""}>
          <span className={`mk m${id}`}>{minerMark(id)}</span> V{id}
          {id === CHEATER_ID ? " Scenario A cheater" : ""}
        </li>
      ))}
      <li>⚑ Checkpoint</li>
      <li>
        <span className="sw thick" /> Justified (2/3 voted)
      </li>
      <li>
        <span className="sw solid" /> Finalized
      </li>
      <li>
        <span className="sw hollow" /> Missed slot / fork
      </li>
      <li className="red">
        <span className="sw dashed-red" /> Slashed proposer
      </li>
      <li className="muted">Click any block to inspect it</li>
    </ul>
  );
}
