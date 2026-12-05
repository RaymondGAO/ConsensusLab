# Related Work & Academic References

This document summarizes how **ConsensusLab** compares with existing blockchain simulators and links each protocol module to its foundational literature.

## 1. Positioning Against Existing Tools

| Existing Tool | Focus & Capabilities | How ConsensusLab Differs |
| :--- | :--- | :--- |
| [Blockchain 101 — A Visual Demo](https://ethereum.org/videos/blockchain-101-visual-demo/) (Anders Brownworth) | Educational web demo covering hashing, blocks, chains, and basic distributed PoW. | Simulates **three** consensus families (PoW, PoS, PBFT) with guided adversarial scenarios and quantitative benchmarks. |
| [BlockchainX](https://github.com/shahvandit8/blockchain-simulator) | Interactive PoW simulator with wallets and nonce iteration. | Adds Casper-lite PoS, PBFT, a full attack playground, and side-by-side cross-protocol metrics. |
| [bitsim](https://github.com/Walpurga03/bitsim) | Introductory Bitcoin-style PoW simulation. | Extends beyond PoW to cover economic finality, BFT quorums, and Byzantine fault injection. |
| [Blockchain-Simulations](https://github.com/Soloman-bhai/Blockchain-Simulations) | Independent single-protocol simulations. | Runs all protocols on one shared deterministic kernel for direct comparability. |
| [SimBlock](https://link.springer.com/chapter/10.1007/978-3-032-11355-9_13) (Aoki et al., 2019) | Academic Java discrete-event simulator for PoW/PoS network research (batch mode). | Interactive real-time browser visualization alongside PBFT, guided attacks, and browser-based reproducible sweeps. |
| [BlockSim](https://dl.acm.org/doi/10.1145/3308897.3308956) (Alharby and van Moorsel, 2019) | Python simulation framework for consensus experiments. | Bridges live visual intuition with reproducible multi-seed CSV/ZIP exports in a single client-side application. |
| Live explorers (e.g., beaconcha.in, TxStreet) | Real-time telemetry of production mainnets. | Controlled sandbox supporting deterministic replay, synthetic latency, partitions, and fault injection. |

### Key Contributions

1. **Unified Deterministic Kernel:** PoW, Casper-lite PoS, and PBFT execute on the identical virtual clock, network latency/partition model, seeded RNG, and metrics pipeline, ensuring fair cross-protocol comparisons.
2. **Interactive Adversarial Scenarios:** Guided demonstrations of 51% double-spending with live balance reversal, Casper FFG equivocation slashing, 60%/40% Nothing-at-Stake network partitions, cumulative PBFT leader faults with view changes, and the $N \ge 3f + 1$ Byzantine safety boundary.
3. **Genuine Cryptographic Verification:** Blocks are hashed via real SHA-256 digests and anchored by binary Merkle roots (`js-sha256`), verified by every honest node upon receipt.
4. **Bit-Identical Reproducibility:** Seeded PRNG ensures exact replay; the browser Web Worker and headless CLI (`pnpm bench`) share one codebase and produce identical CSV datasets.

---

## 2. Bibliography by Module (Chicago Style)

### Foundations — Distributed Consensus & Fault Models

- Bashir, Imran. 2023. *Mastering Blockchain: Inner Workings of Blockchain, from Cryptography and Decentralized Identities, to DeFi, NFTs and Web3*. 4th ed. Birmingham: Packt Publishing.
  - Taxonomy of CFT vs. BFT, $3f+1$ fault tolerance, and finality comparisons mirrored in the Evaluation Lab.
- Fischer, Michael J., Nancy A. Lynch, and Michael S. Paterson. 1985. "Impossibility of Distributed Consensus with One Faulty Process." *Journal of the ACM* 32 (2): 374–382. https://doi.org/10.1145/3149.214121.
  - Theoretical basis for why asynchronous consensus trades determinism against liveness.
- Lamport, Leslie, Robert Shostak, and Marshall Pease. 1982. "The Byzantine Generals Problem." *ACM Transactions on Programming Languages and Systems* 4 (3): 382–401.
  - Classical Byzantine fault model implemented by `src/engine/kernel/network.ts` and `src/engine/protocols/pbft.ts`.

### Proof of Work (`src/engine/protocols/pow.ts`)

- Decker, Christian, and Roger Wattenhofer. 2013. "Information Propagation in the Bitcoin Network." In *IEEE P2P 2013 Proceedings*, 1–10. IEEE.
  - Empirical relationship between network propagation delay and fork amplification.
- Eyal, Ittay, and Emin Gün Sirer. 2014. "Majority Is Not Enough: Bitcoin Mining Is Vulnerable." In *Financial Cryptography and Data Security*, 436–454. https://arxiv.org/abs/1311.0243.
  - Withhold-and-release private chain strategy modeled in the PoW double-spend scenario and 51% sweep.
- Garay, Juan, Aggelos Kiayias, and Nikos Leonardos. 2015. "The Bitcoin Backbone Protocol: Analysis and Applications." In *Advances in Cryptology — EUROCRYPT 2015*, 281–310. https://eprint.iacr.org/2014/765.pdf.
  - Common-prefix, chain-quality, and chain-growth properties reflected in convergence and fork-rate metrics.
- Nakamoto, Satoshi. 2008. "Bitcoin: A Peer-to-Peer Electronic Cash System." White paper. https://bitcoin.org/bitcoin.pdf.
  - Longest-chain rule, SHA-256 hash-puzzle mining, six-block confirmation heuristic, and double-spend analysis.

### Proof of Stake (`src/engine/protocols/pos.ts`)

- Bonneau, Joseph, Andrew Miller, Jeremy Clark, Arvind Narayanan, Joshua A. Kroll, and Edward W. Felten. 2015. "SoK: Research Perspectives and Challenges for Bitcoin and Cryptocurrencies." In *2015 IEEE Symposium on Security and Privacy*, 104–121. IEEE.
  - Survey of PoS incentive challenges, including the Nothing-at-Stake problem.
- Brown-Cohen, Jonah, Arvind Narayanan, Christos-Alexandros Psomas, and S. Matthew Weinberg. 2019. "Formal Barriers to Longest-Chain Proof-of-Stake Protocols." In *Proceedings of the 2019 ACM Conference on Economics and Computation (EC '19)*, 459–473. https://doi.org/10.1145/3328526.3329567.
  - Theoretical motivation for pairing PoS fork choice with a finality gadget and slashing conditions.
- Buterin, Vitalik, and Virgil Griffith. 2017. "Casper the Friendly Finality Gadget." *arXiv preprint* arXiv:1710.09437. https://arxiv.org/abs/1710.09437.
  - Two-consecutive-epoch $\ge 2/3$ supermajority justification/finalization and equivocation slashing rules implemented in `pos.ts`.
- Kiayias, Aggelos, Alexander Russell, Bernardo David, and Roman Oliynykov. 2017. "Ouroboros: A Provably Secure Proof-of-Stake Blockchain Protocol." In *Advances in Cryptology — CRYPTO 2017*, 357–388. https://eprint.iacr.org/2016/889.
  - Slot/epoch timing and stake-weighted proposer selection structure.
- King, Sunny, and Scott Nadal. 2012. "PPCoin: Peer-to-Peer Crypto-Currency with Proof-of-Stake." White paper.
  - Original Proof-of-Stake formulation.

### Practical Byzantine Fault Tolerance (`src/engine/protocols/pbft.ts`)

- Castro, Miguel, and Barbara Liskov. 1999. "Practical Byzantine Fault Tolerance." In *Proceedings of the Third Symposium on Operating Systems Design and Implementation (OSDI '99)*, 173–186. New Orleans: USENIX Association. https://dblp.org/rec/conf/osdi/CastroL99.html.
  - Three-phase commit (`PRE-PREPARE`, `PREPARE`, `COMMIT`), $2f+1$ quorums, $N \ge 3f+1$ safety/liveness bound, and timeout-driven view changes.

### Related Simulators

- Alharby, Maher, and Aad van Moorsel. 2019. "BlockSim: A Simulation Framework for Blockchain Systems." *ACM SIGMETRICS Performance Evaluation Review* 46 (3): 135–138. https://doi.org/10.1145/3308897.3308956.
- Aoki, Yusuke, Kai Otsuki, Takeshi Kaneko, Ryohei Banno, and Kazuyuki Shudo. 2019. "SimBlock: A Blockchain Network Simulator." In *IEEE INFOCOM 2019 — IEEE Conference on Computer Communications Workshops*, 325–329. IEEE.
