# @fuzjay/crypto

The single cryptography entry point in the repository. It only composes mature libsodium primitives.

## Owns
- Key hierarchy: ARK, device keys, project key epochs, HKDF derivation
- AEAD encryption and decryption, Ed25519 signatures, keyed BLAKE3
- Argon2id password derivation, recovery codes

## Does not own
- Where keys are stored (→ the KeyStore port in contracts, implemented by platform)
- Deciding when to encrypt what (→ @fuzjay/engine)

## Depends on
- @fuzjay/std
- @fuzjay/protocol
