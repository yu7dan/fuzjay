# @fuzjay/platform-node

Node.js implementations of the platform ports.

## Owns
- `createNodeFileSystem()`: `node:fs/promises` behind the `FileSystem` port; atomic writes via temp
  file + rename; `fileId` is `${dev}:${ino}`
- `createNodePlatform()`: OS kind, home and temp directories, `realpath.native`
- `createSystemClock()`: wall-clock time
- `createConsoleLogger()`: JSON lines (`{ t, level, msg, ...fields }`) on stderr, secret-looking
  fields redacted, `child()` merges fields
- `createFileKeyStore(path)`: development / test key store, a JSON file `{ name: base64url }` with
  mode 0o600

## Does not own
- The OS keychain store (macOS Keychain / Windows Credential Manager / libsecret) — still to come
- `Random`: only @fuzjay/crypto may produce randomness for security
- Business logic

## Depends on
- @fuzjay/contracts: the ports implemented here
- @fuzjay/protocol: base64url and UTF-8 codecs, `OsKind`
- @fuzjay/adapter-kit (dev only): the shared contract suite
