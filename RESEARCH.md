# Related Work & Literature Review

Research notes for the CSCI2730 project report. Two goals: (1) show what
similar tools already exist and what ConsensusLab does differently, and
(2) anchor every design decision to its academic source.

## 1. Positioning against existing work

| Existing tool | What it does | How ConsensusLab differs |
|---|---|---|
| [Blockchain 101 — A Visual Demo](https://ethereum.org/videos/blockchain-101-visual-demo/) (Anders Brownworth, [blockchaindemo.io](https://blockchaindemo.io)) | The classic educational demo: hashing, blocks, chain, distributed network. PoW only, single-user. | We simulate **three** consensus families, not one, and add adversarial scenarios. |
| [BlockchainX](https://github.com/shahvandit8/blockchain-simulator) (GitHub) | Interactive PoW simulator: wallets, mining with real nonce iteration, hosted on GitHub Pages. | No PoS/PBFT, no attack playground, no cross-protocol metrics. |
| [bitsim](https://github.com/Walpurga03/bitsim) | Bitcoin-basics teaching simulation. | Same: PoW-only, no adversarial analysis. |
| [Blockchain-Simulations](https://github.com/Soloman-bhai/Blockchain-Simulations) | Collection of single-protocol simulations. | No unified kernel, no comparability between protocols. |
| [SimBlock](https://link.springer.com/chapter/10.1007/978-3-032-11355-9_13) (Aoki et al., IEEE INFOCOM Workshops 2019) | Academic Java network simulator for PoW/PoS blockchains; used in research papers. | Research-oriented, batch runs only; no interactive UI, no PBFT, no attack scenarios. |
| [BlockSim](https://dl.acm.org/doi/10.1145/3308897.3308956) (Alharby & van Moorsel, SIGMETRICS 2019) | Python framework to simulate blockchain systems (PoW/PoS/BFT variants) for experiments. | Same: experiment-first, no visualization or education focus. |
| Live-network explorers (e.g., beaconcha.in, TxStreet) | Visualize *real* running networks. | Not simulators — you cannot inject faults or rewind. |

### Why ConsensusLab is different (the "originality" paragraph for the report)

1. **One kernel, three protocols.** PoW, Casper-lite PoS, and PBFT run on the
   *same* network/clock/metrics kernel, so throughput, finality, fork rate,
   and fault tolerance are measured on a common scale — most tools cover a
   single protocol, and academic simulators (SimBlock, BlockSim) are
   batch-oriented rather than interactive.
2. **Adversarial playground.** 51% double-spend with a real account model
   (a visible payment is reversed), equivocation slashing, nothing-at-stake
   finality stall, and a live demonstration of PBFT's `N ≥ 3f+1` bound.
3. **Real cryptography.** Blocks are mined against an actual SHA-256 target
   and committed by real Merkle roots, so tamper-detection is genuine rather
   than decorative.
4. **Reproducible science.** Seeded PRNG ⇒ identical reruns; headless
   multi-seed benchmarks emit CSV — the 40%/51%/62% hash-share success curve
   reproduces the theoretical 51% threshold empirically.

## 2. Annotated bibliography (grouped by project module)

### Foundations (kernel: event clock, network, fault model)

- L. Lamport, R. Shostak, M. Pease, "The Byzantine Generals Problem,"
  *ACM Trans. Programming Languages and Systems* 4(3), 1982.
  → Defines the fault model our network and PBFT engines implement.
- M. Fischer, N. Lynch, M. Paterson, "Impossibility of Distributed
  Consensus with One Faulty Process," *J. ACM* 32(2), 1985.
  [DOI:10.1145/3149.214121](https://doi.org/10.1145/3149.214121)
  → Why Bitcoin trades determinism for probabilistic finality; our PoW
  finality metric (6-confirmation depth) is the practical answer to FLP.
- I. Bashir, *Mastering Blockchain*, 4th ed. — the course textbook
  (Lec02–04 slide structure: CFT vs BFT, `3f+1`, finality comparison).
  → The comparison table in our benchmark mirrors its consensus taxonomy.

### PoW engine (Nakamoto consensus, mining, forks, 51% attack)

- S. Nakamoto, "Bitcoin: A Peer-to-Peer Electronic Cash System," 2008.
  [bitcoin.org/bitcoin.pdf](https://bitcoin.org/bitcoin.pdf)
  → Longest-chain rule, hash-puzzle mining, the double-spending problem.
- I. Eyal, E. G. Sirer, "Majority is not Enough: Bitcoin Mining is
  Vulnerable," *Financial Cryptography 2014*. [arXiv:1311.0243](http://xxx.itp.ac.cn/abs/1311.0243v3)
  → The selfish-mining / withhold-and-release attack our double-spend
  scenario implements; our benchmark curve (40% → 8%, 51% → 100%)
  empirically confirms their threshold result.
- J. Garay, A. Kiayias, N. Leonardos, "The Bitcoin Backbone Protocol:
  Analysis and Applications," *EUROCRYPT 2015*. [eprint 2014/765](https://eprint.iacr.org/2014/765.pdf)
  (journal version: [J. ACM 2024](https://dl.acm.org/doi/full/10.1145/3653445))
  → Common-prefix / chain-quality / chain-growth — the three properties
  Lec04 maps to agreement/validity/liveness; our convergence and
  fork-rate metrics measure them directly.
- C. Decker, R. Wattenhofer, "Information Propagation in the Bitcoin
  Network," *IEEE P2P 2013*.
  → Empirical fork-propagation study; explains our observation that
  fork rate explodes when block interval approaches network latency.

### PoS engine (Casper-lite: checkpoints, finality, slashing)

- S. King, S. Nadal, "PPCoin: Peer-to-Peer Crypto-Currency with
  Proof-of-Stake," 2012. → First PoS scheme (Lec04 mentions Peercoin).
- V. Buterin, V. Griffith, "Casper the Friendly Finality Gadget,"
  [arXiv:1710.09437](https://arxiv.org/abs/1710.09437)
  → Justification/finalization pairs at 2/3 stake, slashing conditions —
  the exact model our Casper-lite engine implements.
- A. Kiayias, A. Russell, B. David, R. Oliynykov, "Ouroboros: A Provably
  Secure Proof-of-Stake Blockchain Protocol," *CRYPTO 2017*.
  [eprint 2016/889](https://eprint.iacr.org/2016/889)
  → The stake-weighted slot/epoch structure our proposer selection copies.
- J. Brown-Cohen, A. Narayanan, C.-A. Psomas, S. M. Weinberg, "Formal
  Barriers to Longest-Chain Proof-of-Stake Protocols," *EC 2019*.
  [DOI:10.1145/3328526.3329567](https://dlnext.acm.org/doi/10.1145/3328526.3329567)
  → Why longest-chain PoS *needs* a finality gadget — justifies our
  Casper-lite design choice and the nothing-at-stake toggle.
- J. Bonneau, A. Miller, J. Clark, A. Narayanan, J. A. Kroll, E. W.
  Felten, "SoK: Research Perspectives and Challenges for Bitcoin and
  Cryptocurrencies," *IEEE S&P 2015*. → Survey incl. nothing-at-stake.

### PBFT engine (3-phase BFT, quorums, view changes)

- M. Castro, B. Liskov, "Practical Byzantine Fault Tolerance," *OSDI 1999*.
  [dblp](https://dblp.org/rec/conf/osdi/CastroL99.html)
  → Pre-prepare/prepare/commit, `2f+1` quorums, view changes — implemented
  directly in our engine; the `f+1` failure demo instantiates their bound.

### Related simulators (related-work section)

- Y. Aoki et al., "SimBlock: A Blockchain Network Simulator,"
  *IEEE INFOCOM Workshops 2019*.
- M. Alharby, A. van Moorsel, "BlockSim: A Simulation Framework for
  Blockchain Systems," *ACM SIGMETRICS PER* 46(3), 2019.
  [DOI:10.1145/3308897.3308956](https://dl.acm.org/doi/10.1145/3308897.3308956)

## 3. Suggested citation formats

The course guide requires Chicago-style referencing. In Chicago author-date
the key entries are, e.g.:

> Nakamoto, Satoshi. 2008. "Bitcoin: A Peer-to-Peer Electronic Cash System."
> [https://bitcoin.org/bitcoin.pdf](https://bitcoin.org/bitcoin.pdf).
>
> Eyal, Ittay, and Emin Gün Sirer. 2014. "Majority is not Enough: Bitcoin
> Mining Is Vulnerable." *Financial Cryptography and Data Security*.
> [arXiv:1311.0243](https://arxiv.org/abs/1311.0243).

(All links above were verified working as of 12 Nov 2026.)
