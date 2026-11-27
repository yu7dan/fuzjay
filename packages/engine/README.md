# @fuzjay/engine

Orchestration of the seven pipelines: capture, local log, transport reuse, merge, restore, awareness, control plane.

## Owns
- Pipeline orchestration and scheduling, single-writer queue
- Driving adapters, storage and transport through ports
- Restore plans and materialization safety rules

## Does not own
- Concrete agent, storage or transport implementations (→ injected by the daemon)
- Direct access to external resources (only through contracts ports)

## Depends on
- @fuzjay/std
- @fuzjay/protocol
- @fuzjay/crypto
- @fuzjay/contracts
- @fuzjay/core
