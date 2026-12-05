/**
 * Guided 51% double-spend: three steps, each explaining what to watch.
 * Driven entirely by engine.attackStatus(), so it can't get out of sync.
 */
import { useEffect, useState } from "react";
import type { AttackStatus } from "../../engine/protocols/pow";
import { NumberPopIn } from "../components/NumberPopIn";
import { TermButton } from "../components/Term";
import type { SimController } from "../sim/controller";

interface Props {
  sim: SimController;
  attackerId: number;
  victim: string;
  amount: number;
  txOn: boolean;
  onTurnOffTx: () => void;
  refresh: () => void;
}

const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function AttackGuide({ sim, attackerId, victim, amount, txOn, onTurnOffTx, refresh }: Props) {
  const [note, setNote] = useState("");
  const st = sim.engine.attackStatus();
  useEffect(() => {
    setNote("");
  }, [st.stage, sim.generation]);
  const attacker = `Miner ${attackerId}`;
  const victimLabel = titleCase(victim);
  const stepNo = stepOf(st);

  const pay = () => {
    const tx = sim.engine.prepareDoubleSpend(attackerId, victim, amount);
    setNote(tx ? "" : `${attacker} doesn't have ${amount} coins yet. Let it mine a few blocks first.`);
    refresh();
  };
  const attack = () => {
    sim.engine.setStrategy(attackerId, "withhold");
    setNote("");
    refresh();
  };
  const reveal = () => {
    const r = sim.engine.releasePrivateChain(attackerId);
    setNote(
      r === "released"
        ? ""
        : "The secret chain isn't longer yet. Revealing now would change nothing, so the attacker keeps hiding. It reveals automatically 2 blocks ahead.",
    );
    refresh();
  };

  const showTip = txOn && st.stage === "idle";

  return (
    <>
      <div className={`hint-collapse ${showTip ? "open" : ""}`} aria-hidden={!showTip}>
        <div className="hint-collapse-inner">
          <p className="hint">
            Tip: this stops new payments. Transactions already waiting may still be mined.{" "}
            <button className="link" onClick={onTurnOffTx} tabIndex={showTip ? 0 : -1}>
              Turn off
            </button>
          </p>
        </div>
      </div>

      <ol className="steps">
        <Step
          n={1}
          current={stepNo}
          title={`Pay ${victimLabel} ${amount}`}
          action={
            <TermButton variant="primary" onClick={pay} disabled={st.stage !== "idle"}>
              Send
            </TermButton>
          }
        >
          {st.stage === "payment-pending" ? (
            <>
              In the waiting room.
              <br />
              Watch for a block framed with corner brackets.
            </>
          ) : st.stage === "payment-confirmed" ? (
            <div className="step-callout">
              <div>
                Confirmed in <span className="callout-num">#{String(st.paymentHeight).padStart(3, "0")}</span> (
                <span className="callout-num"><NumberPopIn value={st.confirmations} mode="char" /></span> confirmation
                {st.confirmations === 1 ? "" : "s"}).
              </div>
              <div>{victimLabel} thinks they&apos;ve been paid.</div>
            </div>
          ) : (
            <>
              A normal payment onto the public chain.
              <br />
              {victimLabel}&apos;s balance goes up.
            </>
          )}
        </Step>

        <Step
          n={2}
          current={stepNo}
          title="Mine in Secret"
          action={
            <TermButton
              variant="danger"
              onClick={attack}
              disabled={st.stage !== "payment-confirmed"}
              title={st.stage === "payment-pending" ? "Wait until the payment is in a block" : undefined}
            >
              Start
            </TermButton>
          }
        >
          {st.stage === "racing" ? (
            <RaceMeter st={st} attacker={attacker} />
          ) : (
            <>
              {st.stage === "payment-pending" ? "Start unlocks after the payment is confirmed in a block." : <>Fork from <em>before</em> the payment; the same coins go back to Miner 3. Watch the red lane.</>}
            </>
          )}
        </Step>

        <Step
          n={3}
          current={stepNo}
          title="Reveal Longer Chain"
          action={
            <TermButton onClick={reveal} disabled={st.stage !== "racing"}>
              Reveal
            </TermButton>
          }
        >
          {st.stage === "succeeded" ? (
            <div className="step-callout tone-red">
              <div>Done. Every node adopted the longer secret chain.</div>
              <div>{victimLabel}&apos;s payment is gone.</div>
            </div>
          ) : (
            <>
              {st.stage === "payment-confirmed" ? "Start the private branch first. It reveals automatically once it is 2 blocks ahead." : <>Nodes follow the <strong>longest</strong> chain, hidden or not. The private branch reveals 2 blocks ahead.</>}
            </>
          )}
        </Step>
      </ol>
      {note && <p className="hint warn">{note}</p>}
    </>
  );
}

function stepOf(st: AttackStatus): number {
  switch (st.stage) {
    case "idle":
    case "payment-pending":
      return 1;
    case "payment-confirmed":
      return 2;
    case "racing":
      return 3;
    case "succeeded":
      return 4;
  }
}

export function Step(props: {
  n: number;
  current: number;
  title: string;
  action: React.ReactNode;
  children: React.ReactNode;
}) {
  const state = props.current > props.n ? "done" : props.current === props.n ? "active" : "todo";
  return (
    <li className={`step ${state}`}>
      <div className="step-num mono" aria-hidden>
        <span className="step-mark">{state === "done" ? "■" : state === "active" ? "●" : "○"}</span>
        {String(props.n).padStart(2, "0")}
      </div>
      <div className="step-body">
        <div className="step-title">
          <strong>{props.title}</strong>
          {props.action}
        </div>
        <div className="step-text">{props.children}</div>
      </div>
    </li>
  );
}

function cells(n: number, total: number) {
  const on = Math.max(0, Math.min(total, n));
  return "▮".repeat(on) + "▯".repeat(total - on);
}

function RaceMeter({ st, attacker }: { st: Extract<AttackStatus, { stage: "racing" }>; attacker: string }) {
  const base = Math.min(st.publicHeight, st.privateHeight) - 2;
  const span = Math.max(6, st.releaseAt - base + 1);
  const gap = st.privateHeight - st.publicHeight;
  return (
    <div className="race mono">
      <div className="race-row">
        <span>Public</span>
        <span className="race-cells">{cells(st.publicHeight - base, span)}</span>
        <span>
          <NumberPopIn value={`#${String(st.publicHeight).padStart(3, "0")}`} />
        </span>
      </div>
      <div className="race-row secret">
        <span>Secret</span>
        <span className="race-cells">{cells(st.privateHeight - base, span)}</span>
        <span>
          <NumberPopIn value={`#${String(st.privateHeight).padStart(3, "0")}`} />
        </span>
      </div>
      <p className="race-note">
        {gap < 0 ? (
          <>
            {attacker} is {-gap} behind.
            <br />
            Higher hashpower improves catch-up odds.
          </>
        ) : gap === 0 ? (
          <>
            Tied.
            <br />
            Secret chain must be strictly longer.
          </>
        ) : (
          <>
            {attacker} is {gap} ahead.
            <br />
            Reveals at #{String(st.releaseAt).padStart(3, "0")}.
          </>
        )}
      </p>
    </div>
  );
}
