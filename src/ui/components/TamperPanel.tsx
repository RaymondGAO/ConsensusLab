/**
 * Minimalist inline tamper inspection UI shared by PoS and PBFT block cards.
 * Matches PoW's ChainCanvas tamper controls (`lab.css` classes) while staying compact.
 */
import { useEffect, useRef, useState } from "react";
import type { Block, BlockTamperReport } from "../../engine/kernel/types";
import { shortHash } from "../colors";
import type { BrokenLinkInfo } from "../sim/tamper";

const MAX_TAMPER_AMOUNT = 1_000_000;

export interface TamperCardActions {
  pauseForEdit: () => void;
  applyTamper: (blockId: string, txIndex: number, amount: number) => void;
  restoreBlock: (blockId: string) => void;
  restoreAllTampers: () => void;
}

export function TamperHashRows({
  block,
  tamperReport,
  brokenAncestor,
}: {
  block: Block;
  tamperReport: BlockTamperReport | null;
  brokenAncestor: BrokenLinkInfo | null;
}) {
  const root = typeof block.extra.merkleRoot === "string" ? block.extra.merkleRoot : null;
  return (
    <>
      {tamperReport ? (
        <>
          <dt>Hash (stored)</dt>
          <dd className="mono muted-strike">{shortHash(block.id, 10, 6)}</dd>
          <dt>Recomputed</dt>
          <dd className="mono bad-val">
            {shortHash(tamperReport.recomputedHash, 10, 6)} <span className="bad-tag">≠ mismatch</span>
          </dd>
        </>
      ) : (
        <>
          <dt>Hash</dt>
          <dd>{shortHash(block.id, 10, 6)}</dd>
        </>
      )}
      {block.parent && (
        <>
          <dt>Parent</dt>
          <dd className={brokenAncestor ? "bad-val" : undefined}>
            {shortHash(block.parent, 10, 6)}
            {brokenAncestor && <span className="bad-tag">broken link</span>}
          </dd>
        </>
      )}
      {tamperReport ? (
        <>
          <dt>Merkle root</dt>
          <dd className="merkle-diff">
            <span className="muted-strike">{shortHash(tamperReport.originalMerkleRoot, 8, 5)}</span>
            <span className="bad-val">→ {shortHash(tamperReport.tamperedMerkleRoot, 8, 5)}</span>
          </dd>
        </>
      ) : root ? (
        <>
          <dt>Merkle root</dt>
          <dd>{shortHash(root, 10, 6)}</dd>
        </>
      ) : null}
    </>
  );
}

