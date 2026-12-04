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
      <p className="lede">
        Validator 3 signs two votes for two different checkpoints in the same epoch. Watch what the network does to its deposit.
      </p>
      <ol className="steps">
        <Step n={1} current={step} title="Reach finality" action={<span className="pos-step-readout mono"><NumberPopIn value={`E${finalized}`} /></span>}>
          {finalized < 1 ? (
            <>Press Play. Wait until an epoch is marked FINAL on the timeline.</>
          ) : (
            <>Epoch {finalized} is final. The network is healthy.</>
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
          Slashing is <strong>{slashingOn ? "on" : "off"}</strong>.{" "}
          {slashingOn ? "Cheating should cost Validator 3 half its stake." : "Cheating should cost nothing. Try it, then compare with slashing on."}
        </Step>
        <Step n={3} current={step} title="Result" action={null}>
          {!dv ? (
            <>Both signed votes reach the other validators, who compare them.</>
          ) : cheater.slashed ? (
            <span className="red-text">
              Caught. Validator 3&apos;s stake fell from {cheater.initialStake} to <NumberPopIn value={cheater.stake} /> and it is removed from the validator
              set. Finality continues without it: now at E<NumberPopIn value={finalized} />.
            </span>
          ) : dv.slashingOn ? (
            <>Votes are traveling. Validators compare them within a slot.</>
          ) : (
            <>
              Detected, but slashing is off: Validator 3 keeps all {cheater.stake} coins. Nothing stops it from doing this again.{" "}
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
            </>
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
      <p className="lede">
        If cheating is free, validators back every branch just in case. Split the network and see why a 2/3 quorum matters.
      </p>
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
              onClick={act(() => (split ? sim.heal() : sim.splitNetwork()))}
              disabled={!split && (!noPenalty || sim.healedOnce)}
            >
              {split ? "Reconnect now" : "✂ Split"}
            </TermButton>
          }
        >
          {split ? (
            groupACanFinalize || groupBCanFinalize ? (
              <>
                V0+V1 hold {groupAPct}% of active stake and V2+V3 hold {groupBPct}% (Validator 3 was slashed earlier), so one side still reaches 2/3.{" "}
                <button type="button" className="link" onClick={act(() => sim.reset())}>
                  Reset
                </button>{" "}
                to test a 60% / 40% Safe Stall. Reconnects in <NumberPopIn value={left ?? 0} /> slot{left === 1 ? "" : "s"}.
              </>
            ) : (
              <>
                V0+V1 hold {groupAPct}% of active stake and V2+V3 hold {groupBPct}%. Neither reaches 2/3, so finality enters a{" "}
                <strong>Safe Stall at E{sim.finalizedAtSplit ?? finalized}</strong>. Reconnects in <NumberPopIn value={left ?? 0} /> slot
                {left === 1 ? "" : "s"}.
              </>
            )
          ) : (
            <>Cuts the network in two for {SPLIT_SLOTS} slots. Each half keeps building its own branch. Keep Play running.</>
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
            <>After reconnecting, every validator sees both branches and must pick one.</>
          ) : (
            <>
              Finality paused at E{sim.finalizedAtSplit} while split and is now E<NumberPopIn value={finalized} />. With no penalty, validators cast{" "}
              <strong className={sim.unpunished > 0 ? "red-text" : ""}>
                <NumberPopIn value={sim.unpunished} /> free double vote{sim.unpunished === 1 ? "" : "s"}
              </strong>{" "}
              across both branches.{" "}
              {noPenalty ? "Turn slashing back on: each of those would burn half a deposit." : "Slashing is back on: voting for both sides is punished again."}
            </>
          )}
        </Step>
      </ol>
    </>
  );
}
