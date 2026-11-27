# @fuzjay/platform-memory

In-memory implementations of the platform and storage ports, for fast deterministic tests and
for simulating several devices inside one process.

## Owns
- `createMemoryFileSystem()`: POSIX-style absolute paths, directories explicit (`mkdirp`) or implicit
- `createMemoryKeyStore()`: values are copied in and out of process memory
- `createMemoryStorage()`: id `memory:<n>`, unique per instance
- `createManualClock(startMs?)`: a `Clock` with `advance(ms)` and `set(ms)`
- Running the shared `FileSystem` and `StorageBackend` contract suites from @fuzjay/adapter-kit

## Does not own
- Production implementations (→ @fuzjay/platform-node, @fuzjay/storage-folder)

## Depends on
- @fuzjay/contracts: the ports implemented here
- @fuzjay/protocol: text encoding used by the contract tests
- @fuzjay/adapter-kit (dev only): the shared contract suites
