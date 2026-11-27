# @fuzjay/agent-codex

Codex adapter.

## Owns

- Discovery of `$CODEX_HOME` (or `~/.codex`) and of the dated rollout files
- Rollout tail capture, path declarations and record conversion
- Materialization, resume command and session rebasing
- Activity summaries from rollout records
- Registering Fuzjay's MCP server in `config.toml`
- Read-only diagnosis of how this device reaches a model (login, API key or local gateway)

## Does not own

- The SQLite files next to the rollouts (Codex rebuilds those derived indexes itself)
- Other agents (each has its own adapter)

## Public interface

- `codexAdapter`: implements the agent adapter contract (MCP is its only awareness channel)
- `sessionFilePath()`: dated rollout path for a session

## Depends on

- @fuzjay/std
- @fuzjay/protocol
- @fuzjay/contracts
- @fuzjay/adapter-kit
