# Proof-of-Stake Lab: presentation script

A talk track for presenting the PoS lab, about **6 minutes** plus questions.
You don't need any blockchain background: every term is explained in the script
the first time it is used, and a cheat sheet is at the end.

- **Normal text** is what you say.
- `[CLICK]`, `[POINT]` and `[WAIT]` are stage directions. Don't read them aloud.
- Times in headings are targets, not rules.

## Before you start (checklist)

1. Run `pnpm dev` and open the lab at `#pos`. Do this once before the talk, so the
   tour has already opened for this browser session.
2. Click **↺ Reset** in *01 Controls*. Time is paused at slot 3.
3. Speed is **1.0 SLOT/S**, **Slashing** is on, and *03 Scenarios* shows **A · Slashing**.
4. Optional: open the **PoW** lab in a second tab for the comparison in part 3.

---

## 1. Hook (30 s)

> Imagine a group chat where everyone keeps their own copy of a shared bank
> ledger, and there's no bank. Some members might lie. So who decides what the
> true ledger is, and when can you be sure a payment will never be undone?
>
> That question is called **consensus**, and it's what every blockchain has to
> answer. Today I'll show one answer, **Proof of Stake**, running live.

## 2. What a blockchain is (45 s)

> A blockchain is a **shared notebook of payments**. Each page is called a
> **block**. Every block carries a fingerprint, called a **hash**, of the block
> before it. If anyone changes an old page, its fingerprint changes, and every
> page after it stops matching. So you can't quietly rewrite history.

`[POINT]` at the blocks in *02 Slots & Checkpoints*.

> Each box here is a real block. The short code at the bottom is the start of
> its real SHA-256 fingerprint.

`[CLICK]` a block to open its card. `[POINT]` at **Hash**, **Parent** and **Merkle root**.

> The card shows this block's fingerprint, its parent's fingerprint, and a
> summary fingerprint of all its payments, called the Merkle root.

Press **Escape** to close the card.

## 3. The problem PoS solves, compared with PoW (30 s)

> Two questions remain: **who writes the next page**, and **when is a page final**?
>
> Bitcoin's answer is **Proof of Work**: computers race to solve a puzzle, and
> the winner writes the page. A page is only "probably safe" after several more
> are added on top. The race also burns a lot of electricity. That's our other
> lab.
>
> **Proof of Stake** replaces the race with a **deposit**.

## 4. How Proof of Stake works (75 s)

`[POINT]` at *04 Validators & Stake*.

> These four are **validators**: the members who maintain the notebook. Each one
> locked up coins as a deposit, called **stake**: 32, 28, 24 and 16.

`[CLICK]` **▶ Play**. `[POINT]` at the slot numbers along the top of the timeline.

> Time is divided into **slots**: one turn every half second in this model. In
> each slot, a **lottery weighted by stake** picks one validator to write, or
> **propose**, the next block. Validator 0 has twice Validator 3's stake, so it
> wins about twice as often.

`[POINT]` at "Proposed n blocks" on the validator cards.

> Everyone else **votes**, which is called **attesting**, on which block they
> think is correct. Four slots make an **epoch**.

`[POINT]` at the `⚑ CHECKPOINT` flag.

> The first block of each epoch is a **checkpoint**. There are two rules.
>
> 1. When validators holding **two-thirds of all stake** vote for a checkpoint,
>    it becomes **Justified**.

`[POINT]` at the **2/3 meter** under the validator cards.

> 2. When the **next** epoch is also justified, the earlier checkpoint becomes
>    **Finalized**: permanent, never reversed.

`[WAIT]` until a block turns green and shows **FINAL**. `[POINT]` at it and at *05 Checkpoints*.

> There it is. Within about two epochs, a few seconds here, this page can never
> be torn out. In Proof of Work you could only wait and hope.

## 5. Demo A: the cheater gets slashed (60 s)

> What stops a validator from lying? Its deposit.

`[POINT]` at *03 Scenarios → A · Slashing*. Step 01 is already ticked.

> Validator 3 is going to **double-vote**: sign two votes for two *different*
> checkpoints in the same epoch. It's like signing two contracts that
> contradict each other.

`[CLICK]` **◆ Double-vote**. `[POINT]` at the Event Log, then at Validator 3's card.

> The other validators compare the two signed votes and see the contradiction.
> Validator 3 is **slashed**: half its deposit is burned, here 16 down to 8,
> and it is removed from the validator set. Its old blocks are now outlined in
> red.

`[POINT]` at the 2/3 meter and the Finalized readout in the header.

