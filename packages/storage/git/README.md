# @fuzjay/storage-git

Git remote storage backend.

## Owns
- Each device commits only its own paths; rebase and retry on push conflicts
- Batched pushes, history compaction

## Does not own
- Encryption and decryption
- Deciding what to write

## Depends on
- @fuzjay/std
- @fuzjay/protocol
- @fuzjay/contracts
