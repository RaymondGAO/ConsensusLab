# PBFT Lab: presentation script

A talk track for presenting the PBFT lab, about **6 minutes** plus questions.
You don't need any blockchain background. Every term is explained in the script
the first time it is used, and a cheat sheet is at the end.

- **Normal text** is what you say.
- `[CLICK]`, `[POINT]` and `[WAIT]` are stage directions. Don't read them aloud.
- Times in headings are targets, not rules.

## Before you start (checklist)

1. Run `pnpm dev` and open the lab at `#pbft`. Do this once before the talk, so
   the tour has already opened for this browser session.
2. In *01 Controls*, set **Replicas** to **4** and click **↺ Reset**. Time is
   paused with one block already final.
3. Speed is **0.5 ×**. *03 Scenarios* shows **A · Bad leader**.
4. Optional: have the **PoW** and **PoS** labs open in other tabs for the
   comparison in part 3.

---

## 1. Hook (30 s)

> Picture a board of directors that must sign off on every payment. There's no
> CEO who can overrule them. And one of the directors might be a traitor who
> lies, stalls or tells different people different things.
>
> How many traitors can the board survive and still agree on the truth? And when
> they do agree, can the decision ever be undone?
>
> That's the question **PBFT** answers. PBFT stands for *Practical Byzantine
> Fault Tolerance*. "Byzantine" just means "might lie".

## 2. A blockchain in 20 seconds (20 s)

> A blockchain is a **shared notebook of payments**. Each page is a **block**,
> and each block carries a **fingerprint**, called a hash, of the page before it.
> Change an old page and every fingerprint after it stops matching.

`[POINT]` at the committed chain along the bottom of *02 Replicas & Messages*.

## 3. How PBFT differs from PoW and PoS (40 s)

> In **Proof of Work**, anyone can join, and computers race to solve a puzzle.
> In **Proof of Stake**, anyone with a deposit can join, and a lottery picks the
> writer.
>
> PBFT is different. The committee is **small and fixed**, and everyone knows who
> is on it. The members are called **replicas**. One of them is the **leader**
> (the textbook word is *primary*). There's no race and no lottery: just a vote.
>
> The payoff is that a block is **final the moment it's written**. There are no
> forks and no waiting. Every green block here can never be undone.

## 4. The three rounds, live (80 s)

`[POINT]` at the ring of four replicas.

> These are four replicas. R0, marked **LEADER**, proposes every block. The
> faint lines show that every replica can talk to every other one.

`[CLICK]` **▶ Play**. `[POINT]` at the flying squares, then at the ladder on the right. Use the legend under the canvas if you forget a colour.

> Every square is one message. Everyone talks to everyone, which is a lot of
> squares, so the lab **watches one replica**: R1, the one in the dashed frame.
> Messages arriving at R1 fly bold; all the other traffic is drawn as faint
> dots. Each block takes three rounds:
>
> 1. **PRE-PREPARE**, the big black squares: the leader sends the proposed block
>    to everyone.
> 2. **PREPARE**, the small black squares: every replica checks the block and
>    tells *everyone else* "I saw the same block". Watch them land on R1.
> 3. **COMMIT**, the green squares: once a replica has heard enough matching
>    PREPAREs, it tells everyone "I'm ready to write it". Once it hears enough
>    COMMITs, the block is final.

`[POINT]` at the vote cells and the line in the PREPARE row. They count the votes R1 has received.
You can click any other replica to watch it instead.

> "Enough" is this line: **2f + 1**. Here **f** is the number of traitors the
> committee is built to survive. Four replicas survive **one** traitor, so
> they need **three** matching votes.
>
> Why does four survive only one? The traitor can lie, and some honest messages
> can be slow. You need enough honest votes to outvote the traitor even then.
> That's the rule **N ≥ 3f + 1**: survive 1 traitor with 4, 2 traitors with 7.

`[POINT]` at the *05 Rounds* list.

> Each block here took under half a second, from proposal to final.

## 5. Demo A: the bad leader (60 s)

> What if the leader is the traitor?

`[CLICK]` **⏻ Crash** in *03 Scenarios*. `[POINT]` at R0 turning red and dashed.

> I've crashed the leader. No more proposals. The other replicas wait, and
> nothing arrives.

`[WAIT]` about 5 seconds, until the ladder shows **VIEW CHANGE**.

> When the timer runs out, they vote to replace the leader. That's a **view
> change**. The next replica in line, R1, collects three votes and takes over.

`[POINT]` at the **LEADER** chip, now on R1, the new blocks, and the result line.

> Blocks resume. The result line confirms there are no conflicting blocks: safety
> held. The other buttons work the same way. A leader that **lies** sends a
> forged block whose fingerprint doesn't match, and a **two-faced** leader sends
> different blocks to different replicas. Either way, it gets replaced.

