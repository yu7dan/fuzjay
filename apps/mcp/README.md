# @fuzjay/mcp

MCP stdio server: exposes Fuzjay's project awareness to agent sessions.

## Owns

- MCP tool definitions and forwarding to the daemon
- Connecting to a running daemon (token file plus socket) from `--home`, `$FUZJAY_HOME` or `~/.fuzjay`

## Does not own

- Business logic or aggregation (the daemon and engine do that)
- Starting the daemon

## Public interface

- `fuzjay_activity`: recent activity across devices and sessions (read-only)
- `fuzjay_sessions`: sessions of the project containing the working directory

## Depends on

- @fuzjay/api: typed local API client
- @fuzjay/std: `Result`
- @modelcontextprotocol/sdk: MCP protocol and stdio transport
