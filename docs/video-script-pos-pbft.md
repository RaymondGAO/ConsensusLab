# ConsensusLab: PoS and PBFT script (5 min)

`[ ]` = screen action, don't read aloud.

**Before recording:** `pnpm dev`. PoS tab (`#pos`): **↺ Reset**, speed **1.0**, **Slashing** on, *03 Scenarios* on **A · Slashing**. PBFT tab (`#pbft`): **Replicas = 4**, **↺ Reset**, speed **0.5**, *03 Scenarios* on **A · Bad leader**. VS Code open with `src/engine/` expanded. Terminal open in the repo.

## 1. Intro (0:00–0:40)

`[SCREEN]` Portal page, slow scroll. Then cut to the PoS lab, paused.

Every blockchain has to answer one question: when computers that don't trust each other keep copies of the same ledger, how do they agree on one history? That's consensus, and it's the hardest part of blockchain to picture from slides.

Most online demos only show Proof of Work mining. Research simulators are batch tools: configure, run, read numbers. And for Proof-of-Stake finality, we found no simulator you can play with.

So we built ConsensusLab, where you can watch protocols agree, compare them, and break them on purpose. I'll show the two labs I built: Proof of Stake and PBFT.

## 2. Engine (0:40–1:05)

`[SCREEN]` VS Code: `src/engine/kernel/`, then `protocols/pos.ts` and `protocols/pbft.ts`. Back to the PoS lab.

The simulation is pure TypeScript, separate from the interface. A shared kernel provides a virtual clock, a network with latency, crashes and partitions, and a seeded random generator, so every run replays exactly.

The blocks are real. Each block's ID is a SHA-256 hash of its parent's hash, a Merkle root of its transactions, and its header, and every node verifies it before accepting.

## 3. Proof of Stake (1:05–2:00)

`[CLICK]` **▶ Play**. `[POINT]` *04 Validators & Stake*, then the "Proposed" counts.

Proof of Stake replaces the mining race with a deposit. These four validators have locked up 32, 28, 24 and 16 coins. Each slot, a stake-weighted lottery picks the proposer, so Validator 0 proposes about twice as often as Validator 3.

`[POINT]` the ⚑ checkpoint, the 2/3 bar, then *05 Checkpoints*.

Four slots make an epoch, and its first block is a checkpoint. Following Casper FFG, when two-thirds of the stake votes for the same link, the checkpoint is **Justified**. When the next epoch is justified on top of it, it's **Finalized**: irreversible, unless a third of all stake is caught cheating.

`[WAIT]` until Epoch 1 shows **FINAL**.

Unlike Proof of Work, finality here is a definite event.

## 4. Scenario A: Slashing (2:00–2:30)

`[POINT]` *03 Scenarios → A · Slashing*. `[CLICK]` **◆ Double-vote**. `[POINT]` the Event Log, then Validator 3's card, then the header's Finalized readout.

What stops a validator from lying? Its deposit. Here Validator 3 signs two conflicting votes in the same epoch. The other validators catch it, and Validator 3 is **slashed**: half its stake is burned, 16 down to 8, and it's removed. Finality continues, because the honest validators still hold over two-thirds.

## 5. Scenario B: No penalty (2:30–3:05)

`[CLICK]` **↺ Reset**, **▶ Play**, choose **B · No penalty**. `[CLICK]` **Slashing off**.

Now slashing off. Without a penalty, voting for every branch is free. That's the nothing-at-stake problem.

`[CLICK]` **✂ Split** (button). `[POINT]` the two lanes, the stall in *05 Checkpoints*, and the countdown.

I split the network, 60% of the stake on one side, 40% on the other. Neither side has two-thirds, so finality freezes in a **Safe Stall**, rather than finalize something wrong.

`[WAIT]` for the automatic reconnect. `[POINT]` step 3's result. `[CLICK]` **Slashing on**.

When the network reconnects, validators vote for both branches for free. With slashing on, each of those votes would burn half a deposit. Slashing is what makes a vote mean something.

## 6. PBFT (3:05–3:50)

`[SWITCH TAB]` to `#pbft`. `[CLICK]` **▶ Play**. `[POINT]` the replica ring.

PBFT works differently. There's no lottery: a small, known committee votes on every block, and some members might lie.

`[POINT]` the large squares, then the dashed watched replica and the PREPARE and COMMIT meters in *04 Replicas*.

The leader proposes a block in a **PRE-PREPARE**. Each replica broadcasts **PREPARE**: "I saw this block." Then **COMMIT**: "I'm ready to write it." After two-f-plus-one matching COMMITs, the block is final. No forks, and no confirmations to wait for.

With four replicas, f is one, so three votes. Any two groups of three share an honest replica, so two different blocks can never both be final.

## 7. Scenario A: Bad leader (3:50–4:15)

`[POINT]` *03 Scenarios → A · Bad leader*. `[CLICK]` **⏻ Crash**.

What if the leader is the traitor? I crash it. Timers expire, and replicas broadcast **VIEW-CHANGE**. The new leader collects two-f-plus-one votes, announces **NEW-VIEW**, and blocks resume.

`[WAIT]` for the new leader's first block.

## 8. Scenario B: Traitors (4:15–4:35)

`[CLICK]` **↺ Restore**, choose **B · Traitors**. Drag **Faulty replicas** to 1, wait for a block.

How many traitors can it survive? With four replicas, one traitor leaves three honest votes, still a quorum.

`[DRAG]` **Faulty replicas** to 2.

Two traitors leave only two, one short, so it stalls safely. That's the Byzantine bound: you need at least three-f-plus-one replicas.

## 9. Wrap-up (4:35–5:00)

`[SCREEN]` Evaluation lab with PoS and PBFT result cards. Then the terminal running `pnpm test`, cut to the summary line.

Both labs feed a shared Evaluation lab that reruns the engines over many seeds and exports results to CSV. 108 automated tests and CI on every push check safety directly.

`[SCREEN]` Split screen: PoS finalized checkpoint and PBFT committed chain.

Proof of Work makes cheating cost electricity. Proof of Stake makes it cost your deposit. PBFT makes it require more than a third of the committee. In ConsensusLab, you break it yourself, and watch the protocol hold.