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
      <TermSelect label="Scenario" options={SCENARIOS} value={scenario} onChange={onScenario} tourId="scenario-pick" />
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
  const step = finalized < 1 ? 1 : !dv ? 2 : 4;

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
        <Step n={1} current={step} title="Reach finality" action={<span className="pos-step-readout mono">E{finalized}</span>}>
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
            <TermButton variant="danger" onClick={doubleVote} disabled={step < 2 || cheater.slashed} title="Validator 3 votes for two conflicting checkpoints">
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
            <>Votes are travelling. Validators compare them within a slot.</>
          ) : (
            <>
              Detected, but slashing is off: Validator 3 keeps all {cheater.stake} coins. Nothing stops it from doing this again.{" "}
              <button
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
  const step = sim.healedOnce ? 4 : split ? 2 : noPenalty ? 2 : 1;

  const act = (f: () => void) => () => {
    f();
    refresh();
  };

  return (
    <>
      <p className="lede">
        If cheating is free, validators back every branch just in case. Split the network and see why a 2/3 vote matters.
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
            split ? (
              <TermButton variant="ghost" onClick={act(() => sim.heal())}>
                Reconnect now
              </TermButton>
            ) : (
              <TermButton onClick={act(() => sim.splitNetwork())} disabled={!noPenalty || sim.healedOnce}>
                ✂ Split
              </TermButton>
            )
          }
        >
          {split ? (
            <>
              V0+V1 hold 60% of stake, V2+V3 hold 40%. Neither group reaches 2/3, so finality is <strong>frozen at E{sim.finalizedAtSplit ?? finalized}</strong>.
              Reconnects in <NumberPopIn value={left ?? 0} /> slot{left === 1 ? "" : "s"}.
            </>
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
              Finality was stuck at E{sim.finalizedAtSplit} while split; it is now E<NumberPopIn value={finalized} />. With no penalty, validators cast{" "}
              <strong className={sim.unpunished > 0 ? "red-text" : ""}>
                <NumberPopIn value={sim.unpunished} /> free double vote{sim.unpunished === 1 ? "" : "s"}
              </strong>{" "}
              across both branches.{" "}
              {noPenalty ? "Turn slashing back on: then each of those would burn half a deposit." : "Slashing is back on: voting for both sides would now be punished."}
            </>
          )}
        </Step>
      </ol>
    </>
  );
}
