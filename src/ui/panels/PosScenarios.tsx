/**
 * 03 Scenarios: two guided PoS experiments, each step driven by live engine
 * state so the guide cannot drift from what the canvas shows.
 *   A. Equivocation → slashing
 *   B. Nothing-at-stake → finality stall
 */
import { NumberPopIn } from "../components/NumberPopIn";
import { TermButton, TermSelect } from "../components/Term";
import { SPLIT_SLOTS, type PosSimController } from "../sim/posController";
import { Step } from "./AttackGuide";

export type ScenarioId = "slash" | "nas";

export const CHEATER_ID = 3;

const SCENARIOS = [
  { value: "slash" as const, label: "A · Slashing", hint: "A validator double-votes and gets caught" },
  { value: "nas" as const, label: "B · No penalty", hint: "No penalty, split network, frozen finality", hintAlign: "right" as const },
];

interface Props {
  sim: PosSimController;
  scenario: ScenarioId;
  onScenario: (s: ScenarioId) => void;
  refresh: () => void;
}

export function PosScenarios({ sim, scenario, onScenario, refresh }: Props) {
  return (
    <>
      <TermSelect label="Scenario" options={SCENARIOS} value={scenario} onChange={onScenario} tourId="pos-scenario-pick" />
      {scenario === "slash" ? <SlashingScenario sim={sim} refresh={refresh} /> : <NothingAtStakeScenario sim={sim} refresh={refresh} />}
    </>
  );
}

function SlashingScenario({ sim, refresh }: { sim: PosSimController; refresh: () => void }) {
  const engine = sim.engine;
  const finalized = engine.finalizedCheckpoint(0).epoch;
  const cheater = engine.validators().find((v) => v.id === CHEATER_ID)!;
  const dv = sim.lastDoubleVote;
  const slashingOn = engine.isSlashingEnabled;
  const step = finalized < 1 ? 1 : !dv ? 2 : cheater.slashed || !dv.slashingOn ? 4 : 3;

  const doubleVote = () => {
    sim.doubleVote(CHEATER_ID);
    refresh();
  };

  return (
    <>
      <ol className="steps">
        <Step n={1} current={step} title="Reach finality" action={<span className="pos-step-readout mono"><NumberPopIn value={`E${finalized}`} /></span>}>
          {finalized < 1 ? (
            <>
              Press Play.
              <br />
              Wait until an epoch is Finalized.
            </>
          ) : (
            <>
              Epoch {finalized} is final.
              <br />
              The network is healthy.
            </>
          )}
        </Step>
        <Step
          n={2}
          current={step}
          title="Double-vote"
          action={
            <TermButton
              variant="danger"
              tipAlign="right"
              onClick={doubleVote}
              disabled={step < 2 || cheater.slashed}
              title={
                step < 2
                  ? "Wait until Epoch 1 is finalized first"
                  : cheater.slashed
                    ? "Validator 3 has already been slashed"
                    : "Validator 3 votes for two conflicting checkpoints"
              }
            >
              ◆ Double-vote
            </TermButton>
          }
        >
          Slashing is <strong>{slashingOn ? "on" : "off"}</strong>.
          <br />
          {slashingOn ? "Cheating costs Validator 3 half its stake." : "Cheating costs nothing. Compare with slashing on."}
        </Step>
        <Step n={3} current={step} title="Result" action={null}>
          {!dv ? (
            <>Both signed votes reach the other validators, who compare them.</>
          ) : cheater.slashed ? (
            <div className="step-callout tone-red">
              <div>Caught. Validator 3 ejected.</div>
              <div>
                Stake burned: {cheater.initialStake} → <span className="callout-num"><NumberPopIn value={cheater.stake} /></span>.
              </div>
              <div>
                Finality continues at <span className="callout-num">E<NumberPopIn value={finalized} /></span>.
              </div>
            </div>
          ) : dv.slashingOn ? (
            <div className="step-callout">
              <div>Votes are traveling.</div>
              <div>Validators compare them within a slot.</div>
            </div>
          ) : (
            <div className="step-callout">
              <div>
                Detected, but slashing is off: keeps all <span className="callout-num">{cheater.stake}</span> coins.
              </div>
              <div>
                <button
                  type="button"
                  className="link"
                  onClick={() => {
                    sim.reset();
                    refresh();
                  }}
                >
                  Reset and try with slashing on
                </button>
              </div>
            </div>
          )}
        </Step>
      </ol>
    </>
  );
}

