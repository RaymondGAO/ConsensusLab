/**
 * 03 Scenarios: two guided PBFT experiments, each step read from live
 * engine state so the guide cannot drift from what the canvas shows.
 *   A. Bad leader → view change
 *   B. How many traitors? (the N ≥ 3f + 1 boundary for N = 4 and N = 7)
 */
import { TermButton, TermSelect } from "../components/Term";
import type { LeaderFault, PbftSimController } from "../sim/pbftController";
import { Step } from "./AttackGuide";

export type PbftScenarioId = "leader" | "traitors";

const SCENARIOS = [
  { value: "leader" as const, label: "A · Bad leader", hint: "The leader misbehaves and the others replace it" },
  { value: "traitors" as const, label: "B · Traitors", hint: "How many traitors can the committee survive?", hintAlign: "right" as const },
];

const FAULTS: Array<{ kind: LeaderFault; label: string; title: string; tipAlign?: "left" | "center" | "right" }> = [
  { kind: "crash", label: "⏻ Crash", title: "The leader goes offline", tipAlign: "left" },
  { kind: "silent", label: "… Silent", title: "Online, but never proposes or votes", tipAlign: "right" },
  { kind: "lie", label: "◆ Lie", title: "Sends a forged block whose hash does not match", tipAlign: "left" },
  { kind: "equivocate", label: "◆ Two-faced", title: "Sends different blocks to different replicas", tipAlign: "right" },
];

const FAULT_WORD: Record<LeaderFault, string> = {
  crash: "crashed",
  silent: "silent",
  lie: "lying",
  equivocate: "two-faced",
};

interface Props {
  sim: PbftSimController;
  scenario: PbftScenarioId;
  onScenario: (s: PbftScenarioId) => void;
  refresh: () => void;
}

export function PbftScenarios({ sim, scenario, onScenario, refresh }: Props) {
  return (
    <>
      <TermSelect label="Scenario" options={SCENARIOS} value={scenario} onChange={onScenario} tourId="pbft-scenario-pick" />
      {scenario === "leader" ? (
        <BadLeaderScenario sim={sim} refresh={refresh} />
      ) : (
        <TraitorsScenario sim={sim} refresh={refresh} />
      )}
    </>
  );
}

const secs = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

function BadLeaderScenario({ sim, refresh }: { sim: PbftSimController; refresh: () => void }) {
  const run = sim.leaderFault;
  const blocks = sim.blocks;
  const faultyCount = sim.engine.faultyCount();
  const over = faultyCount > sim.f;
  const step = blocks < 2 && !run ? 1 : !run ? 2 : run.recoveredAt !== null && !over ? 4 : 3;
  const leader = sim.engine.primaryOf(sim.engine.currentView());

  const fault = (kind: LeaderFault) => {
    sim.faultLeader(kind);
    refresh();
  };
  const restore = () => {
    sim.restoreAll();
    refresh();
  };

  return (
    <>
      <ol className="steps">
        <Step n={1} current={step} title="Watch a block finish" action={<span className="pos-step-readout mono">#{String(blocks).padStart(3, "0")}</span>}>
          {blocks < 2 ? (
            <>
              Press Play.
              <br />
              Watch one proposal and two voting phases.
            </>
          ) : (
            <>
              Blocks are finalizing.
              <br />
              Leader is R{leader}.
            </>
          )}
        </Step>
        <Step n={2} current={step} title={`Break leader R${leader}`} action={null}>
          <div className="pbft-fault-grid">
            {FAULTS.map((f) => (
              <TermButton
                key={f.kind}
                variant={f.kind === "lie" || f.kind === "equivocate" ? "danger" : "default"}
                tipAlign={f.tipAlign}
                onClick={() => fault(f.kind)}
                disabled={step < 2 || over}
                title={over ? "Quorum lost — use Restore first" : f.title}
              >
                {f.label}
              </TermButton>
            ))}
          </div>
        </Step>
        <Step
          n={3}
          current={step}
          title="Result"
          action={
            run || faultyCount > 0 ? (
              <TermButton variant="ghost" onClick={restore}>
                ↺ Restore
              </TermButton>
            ) : null
          }
        >
          {over ? (
            <div className="step-callout tone-red">
              <div>
                Safe Stall · <span className="callout-num">{faultyCount}</span> faulty (&gt; f = {sim.f})
              </div>
              <div>
                {sim.n - faultyCount} honest ({sim.quorum} needed) · Safety held.
              </div>
              <div>Use ↺ Restore to resume consensus.</div>
            </div>
          ) : !run ? (
            <>
              If no valid block arrives in time, others replace the leader.
              <br />
              This is a view change.
            </>
          ) : run.recoveredAt === null ? (
            <div className="step-callout tone-cyan">
              <div>
                R{run.replica} is <strong>{FAULT_WORD[run.kind]}</strong>.
              </div>
              <div>
                Waiting for timeout… <span className="callout-num">{secs(Math.max(0, sim.simNow - run.at))}</span>
              </div>
            </div>
          ) : (
            <div className="step-callout tone-green">
              <div>
                View changed to R{run.newLeader} in <span className="callout-num">{secs(run.recoveredAt - run.at)}</span>.
              </div>
              <div>
                {Math.max(0, blocks - run.blocks)} new block{blocks - run.blocks === 1 ? "" : "s"} since ·{" "}
                {sim.engine.hasSafetyViolation() ? "Safety violated!" : "Safety held."}
              </div>
            </div>
          )}
        </Step>
      </ol>
    </>
  );
}

function TraitorsScenario({ sim, refresh }: { sim: PbftSimController; refresh: () => void }) {
  const n = sim.n;
  const f = sim.f;
  const q = sim.quorum;
  const k = Math.min(f + 1, sim.engine.faultyCount());
  const honest = n - k;
  const over = k > f;
  const since = Math.max(0, sim.blocks - sim.blocksAtFaulty);
  const step = k === 0 ? 1 : 2;
  const meter = Array.from({ length: f + 2 }, (_, i) => ({
    value: i,
    label: String(i),
    hint: i <= f ? `${i} traitor${i === 1 ? "" : "s"}: within f = ${f}` : `f + 1 = ${i}: exceeds fault bound`,
    hintAlign: i === f + 1 ? ("right" as const) : i === 0 ? ("left" as const) : ("center" as const),
    danger: i > f,
  }));

  return (
    <>
      <ol className="steps">
        <Step n={1} current={step} title="Add traitors" action={null}>
          <TermSelect
            label="Faulty replicas"
            labelHint="Byzantine traitors sending forged votes"
            labelTipAlign="left"
            options={meter}
            value={k}
            onChange={(v) => {
              sim.setFaulty(v);
              refresh();
            }}
          />
        </Step>
        <Step n={2} current={step} title="Result" action={null}>
          {k === 0 ? (
            <>
              Everyone is honest.
              <br />
              Press Play, then add traitors one at a time.
            </>
          ) : !over ? (
            <div className="step-callout tone-green">
              <div>
                Still working: <span className="callout-num">{since}</span> new block{since === 1 ? "" : "s"}.
              </div>
              <div>
                {honest} honest replicas ≥ {q} votes needed.
              </div>
            </div>
          ) : (
            <div className="step-callout tone-red">
              <div>
                Safe Stall · <span className="callout-num">{secs(sim.stalledMs())}</span>
              </div>
              <div>
                Only {honest} honest replicas ({q} needed) · Safety held.
              </div>
              {n === 4 && <div>Try Replicas = 7 in 01 Controls.</div>}
            </div>
          )}
        </Step>
      </ol>
    </>
  );
}
