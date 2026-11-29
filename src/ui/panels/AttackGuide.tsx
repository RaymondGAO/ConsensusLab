/**
 * Guided 51% double-spend: three steps, each explaining what to watch.
 * Driven entirely by engine.attackStatus(), so it can't get out of sync.
 */
import { useState } from "react";
import type { AttackStatus } from "../../engine/protocols/pow";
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

export function AttackGuide({ sim, attackerId, victim, amount, txOn, onTurnOffTx, refresh }: Props) {
  const [note, setNote] = useState("");
  const st = sim.engine.attackStatus();
  const attacker = `miner-${attackerId}`;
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
        : "The secret chain isn't longer yet. Revealing now would change nothing, so the attacker keeps hiding. It reveals automatically when it's 2 blocks ahead.",
    );
    refresh();
  };

  return (
    <section className="panel guide" aria-labelledby="guide-title">
      <div className="guide-head">
        <h2 id="guide-title">51% double-spend attack</h2>
        <p className="muted">
          {attacker} pays {victim}, then secretly builds a longer chain where that payment never
          happened.
        </p>
      </div>

      {txOn && st.stage === "idle" && (
        <p className="hint">
          Tip: turn background trading off first, so {victim}'s balance only moves because of the
          attack.{" "}
          <button className="link" onClick={onTurnOffTx}>
            Turn it off
          </button>
        </p>
      )}

      <ol className="steps">
        <Step
          n={1}
          current={stepNo}
          title={`Pay ${victim} ${amount} coins`}
          action={
            <button className="btn primary" onClick={pay} disabled={st.stage !== "idle"}>
              Send payment
            </button>
          }
        >
          {st.stage === "payment-pending" ? (
            <>⏳ Payment is in the waiting room. Watch for a block with a gold 💸 label…</>
          ) : st.stage === "payment-confirmed" ? (
            <>
              ✅ Mined in block #{st.paymentHeight} with {st.confirmations} confirmation
              {st.confirmations === 1 ? "" : "s"}. {victim} now has {amount} more coins and thinks
              they've been paid.
            </>
          ) : (
            <>A normal payment. It goes into a block on the public chain, and {victim}'s balance goes up.</>
          )}
        </Step>

        <Step
          n={2}
          current={stepNo}
          title="Mine in secret"
          action={
            <button
              className="btn danger"
              onClick={attack}
              disabled={st.stage !== "payment-confirmed"}
              title={st.stage === "payment-pending" ? "Wait until the payment is in a block" : undefined}
            >
              Start secret mining
            </button>
          }
        >
          {st.stage === "racing" ? (
            <RaceMeter st={st} attacker={attacker} />
          ) : (
            <>
              {attacker} goes back to the block <em>before</em> the payment and starts a hidden chain.
              On that chain, the same coins go back to itself. Watch the red lane.
            </>
          )}
        </Step>

        <Step
          n={3}
          current={stepNo}
          title="Reveal the longer chain"
          action={
            <button className="btn" onClick={reveal} disabled={st.stage !== "racing"}>
              Reveal now
            </button>
          }
        >
          {st.stage === "succeeded" ? (
            <span className="bad-text">
              💥 Done. Every node switched to the longer secret chain. {victim}'s payment is gone and
              the attacker kept the coins.
            </span>
          ) : (
            <>
              Honest nodes always switch to the <strong>longest</strong> chain. They can't tell it was
              hidden. It reveals automatically 2 blocks ahead.
            </>
          )}
        </Step>
      </ol>
      {note && <p className="hint warn">{note}</p>}
    </section>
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

function Step(props: {
  n: number;
  current: number;
  title: string;
  action: React.ReactNode;
  children: React.ReactNode;
}) {
  const state = props.current > props.n ? "done" : props.current === props.n ? "active" : "todo";
  return (
    <li className={`step ${state}`}>
      <div className="step-num" aria-hidden>
        {state === "done" ? "✓" : props.n}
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

function RaceMeter({ st, attacker }: { st: Extract<AttackStatus, { stage: "racing" }>; attacker: string }) {
  const base = Math.min(st.publicHeight, st.privateHeight) - 2;
  const span = Math.max(4, st.releaseAt - base + 1);
  const pct = (h: number) => `${Math.max(4, Math.min(100, ((h - base) / span) * 100))}%`;
  const gap = st.privateHeight - st.publicHeight;
  return (
    <div className="race">
      <div className="race-row">
        <span>Public chain</span>
        <div className="bar">
          <div className="fill public" style={{ width: pct(st.publicHeight) }} />
        </div>
        <span className="mono">#{st.publicHeight}</span>
      </div>
      <div className="race-row">
        <span>Secret chain</span>
        <div className="bar">
          <div className="fill secret" style={{ width: pct(st.privateHeight) }} />
          <div className="goal" style={{ left: pct(st.releaseAt) }} title="auto-reveal" />
        </div>
        <span className="mono">#{st.privateHeight}</span>
      </div>
      <p className="small">
        {gap < 0
          ? `${attacker} is ${-gap} block${gap === -1 ? "" : "s"} behind. It mines faster, so it should catch up.`
          : gap === 0
            ? "Tied. A tie isn't enough: the secret chain must be strictly longer."
            : `${attacker} is ${gap} ahead. It reveals at #${st.releaseAt}.`}
      </p>
    </div>
  );
}
