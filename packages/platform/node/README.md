# @fuzjay/platform-node

Node.js implementations of the platform ports.

## Owns
- FileSystem, Shell, file watching
- KeyStore: macOS Keychain / Windows Credential Manager / libsecret
- Production implementations of Clock, Random and Logger

## Does not own
- Business logic

## Depends on
- @fuzjay/std
- @fuzjay/protocol
- @fuzjay/contracts
