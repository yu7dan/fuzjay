# @fuzjay/agent-claude-code

Claude Code adapter.

## Owns

- Discovery, capture (JSONL tailing), path declarations and directory encoding
- Materialization, resume command, SessionStart / UserPromptSubmit injection
- Configuration scope partitioning and managed-entry detection
- Registering Fuzjay's MCP server in the user-scope `.claude.json`
- Read-only diagnosis of how this device reaches a model (login, API key or local gateway)

## Does not own

- Other agents (each has its own adapter)

## Depends on

- @fuzjay/std
- @fuzjay/protocol
- @fuzjay/contracts
- @fuzjay/adapter-kit
