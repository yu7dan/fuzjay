# @fuzjay/core

Pure domain logic: hybrid logical clock, log, deterministic folding, merging and conflicts. It reads and writes no external resources.

## Owns
- The HLC hybrid logical clock
- Segment construction and validation, hash chain, HEAD
- Deterministic folding into projections: session graph, workspaces, config, dynamics, timeline
- Multi-value registers and conflict detection

## Does not own
- Reading and writing files, network, time and randomness (→ injected by engine through ports)

## Depends on
- @fuzjay/std
- @fuzjay/protocol
- @fuzjay/crypto
- @fuzjay/contracts
