# @fuzjay/transport-iroh

P2P fast path: direct QUIC connections over iroh with relay fallback.

## Owns
- The transport layer for the fuzjay/sync/1 and fuzjay/pair/1 protocols
- Route racing, connection lifecycle

## Does not own
- Trust decisions about device identity (→ engine decides via device certificates)
- Persistent storage (→ storage/*)

## Depends on
- @fuzjay/std
- @fuzjay/protocol
- @fuzjay/contracts
