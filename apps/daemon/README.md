# @fuzjay/daemon

The daemon: the only assembly point in the repository; it wires ports to implementations and serves the local API.

## Owns
- Dependency assembly, lifecycle management, autostart
- The local API server
- Health checks and observability
- Read-only model-access probes and project environment plans

## Does not own
- Business logic itself (→ core, engine)

## Depends on
- @fuzjay/std
- @fuzjay/protocol
- @fuzjay/crypto
- @fuzjay/contracts
- @fuzjay/core
- @fuzjay/engine
- @fuzjay/api
- @fuzjay/adapter-kit
- @fuzjay/agent-claude-code
- @fuzjay/agent-codex
- @fuzjay/storage-folder
- @fuzjay/storage-git
- @fuzjay/transport-iroh
- @fuzjay/platform-node
