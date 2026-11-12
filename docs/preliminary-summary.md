# Preliminary Project Summary

## a) Project Title

ConsensusLab: An Interactive Simulator and Security Analysis of Blockchain Consensus Mechanisms

## b) Project Description

ConsensusLab is an interactive simulator that compares Proof-of-Work, Proof-of-Stake, and PBFT consensus on a shared network model, using real SHA-256 mining and Merkle roots. It includes an attack playground, such as a 51% double-spend that reverses a confirmed payment and a demonstration of PBFT's 3f+1 fault bound. Seeded benchmarks compare the three protocols on throughput, finality, and fault tolerance to support both learning and analysis.

## c) Project Implementation Plan

**Type:** Programming Project (development-coding stream).

**Workflow:** (1) build a pure-TypeScript simulation kernel — event clock, seeded RNG for reproducible runs, and a P2P network model with latency and partitions; (2) implement the three consensus engines on that kernel: PoW with a real hash puzzle, fork handling, and a 51% double-spend attack *(completed)*, Casper-lite PoS with checkpoint finality and slashing *(in progress)*, and PBFT with 2f+1 quorums and view changes; (3) add a React canvas UI for animation and the attack playground; (4) run headless multi-seed benchmarks to produce the cross-protocol comparison (throughput, finality, fault tolerance) analyzed in the report.

## d) Project Grouping

- GAO, Yiming — 1155256964
- PUN, Hou Hin — 1155244162
