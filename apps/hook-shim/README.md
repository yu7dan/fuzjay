# @fuzjay/hook-shim

Hook shim: called by an agent's hook, it fetches a precomputed summary within 50 ms and otherwise lets the call pass through.

## Owns
- Ultra-fast lookups and quick pass-through

## Does not own
- Computing summaries (→ the daemon precomputes them)

## Depends on
- @fuzjay/std
- @fuzjay/api
