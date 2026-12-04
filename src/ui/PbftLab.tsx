/**
 * ConsensusLab — PBFT (Practical Byzantine Fault Tolerance) interactive lab.
 *
 *   [ Header: ConsensusLab · Module Switcher · View / Final / Messages · Tour · Theme ]
 *   [ 01 Controls (single compact toolbar)                                          ]
 *   [ 02 Replicas & Messages (layered canvas) ] [ 03 Scenarios                      ]
 *   [ 04 Replicas (cards + 2f+1 quorum meter)                                       ]
 *   [ 05 Rounds (narrow) ] [ 06 Event Log (wide)                                    ]
 *   [ Developer View (collapsible)                                                  ]
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { MinerBurstLayer, type ScreenRect } from "./canvas/MinerBurstLayer";
import { PbftCanvas } from "./canvas/PbftCanvas";
import { LabEntrance } from "./components/LabEntrance";
import { LabHeader } from "./components/LabHeader";
import { MagneticSlider } from "./components/MagneticSlider";
import { NumberPopIn } from "./components/NumberPopIn";
import { OnboardingTour, type TourStep } from "./components/OnboardingTour";
import { SectionHead, TermButton, TermSelect, TermTip, TermToggle } from "./components/Term";
import type { RouteId } from "./navigation";
import { PbftReplicas, PbftRounds } from "./panels/PbftPanels";
import { PbftScenarios, type PbftScenarioId } from "./panels/PbftScenarios";
import { DevDrawer, StoryFeed } from "./panels/SidePanels";
import { makePbftConfig, PBFT_LAB_TX_RATE, PbftSimController } from "./sim/pbftController";
import { useSimulation } from "./sim/useSimulation";

const SPEED_STOPS = [
  { value: 0.25, label: "0.25" },
  { value: 0.5, label: "0.5" },
  { value: 1, label: "1.0" },
  { value: 2, label: "2.0" },
];

export const PBFT_TOUR_STEPS: TourStep[] = [
  {
    id: "welcome",
    section: "Welcome",
    title: "PBFT Lab",
    accent: "cyan",
    body: "A blockchain is a shared notebook of payments. Here a small, known committee of computers keeps it, like a board of directors. A leader proposes each page, everyone votes twice, and once enough members agree the page is final at once. It works even if some members are traitors, as long as there aren't too many.",
  },
  {
    id: "controls",
    target: "pbft-controls",
    section: "01 · Controls",
    title: "Simulation Controls",
    body: "Play (or Space) runs time, and ▸| Next block runs until one more page is final. Speed slows the messages down so you can follow them, and Replicas switches between a committee of 4 and 7.",
  },
  {
    id: "chain",
    target: "pbft-chain",
    section: "02 · Replicas & Messages",
    title: "Everyone Talks to Everyone",
    accent: "cyan",
    body: "Each square is a message. Because everyone talks to everyone, the lab follows one replica outlined in dashed cyan: votes arriving there fly bold while background traffic stays faint. Cyan square: leader's proposal (PRE-PREPARE). Small square: “I saw the same block” (PREPARE). Green: “ready to write” (COMMIT). Red: a traitor. Click an honest replica to watch it, drag or scroll the chain strip to browse history, and click any block to inspect or tamper.",
  },
  {
    id: "scenarios",
    target: "pbft-scenarios",
    section: "03 · Scenarios",
    title: "Two Things That Go Wrong",
    accent: "red",
    body: "A: the leader crashes, goes silent, lies, or equivocates and gets replaced via view change. B: add traitors one by one to find the exact N ≥ 3f + 1 point where the committee enters a Safe Stall.",
  },
  {
    id: "replicas",
    target: "pbft-replicas",
    section: "04 · Replicas",
    title: "The Committee",
    body: "One card per replica: leader or backup, current phase, and committed count. Click any honest card to watch it. The meters track PREPARE and COMMIT votes against the 2f + 1 quorum line.",
  },
  {
    id: "rounds",
    target: "pbft-rounds",
    section: "05 · Rounds",
    title: "One Round per Block",
    accent: "green",
    body: "Each round ends with one final block and its finality time. If active honest replicas drop below 2f + 1, the committee enters a Safe Stall and never writes conflicting blocks.",
  },
  {
    id: "event-log",
    target: "pbft-event-log",
    section: "06 · Event Log",
    title: "Event Log",
    body: "Every proposal, final block, leader change, tamper check, and traitor in plain English. Developer View at the bottom shows the raw counters, including total messages.",
  },
  {
    id: "ready",
    section: "Ready",
    title: "Run Scenario A",
    accent: "cyan",
    body: "Time starts paused. Quick sequence:",
    checklist: [
      "Click Play in 01 Controls.",
      "Watch one block turn final.",
      "In 03 Scenarios, click ⏻ Crash.",
      "Watch the others replace the leader.",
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

export function PbftLab({ theme, onToggleTheme, onNavigate, active }: Props) {
  const [txOn, setTxOn] = useState(true);
  const [replicas, setReplicasState] = useState<4 | 7>(4);
  const [scenario, setScenario] = useState<PbftScenarioId>("leader");
  const [tourOpen, setTourOpen] = useState(false);
  const [showMiniBar, setShowMiniBar] = useState(false);
  const [suppressMiniBar, setSuppressMiniBar] = useState(false);
  const [speedIdx, setSpeedIdx] = useState(1);
  const getReplicaRectRef = useRef<((id: number) => ScreenRect | null) | null>(null);
  const controlsRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLElement>(null);
  const tourTimerRef = useRef<number | null>(null);

  const cancelPendingTour = useCallback(() => {
    if (tourTimerRef.current !== null) {
      window.clearTimeout(tourTimerRef.current);
      tourTimerRef.current = null;
    }
  }, []);

  const { sim, refresh } = useSimulation(() => new PbftSimController(makePbftConfig(4, true)), active);

  useEffect(() => {
    sim.speed = SPEED_STOPS[speedIdx].value;
  }, [sim, speedIdx]);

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

  const nextBlock = () => {
    cancelPendingTour();
    sim.stepBlock();
    refresh();
  };

  const reset = () => {
    sim.reset(makePbftConfig(replicas, txOn));
    sim.speed = SPEED_STOPS[speedIdx].value;
    refresh();
  };

  const setReplicas = (n: 4 | 7) => {
    setReplicasState(n);
    sim.setReplicas(n, txOn);
    sim.speed = SPEED_STOPS[speedIdx].value;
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
    sim.setTrading(on ? PBFT_LAB_TX_RATE : 0);
    refresh();
  };

  const view = sim.engine.currentView();
  const final = sim.blocks;
  const msgs = sim.engine.network.messagesSent;

  return (
    <>
      <MinerBurstLayer sim={sim} active={active} getMinerRectRef={getReplicaRectRef} />

      <div
        className={`mini-bar ${showMiniBar && !suppressMiniBar && !tourOpen ? "visible" : ""}`}
        {...(!(active && showMiniBar && !suppressMiniBar && !tourOpen) ? { inert: "", "aria-hidden": true } : {})}
        role="toolbar"
        aria-label="Quick simulation controls"
      >
        <TermButton variant="primary" morphWidth onClick={togglePlay} title="Play / Pause (Space)">
          {sim.running ? "‖ Pause" : "▶ Play"}
        </TermButton>
        <TermButton onClick={nextBlock}>▸| Next block</TermButton>
        <TermButton variant="ghost" onClick={reset}>
          ↺ Reset
        </TermButton>
        <span className="mini-divider" aria-hidden />
        <span className="mini-stat mono">
          <NumberPopIn value={`V${view} · #${String(final).padStart(3, "0")}`} />
        </span>
        <TermButton variant="ghost" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>
          ↑ Controls
        </TermButton>
      </div>

      <LabEntrance active={active} className="app pbft-app">
        <LabHeader route="pbft" theme={theme} onNavigate={onNavigate} onToggleTheme={onToggleTheme} onTour={openTour}>
          <dl className="readout mono">
            <div>
              <dt>
                <TermTip tip="Leader term number (primary = view mod N)" align="left">
                  View
                </TermTip>
              </dt>
              <dd>
                <NumberPopIn value={view} />
              </dd>
            </div>
            <div>
              <dt>Final</dt>
              <dd className="pbft-final-readout">
                <NumberPopIn value={`#${String(final).padStart(3, "0")}`} />
              </dd>
            </div>
            <div>
              <dt>
                <TermTip tip="Total peer-to-peer protocol messages exchanged (scales as O(N²))" align="right">
                  Messages
                </TermTip>
              </dt>
              <dd>{msgs.toLocaleString("en-US")}</dd>
            </div>
          </dl>
        </LabHeader>

        <section ref={controlsRef} className="panel controls" aria-labelledby="pbft-controls-title" data-tour="pbft-controls">
          <SectionHead n="01" title="Controls" id="pbft-controls-title" meta={<NumberPopIn value={sim.running ? "Running" : "Paused"} />} />
          <div className="controls-bar">
            <div className="control-group" role="toolbar" aria-label="Simulation">
              <TermButton variant="primary" morphWidth onClick={togglePlay} title="Play / Pause (Space)">
                {sim.running ? "‖ Pause" : "▶ Play"}
              </TermButton>
              <TermButton onClick={nextBlock} title="Run until one more block is final">
                ▸| Next block
              </TermButton>
              <TermButton variant="ghost" onClick={reset}>
                ↺ Reset
              </TermButton>
            </div>
            <div className="controls-divider" aria-hidden />
            <div className="controls-settings">
              <MagneticSlider label="Speed" stops={SPEED_STOPS} unit="×" valueIndex={speedIdx} onChange={setSpeedIdx} />
              <TermSelect
                label="Replicas"
                labelHint={"Committee Size (N = 3f + 1)\nTotal participating PBFT replicas"}
                labelTipAlign="center"
                options={[
                  { value: 4, label: "4", hint: "Baseline · tolerates f = 1" },
                  { value: 7, label: "7", hint: "Larger committee · tolerates f = 2, O(N²) traffic", hintAlign: "right" },
                ]}
                value={replicas}
                onChange={(v) => setReplicas(v as 4 | 7)}
              />
              <TermToggle label="Background Trading" checked={txOn} onChange={setTx} />
            </div>
          </div>
        </section>

        <main ref={stageRef} className="stage">
          <section className="panel col-chain" aria-labelledby="pbft-chain-title" data-tour="pbft-chain">
            <SectionHead
              n="02"
              title="Replicas & Messages"
              id="pbft-chain-title"
              meta={`${sim.n} replicas · tolerates ${sim.f} · leader R${sim.engine.primaryOf(view)}`}
              metaAlign="left"
            />
            <PbftCanvas sim={sim} active={active} onMutate={refresh} getReplicaRectRef={getReplicaRectRef} />
          </section>
          <section className="panel col-side guide" aria-labelledby="pbft-guide-title" data-tour="pbft-scenarios">
            <SectionHead
              n="03"
              title="Scenarios"
              id="pbft-guide-title"
              meta={
                scenario === "leader" ? (
                  <TermTip tip="Leader rotation triggered when a faulty primary times out" align="right">
                    View change
                  </TermTip>
                ) : (
                  <TermTip
                    tip={"Byzantine Fault Tolerance Bound\nTolerates up to f faulty replicas among N total"}
                    align="right"
                  >
                    N ≥ 3f + 1
                  </TermTip>
                )
              }
            />
            <PbftScenarios sim={sim} scenario={scenario} onScenario={setScenario} onReplicas={setReplicas} refresh={refresh} />
          </section>
          <PbftLegend />
        </main>

        <PbftReplicas sim={sim} refresh={refresh} />

        <section className="bottom">
          <PbftRounds sim={sim} />
          <StoryFeed
            sim={sim}
            emptyText="Press Play to start the first round."
            tourId="pbft-event-log"
            titleId="pbft-story-title"
          />
        </section>

        <DevDrawer
          sim={sim}
          finalityMetric="pbft.finality-ms"
          nodeId={sim.viewNode()}
          nodeLabel={`R${sim.viewNode()}`}
        />

        <footer className="colophon">
          <span>ConsensusLab</span>
          <span>Simulated committee · No real currency</span>
        </footer>
      </LabEntrance>

      <OnboardingTour open={active && tourOpen} onFinish={finishTour} steps={PBFT_TOUR_STEPS} />
    </>
  );
}

function PbftLegend() {
  return (
    <ul className="legend" aria-label="How to read the messages">
      <li>
        <span className="sw pbft-cyan lg" /> Leader&apos;s proposal
      </li>
      <li>
        <span className="sw pbft-ink" /> PREPARE vote
      </li>
      <li>
        <span className="sw pbft-green" /> COMMIT vote
      </li>
      <li className="red">
        <span className="sw pbft-red" /> Traitor / Tampered
      </li>
      <li>
        <span className="sw pbft-faint" /> Other traffic
      </li>
      <li>
        <span className="sw pbft-watch" /> Watched replica
      </li>
      <li className="muted">Click a replica to watch, or a block to inspect / tamper</li>
    </ul>
  );
}
