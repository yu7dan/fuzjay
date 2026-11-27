# @fuzjay/storage-folder

Cloud-drive folder storage backend: writes encrypted objects into any synced directory or USB drive.

## Owns
- Reading and writing encrypted objects according to the storage layout
- Ignoring conflict copies created by the cloud drive
- Watch built on file notifications

## Does not own
- Encryption and decryption (it only handles ciphertext)
- Deciding what to write (→ engine)

## Depends on
- @fuzjay/std
- @fuzjay/protocol
- @fuzjay/contracts
