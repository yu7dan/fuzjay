# @fuzjay/contracts

Port interfaces: every contract between the core and the outside world. Types only, no implementations.

## Owns
- AgentAdapter contract and capability matrix
- StorageBackend (list/get/put/watch) and Transport
- Platform ports: FileSystem, Shell, KeyStore, Clock, Random, Logger

## Does not own
- Any concrete implementation (→ agents/*, storage/*, transport/*, platform/*)

## Depends on
- @fuzjay/std
- @fuzjay/protocol
