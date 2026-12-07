-- Racoon Cloud Zero-Knowledge E2EE Sync Schema (Cloudflare D1 / SQLite, v2.0.1)
-- All statements are idempotent so re-deploying or upgrading from v1.0.0 never fails or loses data.

CREATE TABLE IF NOT EXISTS sync_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS sync_keyslots_v2 (
  slot_id TEXT PRIMARY KEY,
  kdf TEXT NOT NULL,
  kdf_params_json TEXT NOT NULL,
  salt_b64 TEXT NOT NULL,
  wrapped_dek_b64 TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_records_v2 (
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  rev INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  ciphertext_b64 TEXT NOT NULL,
  PRIMARY KEY (entity_type, entity_id)
);

CREATE INDEX IF NOT EXISTS idx_sync_records_v2_rev ON sync_records_v2 (rev);

-- Free-tier daily quota accounting (UTC day YYYY-MM-DD)
CREATE TABLE IF NOT EXISTS sync_usage_daily (
  day TEXT PRIMARY KEY,
  worker_requests INTEGER NOT NULL DEFAULT 0,
  d1_rows_read INTEGER NOT NULL DEFAULT 0,
  d1_rows_written INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

-- Free-tier monthly R2 operations accounting (UTC month YYYY-MM)
CREATE TABLE IF NOT EXISTS sync_usage_monthly (
  month TEXT PRIMARY KEY,
  r2_class_a INTEGER NOT NULL DEFAULT 0,
  r2_class_b INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

-- Tracks encrypted R2 asset sizes without needing expensive R2 LIST calls
CREATE TABLE IF NOT EXISTS sync_assets_index (
  hash TEXT PRIMARY KEY,
  size_bytes INTEGER NOT NULL,
  mime TEXT NOT NULL DEFAULT 'application/octet-stream',
  created_at INTEGER NOT NULL
);

-- Brute-force login lockout guard (5 consecutive failures -> 15 min cooldown)
CREATE TABLE IF NOT EXISTS sync_auth_guard (
  guard_key TEXT PRIMARY KEY,
  fail_count INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

-- WebAuthn Passkey + PRF zero-knowledge biometric keyslots (Face ID / Touch ID)
CREATE TABLE IF NOT EXISTS sync_passkeys (
  cred_id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  public_key_spki_b64 TEXT NOT NULL,
  prf_salt_b64 TEXT NOT NULL,
  wrapped_secret_b64 TEXT NOT NULL,
  sign_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER NOT NULL DEFAULT 0
);

-- One-time WebAuthn challenges (replay protection, 3 min TTL)
CREATE TABLE IF NOT EXISTS sync_webauthn_challenges (
  challenge_b64u TEXT PRIMARY KEY,
  purpose TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

-- Issued mTLS client certificates (single-user multi-device strong identity)
CREATE TABLE IF NOT EXISTS sync_mtls_certs (
  serial TEXT PRIMARY KEY,
  cf_cert_id TEXT NOT NULL,
  label TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'mobile',
  fingerprint_sha256 TEXT NOT NULL DEFAULT '',
  common_name TEXT NOT NULL DEFAULT '',
  issued_at INTEGER NOT NULL,
  claimed_at INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL DEFAULT 0,
  revoked INTEGER NOT NULL DEFAULT 0,
  revoked_at INTEGER NOT NULL DEFAULT 0,
  last_seen_at INTEGER NOT NULL DEFAULT 0,
  last_ip TEXT NOT NULL DEFAULT '',
  last_ua TEXT NOT NULL DEFAULT ''
);

-- One-time QR claim packages for iOS .mobileconfig installation (3 min TTL, PIN-protected, burn-after-read)
CREATE TABLE IF NOT EXISTS sync_mtls_claims (
  token TEXT PRIMARY KEY,
  serial TEXT NOT NULL,
  label TEXT NOT NULL,
  pin_hash TEXT NOT NULL,
  mobileconfig_b64 TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
