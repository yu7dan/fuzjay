# @fuzjay/adapter-kit

The toolbox for writing adapters, plus the contract test suites every adapter shares.

## Owns
- JSONL append-only tail reader
- Path abstraction and rewriting helpers
- Adapter / storage-backend contract test suites
- Local model-gateway detection helpers (magpie, CC Switch) for adapters

## Does not own
- Knowledge of any specific agent (→ agents/*)

## Depends on
- @fuzjay/std
- @fuzjay/protocol
- @fuzjay/contracts
