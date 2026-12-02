/**
 * Centered sharp-bordered "Payment Reversed" modal card matching OnboardingTour.
 * Triggered when the simulation emits a `reversed` fx event after a successful
 * 51% double-spend attack — clearly explains the chain reorganization using
 * real run metrics and unified <StreamingText /> word-by-word reveal.
 */
import { useCallback, useEffect, useState } from "react";
import type { SimController } from "../sim/controller";
import { StreamingText } from "./StreamingText";
import { TermButton } from "./Term";

interface ReversalSummary {
  secretHeight: number;
  oldPublicHeight: number;
  reorgDepth: number;
  victimBalance: number;
}

const REVERSAL_BODY =
  "Miner 3 released a longer private branch that replaced the public chain. Honest miners automatically switched to the heavier history, turning the blocks that confirmed Bob's payment into orphans and erasing the 100-coin transfer.";

export function ReversalOverlay({ sim }: { sim: SimController }) {
  const [summary, setSummary] = useState<ReversalSummary | null>(null);
  const [exiting, setExiting] = useState(false);
  const [instantReveal, setInstantReveal] = useState(false);
  const [bodyComplete, setBodyComplete] = useState(false);

  const dismiss = useCallback(() => {
    setExiting(true);
    window.setTimeout(() => {
      setSummary(null);
      setExiting(false);
      setInstantReveal(false);
      setBodyComplete(false);
    }, 260);
  }, []);

  const revealOrDismiss = useCallback(() => {
    if (!bodyComplete && !instantReveal) {
      setInstantReveal(true);
      setBodyComplete(true);
      return;
    }
    dismiss();
  }, [bodyComplete, instantReveal, dismiss]);

  useEffect(() => {
    let lastReversalT = performance.now();

    const off = sim.onFrame(() => {
      for (const e of sim.fx) {
        if (e.kind === "reversed" && e.realT > lastReversalT) {
          lastReversalT = e.realT;
          const reorgFx = [...sim.fx].reverse().find((x) => x.kind === "reorg");
          const reorgDepth = reorgFx && reorgFx.kind === "reorg" ? reorgFx.depth : 1;
          const victimBalance = sim.engine.balancesAt(0).get(sim.victim) ?? 0;
          const winningHeight = sim.engine.headOf(0)?.height ?? 0;

          setExiting(false);
          setInstantReveal(false);
          setBodyComplete(false);
          setSummary({
            secretHeight: winningHeight,
            oldPublicHeight: Math.max(0, winningHeight - 1),
            reorgDepth,
            victimBalance,
          });
        }
      }
    });

    return off;
  }, [sim]);

  useEffect(() => {
    if (!summary) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        dismiss();
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        revealOrDismiss();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [summary, dismiss, revealOrDismiss]);

  if (!summary) return null;

  const statsVisible = bodyComplete || instantReveal;

  return (
    <div
      className={`reversal-overlay ${exiting ? "is-exiting" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="reversal-card-title"
      onClick={dismiss}
    >
      <div className="reversal-backdrop" aria-hidden />
      <article
        className="reversal-card"
        onClick={(e) => {
          e.stopPropagation();
          if (!bodyComplete && !instantReveal) {
            setInstantReveal(true);
            setBodyComplete(true);
          }
        }}
      >
        <div className="tour-card-top">
          <span className="tour-section mono">03 · 51% ATTACK SUCCEEDED</span>
          <button
            type="button"
            className="tour-skip"
            onClick={(e) => {
              e.stopPropagation();
              dismiss();
            }}
            aria-label="Close reversal summary"
          >
            ×
          </button>
        </div>

        <h2 id="reversal-card-title" className="reversal-card-title">
          Payment Reversed
        </h2>

        <p className="reversal-card-body">
          <StreamingText
            text={REVERSAL_BODY}
            active={!exiting}
            delayMs={180}
            gapMs={42}
            instant={instantReveal}
            onComplete={() => setBodyComplete(true)}
          />
        </p>

        <dl className={`reversal-stats mono ${statsVisible ? "is-shown" : ""}`}>
          <div>
            <dt>Winning Branch</dt>
            <dd>#{String(summary.secretHeight).padStart(3, "0")}</dd>
          </div>
          <div>
            <dt>Orphaned Blocks</dt>
            <dd>{summary.reorgDepth}</dd>
          </div>
          <div>
            <dt>Bob&apos;s Balance</dt>
            <dd className="red-text">{summary.victimBalance} coins</dd>
          </div>
        </dl>

        <div className="reversal-card-foot">
          <span className="tour-hint mono">
            {statsVisible ? "Click outside or press Esc to close" : "Click card to reveal all"}
          </span>
          <TermButton
            variant="danger"
            onClick={(e) => {
              e.stopPropagation();
              dismiss();
            }}
          >
            Inspect Chain
          </TermButton>
        </div>
      </article>
    </div>
  );
}