`[CLICK]` **↺ Restore**.

## 6. Demo B: how many traitors? (70 s)

`[CLICK]` **B · Traitors**.

> Now let's find the breaking point. Traitors here send fake votes that never
> match the real block.

`[CLICK]` **1** on the *Faulty replicas* meter. `[WAIT]` for two blocks.

> One traitor, f = 1. Its red squares fly around, but three honest replicas
> still agree. Blocks keep coming.

`[CLICK]` **2**.

> Two traitors, one more than f. Only two honest replicas are left, and three
> votes are needed.

`[POINT]` at the ladder stuck below the line, the red **STALLED** cube and the result line.

> The committee **stops**. It doesn't write a wrong block. It refuses to write
> anything. PBFT chooses safety over speed.

`[CLICK]` **N = 7**, then **3** on the meter. `[POINT]` at PREPARE **4/5**.

> Same experiment with seven replicas. Seven survive two traitors and need five
> votes. With three traitors, only four honest votes are left: four out of five.
> Stuck again, exactly at the boundary **N ≥ 3f + 1** predicts.

## 7. The cost: everyone talks to everyone (30 s)

`[POINT]` at **Messages** in the header while seven replicas run.

> Here's the catch. With 4 replicas, one block takes 27 messages. With 7, it
> takes 90. The number grows with the **square** of the committee size, because
> everyone talks to everyone.
>
> That's why PBFT is used for small committees of known members, like between
> banks, and not for thousands of anonymous miners.

## 8. Under the hood (30 s)

> Nothing here is animated for show. Each square is a real message in a
> simulated network:
>
> - A **fake clock** keeps a to-do list: "at 150 ms, replica 2 receives a vote".
>   That's why we can pause and slow it down.
> - A **fake network** delivers messages after a delay and can crash replicas.
> - The **fingerprints are real SHA-256**. That's how a forged block gets caught.
> - Every run is **seeded**, so it replays exactly. PoW, PoS and PBFT run on the
>   **same** clock and network code, with 102 automated tests.

## 9. Takeaway (15 s)

> Proof of Work makes cheating cost electricity. Proof of Stake makes it cost a
> deposit. PBFT makes it **impossible to outvote the honest majority**, as long
> as fewer than a third of members are traitors. In exchange, every block is
> final instantly.
>
> Thank you. Happy to take questions.

---

## Q&A cheat sheet

**"Why 3f + 1 and not 2f + 1 replicas?"**
f traitors might not vote, so you can only wait for N − f votes. Among those,
up to f may still be traitors. The honest votes you collect must outnumber the
traitors, and any two quorums must share at least one honest replica, or two
groups could finalize different blocks. Both conditions hold exactly when
N ≥ 3f + 1.

**"Why two voting rounds and not one?"**
PREPARE makes sure everyone saw the *same* block. COMMIT makes sure enough
replicas *know* that everyone saw it, so the block survives even if the leader
is replaced right after.

**"What if the network splits in half?"**
Neither half has 2f + 1 replicas, so both halves stall. Nothing wrong gets
written. When the network reconnects, they catch up. The engine tests cover
this case.

**"Can PBFT fork like Bitcoin?"**
No. A block needs 2f + 1 matching COMMITs, and two different blocks can't both
get that with at most f traitors. You can see this live: the result lines check
for conflicting blocks and never find one.

**"Is this used in real systems?"**
Its ideas are used in permissioned blockchains such as Hyperledger Fabric
variants, and in newer protocols like Tendermint and HotStuff, which reduce the
message cost.

**"Why are the messages so evenly timed?"**
The lab keeps network delay variation small (8 ms). The simulation engine
drops votes that arrive for a leader change a replica hasn't processed yet.
With larger variation, a vote can overtake the leader-change message and get
lost. Real PBFT keeps such votes for later. It's a known simplification,
noted in our plan.

---

## Glossary (one line each)

| Term | Plain meaning |
|---|---|
| Replica | One member of the committee; each keeps a full copy of the notebook. |
| Primary / leader | The replica that proposes the next block in the current view. |
| View | One leader's term. A view change means a new leader. |
| PRE-PREPARE | The leader's proposal: "here is block #n". |
| PREPARE | "I saw the same block #n", sent to everyone. |
| COMMIT | "I'm ready to write block #n", sent to everyone. |
| f | How many traitors the committee survives: f = (N − 1) / 3, rounded down. |
| Quorum (2f + 1) | The number of matching votes needed in each round. |
| Byzantine fault | A replica that crashes, stays silent, lies or says different things to different replicas. |
| View change | Replacing a leader that failed to deliver a valid block in time. |
| Safety | Never finalizing two different blocks at the same height. |
| Liveness | Keeping on finalizing new blocks. PBFT gives this up when more than f replicas are faulty. |
