/**
 * ConsensusLab — Proof-of-Stake (Casper-lite) interactive lab.
 *
 *   [ Header: ConsensusLab · Module Switcher · Slot / Epoch / Final · Tour · Theme ]
 *   [ 01 Controls (single compact toolbar)                                        ]
 *   [ 02 Slots & Checkpoints (3-layer 2D + Three.js) ] [ 03 Scenarios             ]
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
import { SectionHead, TermButton, TermTip, TermToggle } from "./components/Term";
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
  { value: 1.5, label: "1.5" },
];

export const POS_TOUR_STEPS: TourStep[] = [
  {
    id: "welcome",
    section: "Welcome",
    title: "Proof-of-Stake Lab",
    accent: "green",
    body: "Four validators lock stake as a deposit. A stake-weighted lottery picks each slot's proposer, and two consecutive 2/3 supermajorities finalize checkpoints irreversibly.",
  },
  {
    id: "controls",
    target: "pos-controls",
    section: "01 · Controls",
    title: "Simulation Controls",
    body: "Use ▶ Play (or Space) and ▸| Next to step slot by slot. Adjust slot speed, toggle Slashing penalties, or switch Background Trading.",
  },
  {
    id: "chain",
    target: "pos-chain",
    section: "02 · Chain",
    title: "Slots & Checkpoints",
    accent: "green",
    body: "Each column is one slot and four slots form an epoch. The top row follows Validator 0's canonical chain — blocks from other proposers briefly appear below while propagating across the network, or stay below on a competing fork. The first block (⚑) becomes Justified at 2/3 stake, then Finalized once the next epoch is also justified. Click any block to pin and inspect its SHA-256 hash (on-chain data is immutable), and swipe or drag to browse history.",
  },
  {
    id: "scenarios",
    target: "pos-scenarios",
    section: "03 · Scenarios",
    title: "Slashing & Nothing-at-Stake",
    accent: "red",
    body: "A: Validator 3 double-votes and loses half its stake immediately. B: turn off penalties and partition the network into 60% vs 40% — neither side reaches 2/3 (Safe Stall), and after reconnecting, rational validators vote on both forks for free (Nothing-at-Stake), showing why slashing is essential.",
  },
  {
    id: "validators",
    target: "pos-validators",
    section: "04 · Validators & Stake",
    title: "Stake-Weighted Voting",
    body: "More stake grants more block proposals and voting weight. The quorum bar tracks active stake voting on the pending checkpoint against the 2/3 line.",
  },
  {
    id: "checkpoints",
    target: "pos-checkpoints",
    section: "05 · Checkpoints",
    title: "Finality Pipeline",
    accent: "green",
    body: "Tracks each epoch checkpoint from Voting to Justified to Finalized. When active stake drops below 2/3, finality enters a Safe Stall.",
  },
  {
    id: "event-log",
    target: "pos-event-log",
    section: "06 · Event Log",
    title: "Event Log",
    body: "Records proposals, checkpoints, splits, and slashings as a live timeline. Expand Developer View below for raw metrics.",
  },
  {
    id: "ready",
    section: "Ready",
    title: "Run Scenario A",
    accent: "green",
    body: "Simulation starts paused. Quick sequence:",
    checklist: [
      "Click ▶ Play in 01 Controls.",
      "Wait until Epoch 1 is Finalized.",
      "In 03 Scenarios, click ◆ Double-vote and watch Validator 3's stake burn.",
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
  const [suppressMiniBar, setSuppressMiniBar] = useState(false);
  const [speedIdx, setSpeedIdx] = useState(1);
  const getValidatorRectRef = useRef<((id: number) => ScreenRect | null) | null>(null);
  const controlsRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLElement>(null);
  const tourTimerRef = useRef<number | null>(null);

  const cancelPendingTour = useCallback(() => {
    if (tourTimerRef.current !== null) {
      window.clearTimeout(tourTimerRef.current);
      tourTimerRef.current = null;
    }
  }, []);

  const { sim, refresh } = useSimulation(() => new PosSimController(makePosConfig(true)), active);
  const slotsPerSec = SPEED_STOPS[speedIdx].value;

  useEffect(() => {
    sim.speed = (slotsPerSec * sim.slotMs) / 1000;
  }, [sim, slotsPerSec]);

  useEffect(() => {
    if (!active) cancelPendingTour();
    if ((!active || tourOpen) && sim.running) {
      sim.running = false;
      refresh();
    }
  }, [active, tourOpen, sim, refresh, cancelPendingTour]);

  useEffect(() => {
    tourTimerRef.current = window.setTimeout(() => {
      tourTimerRef.current = null;
      setTourOpen(true);
    }, 1050);
    return cancelPendingTour;
  }, [cancelPendingTour]);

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

  const finishTour = useCallback(() => {
    if (window.scrollY > 20) setSuppressMiniBar(true);
    setTourOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
    refresh();
  }, [refresh]);

  const openTour = () => {
    cancelPendingTour();
    sim.running = false;
    window.scrollTo({ top: 0, behavior: "smooth" });
    setTourOpen(true);
    refresh();
  };

  const togglePlay = useCallback(() => {
    cancelPendingTour();
    const starting = !sim.running;
    sim.running = starting;
    if (starting) setSuppressMiniBar(false);
    refresh();
    if (starting && stageRef.current) {
      const top = window.scrollY + stageRef.current.getBoundingClientRect().top;
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      window.scrollTo({ top: Math.max(0, Math.min(maxScroll, top - 10)), behavior: "smooth" });
    }
  }, [sim, refresh, cancelPendingTour]);

  const nextSlot = () => {
    cancelPendingTour();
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
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        tag === "BUTTON" ||
        tag === "A" ||
        tag === "SUMMARY" ||
        target?.isContentEditable ||
        Boolean(target?.closest("[role='button']"))
      ) return;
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
        className={`mini-bar ${showMiniBar && !suppressMiniBar && !tourOpen ? "visible" : ""}`}
        {...(!(active && showMiniBar && !suppressMiniBar && !tourOpen) ? { inert: "", "aria-hidden": true } : {})}
        role="toolbar"
        aria-label="Quick simulation controls"
      >
        <TermButton variant="primary" morphWidth onClick={togglePlay} title="Play / Pause (Space)">
          {sim.running ? "‖ Pause" : "▶ Play"}
        </TermButton>
        <TermButton onClick={nextSlot}>▸| Next</TermButton>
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
              <dt>
                <TermTip
                  tip="Epoch finalized by two consecutive 2/3 stake supermajorities"
                  align="right"
                >
                  Finalized
                </TermTip>
              </dt>
              <dd className="pos-final-readout">
                <NumberPopIn value={`E${finalized}`} />
              </dd>
            </div>
          </dl>
        </LabHeader>

        <section ref={controlsRef} className="panel controls" aria-labelledby="pos-controls-title" data-tour="pos-controls">
          <SectionHead n="01" title="Controls" id="pos-controls-title" meta={<NumberPopIn value={sim.running ? "Running" : "Paused"} />} />
          <div className="controls-bar">
            <div className="control-group" role="toolbar" aria-label="Simulation">
              <TermButton variant="primary" morphWidth onClick={togglePlay} title="Play / Pause (Space)">
                {sim.running ? "‖ Pause" : "▶ Play"}
              </TermButton>
              <TermButton onClick={nextSlot} title="Run one slot: one proposer and one round of votes">
                ▸| Next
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
                labelHint="Burns half the stake and ejects a validator caught equivocating"
                labelTipAlign="center"
                checked={slashingOn}
                onChange={(on) => {
                  if (on) {
                    sim.restoreSlashing();
                  } else if (scenario === "nas" && !sim.isSplit) {
                    sim.allowNothingAtStake();
                  } else {
                    sim.setSlashing(false);
                  }
                  refresh();
                }}
              />
              <TermToggle
                label="Background Trading"
                labelHint="Auto-generated transfers between users"
                labelTipAlign="right"
                checked={txOn}
                onChange={setTx}
              />
            </div>
          </div>
        </section>

        <main ref={stageRef} className="stage">
          <section className="panel col-chain" aria-labelledby="pos-chain-title" data-tour="pos-chain">
            <SectionHead
              n="02"
              title="Chain"
              id="pos-chain-title"
              meta={
                <>
                  {sim.engine.slotsPerEpoch} slots / epoch · 4 validators ·{" "}
                  <TermTip
                    tip="Top row follows Validator 0's canonical chain — blocks from V1–V3 appear below briefly while propagating across the network, or stay below on a competing fork"
                    align="left"
                  >
                    V0's view
                  </TermTip>
                  {sim.isSplit ? " · Network split" : ""}
                </>
              }
              metaAlign="left"
            />
            <PosChainCanvas sim={sim} active={active} getValidatorRectRef={getValidatorRectRef} />
          </section>
          <section className="panel col-side guide" aria-labelledby="pos-guide-title" data-tour="pos-scenarios">
            <SectionHead
              n="03"
              title="Scenarios"
              id="pos-guide-title"
              meta={
                scenario === "slash" ? (
                  <TermTip tip="Double-signing conflicting blocks or votes in the same slot or epoch" align="right">
                    Equivocation
                  </TermTip>
                ) : (
                  <TermTip tip="Without slashing, validators can vote on multiple forks at zero cost" align="right">
                    Nothing-at-Stake
                  </TermTip>
                )
              }
            />
            <PosScenarios sim={sim} scenario={scenario} onScenario={setScenario} refresh={refresh} />
          </section>
          <PosLegend scenario={scenario} />
        </main>

        <PosValidators sim={sim} />

        <section className="bottom">
          <PosCheckpoints sim={sim} />
          <StoryFeed
            sim={sim}
            emptyText="Press Play to start the first slot."
            tourId="pos-event-log"
            titleId="pos-story-title"
          />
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

function PosLegend({ scenario }: { scenario: ScenarioId }) {
  return (
    <ul className="legend" aria-label="How to read the timeline">
      {[0, 1, 2, 3].map((id) => (
        <li key={id} className={id === CHEATER_ID && scenario === "slash" ? "red" : ""}>
          <span className={`mk m${id}`}>{minerMark(id)}</span> V{id}
          {id === CHEATER_ID && scenario === "slash" ? " Scenario A cheater" : ""}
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
        <span className="sw fork" /> Fork
      </li>
      <li>
        <span className="sw hollow" /> Missed slot
      </li>
      <li className="red">
        <span className="sw dashed-red" /> Slashed proposer
      </li>
    </ul>
  );
}
