# @fuzjay/protocol

The continuation protocol itself: wire-format types, IDs, error codes and codecs. Partner products depend on it too.

## Owns
- Branded IDs such as DeviceId / ProjectId / SessionId
- Wire formats and versions for events, segments, HEAD and presence
- The global error-code table `FJ-<module>-<number>`

## Does not own
- Signing and encryption (→ @fuzjay/crypto)
- Merge and projection logic (→ @fuzjay/core)

## Depends on
- @fuzjay/std
