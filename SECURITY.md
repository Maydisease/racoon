# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in Racoon (desktop app, password vault, cloud sync Worker, or Web/PWA shell), **please do not open a public GitHub issue**.

Instead, please report it privately via **GitHub Security Advisories** ("Report a vulnerability" under the repository's **Security** tab) with:
- Affected component and version
- Reproduction steps or affected source lines
- Potential security impact

We aim to acknowledge reports within 72 hours and coordinate a fix before public disclosure.

---

## Security Architecture & Boundaries

### 1. Local Password Vault & Encrypted Storage
- **Key Derivation**: Argon2id (`64 MiB`, `t=3`, `p=4`) with per-vault random salt.
- **Record & Asset Encryption**: XChaCha20-Poly1305 with domain-separated AADs (`slot_aad`, `item_aad`, `meta_aad`, `racoon-asset-v1`) and fresh CSPRNG nonces per write; SQLCipher for local `database.sqlite3`.
- **Memory & Clipboard Hygiene**: Sensitive Rust structs derive `ZeroizeOnDrop`; copied passwords use macOS `org.nspasteboard.ConcealedType` with timed auto-clear.

### 2. Touch ID Unlock Boundary (Self-Compiled / Ad-Hoc Builds)
- On macOS, hardware-enforced biometric Keychain ACLs (`kSecAccessControlBiometryCurrentSet`) require the **data-protection keychain**, which macOS restricts to binaries signed with an Apple Developer certificate, provisioning profile, and `keychain-access-groups` entitlement.
- In self-compiled or ad-hoc signed builds, Racoon stores the 256-bit Touch ID wrapping secret in the standard macOS login keychain and enforces biometric verification in-process via `LocalAuthentication` (`LAContext`) plus `evaluatedPolicyDomainState` change detection.
- **Implication**: On ad-hoc builds, Touch ID protects against casual physical access and database-file theft alone, but is **not** hardware-isolated against another process running as the same macOS user that is granted login-keychain access. Users requiring hardware-enforced biometric isolation should sign with a Developer ID + provisioning profile or rely on the Master Password.

### 3. Zero-Knowledge Cloud Sync & Web/PWA Shell
- Self-hosted on the user's own **Cloudflare Workers + D1 + R2 + Durable Objects**.
- Client-side PBKDF2-HMAC-SHA256 (`>= 600,000` iterations, validated client- & server-side) + HKDF-SHA256 + AES-256-GCM; the Worker never receives plaintext vault entries, notes, whiteboards, or encryption keys.
- All authenticated Worker APIs enforce per-IP and global brute-force lockouts (`sync_auth_guard`).
- Optional **mTLS strict mode** binds access to allowlisted, non-revoked, non-expired client certificates in `sync_mtls_certs`; disabling strict mode without a trusted client certificate requires the out-of-band `BOOTSTRAP_TOKEN`.
- Real-time collaboration uses end-to-end encrypted binary frames over Durable Objects authenticated by short-lived single-use tickets (`POST /api/collab/ticket`) on Web and `Authorization: Bearer` headers on Desktop.

### 4. Auto-Updater & Voice Runtime Integrity
- Release updates are verified with Ed25519 signatures (both archive SHA-256 and canonical manifest signature) plus extracted `Info.plist` Bundle ID and version checks to prevent downgrade/replay.
- Offline voice recognition runtime downloads (`sherpa-onnx`) are verified against hardcoded official SHA-256 digests before extraction and `dlopen`.
