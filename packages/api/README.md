# @fuzjay/api

Local API contract and typed client. The only dependency of every front end (CLI, MCP, hook shim, desktop).

## Owns
- JSON-RPC method list and request/response types
- Event subscription types
- Client for connecting to the daemon (socket / named pipe)

## Does not own
- The server-side implementation (→ apps/daemon)

## Depends on
- @fuzjay/std
- @fuzjay/protocol