> The network doesn't even slow down. The honest validators still hold far more
> than two-thirds of the stake, so finality keeps advancing. Cheating cost real
> money and achieved nothing.

## 6. Demo B: why the penalty matters (60 s)

`[CLICK]` **↺ Reset**, then **▶ Play**. `[CLICK]` **B · No penalty** in *03 Scenarios*.

> Now let's take the penalty away.

`[CLICK]` **Slashing off**.

> With no penalty, voting for *every* competing version is free, so validators
> back all sides "just in case". This is called the **nothing-at-stake**
> problem.

`[CLICK]` **✂ Split**. `[POINT]` at the lower lane of the timeline and the Checkpoints list.

> I've cut the network in two. Validators 0 and 1 hold 60% of the stake;
> 2 and 3 hold 40%. Each side keeps writing its own branch, but neither side
> reaches two-thirds, so **finality freezes**. Watch the Checkpoints list say
> *Stalled* and the meter stop below the line. The system refuses to finalize
> anything it can't be sure of. That's safety over speed.

`[WAIT]` about 5 slots for the automatic reconnect. `[POINT]` at step 03's result.

> When the network reconnects, everyone sees both branches. With no penalty,
> validators voted for both: the lab counts those **free double votes**. One
> branch wins, the other is dropped, and finality resumes.

`[CLICK]` **Slashing on**.

> With slashing back on, each of those double votes would burn half a deposit.
> **Slashing is what makes a vote mean something.**

## 7. What we built (30 s)

> Under the hood:
>
> - Every hash is **real SHA-256**, and every number on screen comes straight
>   from the simulation engine. Nothing is animated for show.
> - PoW, PoS and the third protocol, PBFT, run on **one shared simulation core**:
>   the same clock, network model and random-number generator.
> - Every run is **seeded**, so the same settings replay exactly the same way.
> - Both scenarios have **automated tests**: 79 tests in total, all passing.

## 8. Takeaway (15 s)

> Proof of Work makes cheating **expensive in electricity**. Proof of Stake makes
> cheating **expensive in deposits**, and in exchange it gives *real* finality:
> two-thirds of the stake, two epochs in a row, and the page is permanent.
>
> Thank you. Happy to take questions.

---

## Q&A cheat sheet

**"Why two-thirds and not half?"**
With two-thirds, any two groups that each finalize something must overlap by at
least one-third of the stake. Those overlapping validators would have voted for
both sides, and that is exactly what slashing catches. With one half, the overlap
can be zero.

**"Can't a rich validator just take over?"**
Only with two-thirds of all stake, which would have to be bought at market price.
And if it cheats, it loses its deposit. In our demo the largest validator holds
32%, so it can't finalize anything alone.

**"Why did finality stall in Demo B? Wasn't that the nothing-at-stake part?"**
The stall comes from the split: neither half holds two-thirds. Nothing-at-stake
shows up when the network reconnects, as free double votes across both branches.
In this simplified model it doesn't make the stall longer. The point is that
without slashing, those votes cost nothing.

**"Is this how Ethereum works?"**
It's a simplified version of the same idea, called Casper FFG: checkpoints,
two-thirds of stake, justified then finalized, and slashing for double votes.
Real Ethereum has hundreds of thousands of validators, 32 slots per epoch, and
more detailed rewards and penalties.

**"What happens if a validator just goes offline?"**
Its slot is skipped, shown as `MISSED`. If more than one-third of the stake is
offline, the rest can't reach two-thirds, so finality pauses until enough
validators come back. Our engine tests cover this case.

---

## Glossary (one line each)

| Term | Plain meaning |
|---|---|
| Block | One page of the shared payment notebook. |
| Hash | A fingerprint of a block's contents; any change makes a new fingerprint. |
| Validator | A member who maintains the notebook and has a deposit locked. |
| Stake | That deposit. It sets how often you propose and how much your vote weighs. |
| Slot | One turn (0.5 s here); one validator may propose a block. |
| Epoch | A group of 4 slots. |
| Attest / vote | A signed statement: "I think this checkpoint is correct." |
| Checkpoint | The first block of an epoch; the thing validators vote on. |
| Justified | Validators holding two-thirds of stake voted for it. |
| Finalized | Justified, and the next epoch was justified too. Permanent. |
| Equivocation / double vote | Signing two contradicting votes in the same epoch. |
| Slashing | Burning part of a cheater's deposit and removing it from the validator set. |
| Nothing-at-stake | Without penalties, voting for every branch is free, so validators do it. |
| Fork | Two competing versions of the chain at the same time. |
