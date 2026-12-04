/**
 * 03 Scenarios: two guided PBFT experiments, each step read from live
 * engine state so the guide cannot drift from what the canvas shows.
 *   A. Bad leader → view change
 *   B. How many traitors? (the N ≥ 3f + 1 boundary for N = 4 and N = 7)
 */
import { TermButton, TermSelect } from "../components/Term";
import { quorumSentence } from "../canvas/pbftFrame";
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
  onReplicas: (n: 4 | 7) => void;
  refresh: () => void;
}

export function PbftScenarios({ sim, scenario, onScenario, onReplicas, refresh }: Props) {
  return (
    <>
      <TermSelect label="Scenario" options={SCENARIOS} value={scenario} onChange={onScenario} tourId="pbft-scenario-pick" />
      {scenario === "leader" ? (
        <BadLeaderScenario sim={sim} refresh={refresh} />
      ) : (
        <TraitorsScenario sim={sim} refresh={refresh} onReplicas={onReplicas} />
      )}
    </>
  );
}

const secs = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

function BadLeaderScenario({ sim, refresh }: { sim: PbftSimController; refresh: () => void }) {
  const run = sim.leaderFault;
  const blocks = sim.blocks;
  const step = blocks < 2 && !run ? 1 : !run ? 2 : 3;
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
      <p className="lede">The leader proposes every block. What happens when the leader misbehaves?</p>
      <ol className="steps">
        <Step n={1} current={step} title="Watch a block finish" action={<span className="pos-step-readout mono">#{String(blocks).padStart(3, "0")}</span>}>
          {blocks < 2 ? <>Press Play. Watch the squares: one proposal, then two rounds of votes.</> : <>Blocks are finalizing. Leader is R{leader}.</>}
        </Step>
        <Step n={2} current={step} title={`Break leader R${leader}`} action={null}>
          <div className="pbft-fault-grid">
            {FAULTS.map((f) => (
              <TermButton
                key={f.kind}
                variant={f.kind === "lie" || f.kind === "equivocate" ? "danger" : "default"}
                tipAlign={f.tipAlign}
                onClick={() => fault(f.kind)}
                disabled={step < 2}
                title={f.title}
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
            run ? (
              <TermButton variant="ghost" onClick={restore}>
                ↺ Restore
              </TermButton>
            ) : null
          }
        >
          {!run ? (
            <>If no valid block arrives in time, the others vote to replace the leader. This is a view change.</>
          ) : run.recoveredAt === null ? (
            <>
              R{run.replica} is <strong>{FAULT_WORD[run.kind]}</strong>. Replicas are waiting for the timeout… {secs(Math.max(0, sim.simNow - run.at))}
            </>
          ) : (
            <span className="good-text">
              View changed to leader R{run.newLeader} after {secs(run.recoveredAt - run.at)}. {Math.max(0, blocks - run.blocks)} new block
              {blocks - run.blocks === 1 ? "" : "s"} since. {sim.engine.hasSafetyViolation() ? "Safety violated!" : "No conflicting blocks: safety held."}
            </span>
          )}
        </Step>
      </ol>
    </>
  );
}

function TraitorsScenario({ sim, refresh, onReplicas }: { sim: PbftSimController; refresh: () => void; onReplicas: (n: 4 | 7) => void }) {
  const n = sim.n;
  const f = sim.f;
  const q = sim.quorum;
  const k = Math.min(f + 1, sim.engine.faultyCount());
  const honest = n - k;
  const over = k > f;
  const since = Math.max(0, sim.blocks - sim.blocksAtFaulty);
  const step = k === 0 ? 2 : 3;
  const meter = Array.from({ length: f + 2 }, (_, i) => ({
    value: i,
    label: String(i),
    hint: i <= f ? `${i} traitor${i === 1 ? "" : "s"}: within f = ${f}` : `f + 1 = ${i}: exceeds fault bound`,
    hintAlign: i === f + 1 ? ("right" as const) : i === 0 ? ("left" as const) : ("center" as const),
    danger: i > f,
  }));

  return (
    <>
      <p className="lede">Traitors send fake votes. How many can the committee survive before it has to stop?</p>
      <ol className="steps">
        <Step n={1} current={step} title="Committee size" action={null}>
          <TermSelect
            label="Replicas"
            options={[
              { value: 4, label: "N = 4", hint: "f = 1, needs 3 votes" },
              { value: 7, label: "N = 7", hint: "f = 2, needs 5 votes", hintAlign: "right" },
            ]}
            value={n as 4 | 7}
            onChange={(v) => onReplicas(v)}
          />
          <span className="pbft-rule">{quorumSentence(n, f, q)}.</span>
        </Step>
        <Step n={2} current={step} title="Add traitors" action={null}>
          <TermSelect
            label="Faulty replicas"
            options={meter}
            value={k}
            onChange={(v) => {
              sim.setFaulty(v);
              refresh();
            }}
          />
        </Step>
        <Step n={3} current={step} title="Result" action={null}>
          {k === 0 ? (
            <>Everyone is honest. Press Play, then add traitors one at a time.</>
          ) : !over ? (
            <span className="good-text">
              Still working: {since} new block{since === 1 ? "" : "s"}. {honest} honest replicas ≥ {q} votes needed.
            </span>
          ) : (
            <span className="red-text">
              Safe Stall for {secs(sim.stalledMs())}: only {honest} honest replicas, {q} votes needed. Nothing wrong was written (safety held).
              {n === 4 ? " Now try N = 7: the boundary moves to 3." : ""}
            </span>
          )}
        </Step>
      </ol>
    </>
  );
}