function NothingAtStakeScenario({ sim, refresh }: { sim: PosSimController; refresh: () => void }) {
  const engine = sim.engine;
  const finalized = engine.finalizedCheckpoint(0).epoch;
  const noPenalty = !engine.isSlashingEnabled && engine.isNothingAtStake;
  const split = sim.isSplit;
  const left = sim.slotsUntilHeal();
  const step = !noPenalty && !sim.healedOnce ? 1 : !sim.healedOnce ? 2 : noPenalty ? 3 : 4;
  const vals = engine.validators();
  const activeTotal = Math.max(1, engine.totalActiveStake());
  const activeIn = (ids: number[]) =>
    vals.filter((v) => !v.slashed && ids.includes(v.id)).reduce((s, v) => s + v.stake, 0);
  const groupAStake = activeIn([0, 1]);
  const groupBStake = activeIn([2, 3]);
  const groupAPct = Math.round((groupAStake / activeTotal) * 100);
  const groupBPct = Math.round((groupBStake / activeTotal) * 100);
  const groupACanFinalize = groupAStake * 3 >= activeTotal * 2;
  const groupBCanFinalize = groupBStake * 3 >= activeTotal * 2;

  const act = (f: () => void) => () => {
    f();
    refresh();
  };

  return (
    <>
      <ol className="steps">
        <Step
          n={1}
          current={step}
          title="Remove the penalty"
          action={
            <TermButton onClick={act(() => sim.allowNothingAtStake())} disabled={noPenalty || sim.healedOnce}>
              Slashing off
            </TermButton>
          }
        >
          Turns slashing off and lets validators vote for every competing branch.
        </Step>
        <Step
          n={2}
          current={step}
          title="Split the network"
          action={
            <TermButton
              variant={split ? "ghost" : "default"}
              morphWidth
              tipAlign="right"
              title={
                split
                  ? "Rejoin Group A and Group B immediately"
                  : "Partitions V0+V1 (60%) vs V2+V3 (40%) — neither reaches the 2/3 finality quorum"
              }
              onClick={act(() => (split ? sim.heal() : sim.splitNetwork()))}
              disabled={!split && (!noPenalty || sim.healedOnce)}
            >
              {split ? "Reconnect now" : "✂ Split"}
            </TermButton>
          }
        >
          {split ? (
            groupACanFinalize || groupBCanFinalize ? (
              <div className="step-callout">
                <div>V0+V1 hold {groupAPct}% and V2+V3 hold {groupBPct}% (V3 slashed earlier).</div>
                <div>
                  <button type="button" className="link" onClick={act(() => sim.reset())}>
                    Reset
                  </button>{" "}
                  for 60% / 40% stall · Reconnects in <span className="callout-num"><NumberPopIn value={left ?? 0} /></span> slot{left === 1 ? "" : "s"}.
                </div>
              </div>
            ) : (
              <div className="step-callout tone-red">
                <div>Group A {groupAPct}% | Group B {groupBPct}% — both below 2/3.</div>
                <div>
                  Safe Stall at <span className="callout-num">E{sim.finalizedAtSplit ?? finalized}</span> · Reconnects in{" "}
                  <span className="callout-num"><NumberPopIn value={left ?? 0} /></span> slot{left === 1 ? "" : "s"}.
                </div>
              </div>
            )
          ) : (
            <>
              Partitions V0+V1 (60%) vs V2+V3 (40%) for {SPLIT_SLOTS} slots.
              <br />
              Neither reaches 2/3, so finality stalls and forks grow.
            </>
          )}
        </Step>
        <Step
          n={3}
          current={step}
          title="Reconnect and count"
          action={
            sim.healedOnce && noPenalty ? (
              <TermButton variant="primary" onClick={act(() => sim.restoreSlashing())}>
                Slashing on
              </TermButton>
            ) : null
          }
        >
          {!sim.healedOnce ? (
            <>
              After reconnecting, both forks become visible.
              <br />
              With no penalty, validators vote on both branches for free.
            </>
          ) : (
            <div className={`step-callout ${sim.unpunished > 0 && noPenalty ? "tone-red" : "tone-green"}`}>
              <div>
                Finality resumed: E{sim.finalizedAtSplit} → <span className="callout-num">E<NumberPopIn value={finalized} /></span>.
              </div>
              <div>
                <span className="callout-num"><NumberPopIn value={sim.unpunished} /></span> free double vote{sim.unpunished === 1 ? "" : "s"} — betting on every fork costs nothing.
              </div>
              <div>{noPenalty ? "Turn slashing back on to restore penalties." : "Slashing is back on."}</div>
            </div>
          )}
        </Step>
      </ol>
    </>
  );
}
