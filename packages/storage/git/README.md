# @fuzjay/storage-git

Git remote storage backend: encrypted objects in a private clone of a shared repository.

## Owns

- Cloning and maintaining the private local worktree
- Pulling before reads, rate limited per interval
- Debounced commits that touch only paths written by this backend
- Push with rebase and retry when another device moved the remote first

## Does not own

- Encryption and decryption (it only handles ciphertext)
- Deciding what to write (→ engine)
- Resolving real content conflicts; devices write disjoint paths, so a conflict aborts the rebase

## Public interface

- `createGitStorage(options)`: returns a `StorageBackend` with `flush()` and `close()`.
  - `remote`: remote URL or path of the shared repository
  - `workdir`: private local clone owned by Fuzjay, created on first use
  - `branch`: branch to use; the remote's default branch when omitted
  - `pushDelayMs`: debounce window for batching writes, default 2 s
  - `pullIntervalMs`: minimum interval between pulls on reads, default 10 s
  - `author`: fixed commit identity, default `Fuzjay <fuzjay@localhost>`
- `flush()`: commit and push everything pending now.
- `close()`: flush and stop timers.

## Depends on

- @fuzjay/std
- @fuzjay/protocol
- @fuzjay/contracts
- @fuzjay/adapter-kit (tests only)