export function TamperBlockFooter({
  block,
  pinned,
  valid,
  tamperReport,
  brokenAncestor,
  hasAnyTamper,
  emptyLabel,
  actions,
}: {
  block: Block;
  pinned: boolean;
  valid: { valid: boolean; error: string };
  tamperReport: BlockTamperReport | null;
  brokenAncestor: BrokenLinkInfo | null;
  hasAnyTamper: boolean;
  /** Shown when a non-genesis block has no user payments ("Reward only" in PoS, "None" in PBFT). */
  emptyLabel: string;
  actions: TamperCardActions;
}) {
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setEditingIdx(null);
    setDraft("");
    setErr(null);
  }, [block.id, pinned]);

  useEffect(() => {
    if (editingIdx !== null) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editingIdx]);

  if (block.parent === null) return null;

  const isTampered = tamperReport !== null;
  const isBroken = !isTampered && brokenAncestor !== null;
  const canEdit = pinned;
  const padH = (h: number) => `#${String(h).padStart(3, "0")}`;

  const startEdit = (idx: number, currentAmount: number) => {
    actions.pauseForEdit();
    setEditingIdx(idx);
    setDraft(String(currentAmount));
    setErr(null);
  };

  const submitEdit = (idx: number) => {
    const trimmed = draft.trim();
    const parsed = Number(trimmed);
    const minVal = block.txs.length === 0 ? 1 : 0;
    if (!trimmed || !Number.isFinite(parsed) || parsed < minVal || parsed > MAX_TAMPER_AMOUNT) {
      setErr(`Enter ${minVal}–${MAX_TAMPER_AMOUNT.toLocaleString()}.`);
      return;
    }
    actions.applyTamper(block.id, idx, parsed);
    setEditingIdx(null);
    setDraft("");
    setErr(null);
  };

  const shownTxs = block.txs.slice(0, 4);
  const forgedDiff = block.txs.length === 0 ? tamperReport?.edits[0] ?? null : null;

  return (
    <>
      {isTampered ? (
        <div className="tamper-callout" role="status">
          <p className="tamper-callout-title">✗ verifyBlock(): {tamperReport.verification.error}</p>
          <p className="tamper-callout-sub">
            {tamperReport.brokenDescendants.length === 0
              ? "No descendant blocks yet"
              : `${tamperReport.brokenDescendants.length} descendant block${tamperReport.brokenDescendants.length === 1 ? "" : "s"} broken`}
            {" · Honest nodes reject this block."}
          </p>
        </div>
      ) : isBroken && brokenAncestor ? (
        <div className="tamper-callout" role="status">
          <p className="tamper-callout-title">
            ⊘ Broken chain: ancestor {padH(brokenAncestor.ancestorHeight)} was tampered.
          </p>
          <p className="tamper-callout-sub">
            Parent hash link is invalidated downstream even though this block&apos;s own contents are intact.
          </p>
        </div>
      ) : (
        <p className={`small ${valid.valid ? "good" : "bad"}`}>
          {valid.valid
            ? pinned
              ? "✓ Valid hash · Click Tamper below to test immutability."
              : "✓ Valid hash · Click block to pin or tamper."
            : `✗ ${valid.error}`}
        </p>
      )}

      <div className="tx-list">
        {block.txs.length === 0 ? (
          canEdit && editingIdx === 0 ? (
            <form
              className="tx-edit-form"
              onSubmit={(e) => {
                e.preventDefault();
                submitEdit(0);
              }}
            >
              <div className="tx-edit-head">
                <span>forged → attacker</span>
                <span className="muted mono">orig 0</span>
              </div>
              <div className="tx-edit-controls">
                <input
                  ref={inputRef}
                  type="number"
                  min={1}
                  max={MAX_TAMPER_AMOUNT}
                  step="any"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      e.stopPropagation();
                      setEditingIdx(null);
                    }
                  }}
                  aria-label="Forged transaction amount"
                />
                <button type="submit" className="tx-tamper-btn is-apply">
                  Apply
                </button>
                <button type="button" className="tx-tamper-btn" onClick={() => setEditingIdx(null)}>
                  Cancel
                </button>
              </div>
              {err && <span className="tx-edit-err">{err}</span>}
            </form>
          ) : (
            <div className={`tx-row ${forgedDiff ? "is-tampered" : ""}`}>
              {forgedDiff ? (
                <span>
                  forged → attacker{" "}
                  <strong className="mono bad-val">+{forgedDiff.tamperedAmount}</strong>
                </span>
              ) : (
                <span className="muted">{emptyLabel}</span>
              )}
              {canEdit && (
                <span className="tx-row-actions">
                  {forgedDiff ? (
                    <button
                      type="button"
                      className="tx-tamper-btn"
                      onClick={() => actions.restoreBlock(block.id)}
                    >
                      Undo
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="tx-tamper-btn"
                      onClick={() => startEdit(0, 50)}
                    >
                      Tamper
                    </button>
                  )}
                </span>
              )}
            </div>
          )
        ) : (
          <>
            {shownTxs.map((t, idx) => {
              const isCoinbase = t.from === "COINBASE";
              const diff = tamperReport?.edits.find((e) => e.txIndex === idx);
              const fmt = (n: number) => (isCoinbase ? `+${n}` : String(n));
              const label = isCoinbase ? `Reward → ${t.to}` : `${t.from} → ${t.to}`;

              if (canEdit && editingIdx === idx) {
                return (
                  <form
                    key={t.id}
                    className="tx-edit-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      submitEdit(idx);
                    }}
                  >
                    <div className="tx-edit-head">
                      <span>{label}</span>
                      <span className="muted mono">orig {fmt(t.amount)}</span>
                    </div>
                    <div className="tx-edit-controls">
                      <input
                        ref={inputRef}
                        type="number"
                        min={0}
                        max={MAX_TAMPER_AMOUNT}
                        step="any"
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") {
                            e.stopPropagation();
                            setEditingIdx(null);
                          }
                        }}
                        aria-label={`Tamper amount for ${label}`}
                      />
                      <button type="submit" className="tx-tamper-btn is-apply">
                        Apply
                      </button>
                      <button type="button" className="tx-tamper-btn" onClick={() => setEditingIdx(null)}>
                        Cancel
                      </button>
                    </div>
                    {err && <span className="tx-edit-err">{err}</span>}
                  </form>
                );
              }

              return (
                <div key={t.id} className={`tx-row ${diff ? "is-tampered" : ""}`}>
                  <span>
                    {label}{" "}
                    {diff ? (
                      <span className="mono">
                        <span className="muted-strike">{fmt(diff.originalAmount)}</span>{" "}
                        <strong className="bad-val">→ {fmt(diff.tamperedAmount)}</strong>
                      </span>
                    ) : (
                      <strong className="mono">{fmt(t.amount)}</strong>
                    )}
                  </span>
                  {canEdit && (
                    <span className="tx-row-actions">
                      {diff && (
                        <button
                          type="button"
                          className="tx-tamper-btn"
                          onClick={() => actions.applyTamper(block.id, idx, t.amount)}
                        >
                          Undo
                        </button>
                      )}
                      <button
                        type="button"
                        className="tx-tamper-btn"
                        onClick={() => startEdit(idx, diff ? diff.tamperedAmount : t.amount)}
                      >
                        Tamper
                      </button>
                    </span>
                  )}
                </div>
              );
            })}
            {block.txs.length > shownTxs.length && (
              <span className="muted small">+{block.txs.length - shownTxs.length} more transactions</span>
            )}
          </>
        )}
      </div>

      {canEdit && (isTampered || isBroken) && (
        <div className="tamper-footer">
          {isTampered && (
            <button
              type="button"
              className="tx-tamper-btn is-restore"
              onClick={() => actions.restoreBlock(block.id)}
            >
              ↺ Restore {padH(block.height)}
            </button>
          )}
          {isBroken && brokenAncestor && (
            <button
              type="button"
              className="tx-tamper-btn is-restore"
              onClick={() => actions.restoreBlock(brokenAncestor.ancestorId)}
            >
              ↺ Restore {padH(brokenAncestor.ancestorHeight)}
            </button>
          )}
          {hasAnyTamper && (
            <button
              type="button"
              className="tx-tamper-btn"
              onClick={() => actions.restoreAllTampers()}
            >
              Restore all
            </button>
          )}
        </div>
      )}
    </>
  );
}
