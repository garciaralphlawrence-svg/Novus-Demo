-- Novus platform database (Cloudflare D1 / SQLite)
-- Run once:  npm run db:local   (local test)   |   npm run db:remote   (live)
-- Safe to run again: every statement uses IF NOT EXISTS.

-- Staff accounts. roles = comma list of: admin, management, operations, hr
CREATE TABLE IF NOT EXISTS users (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  email           TEXT NOT NULL UNIQUE,            -- stored lower-case
  name            TEXT NOT NULL,
  roles           TEXT NOT NULL DEFAULT '',
  pass_hash       TEXT NOT NULL,                   -- pbkdf2-sha256$iter$salt$hash (password is peppered first)
  must_change     INTEGER NOT NULL DEFAULT 1,      -- 1 = must set a new password at next sign-in
  totp_secret     TEXT,                            -- AES-GCM encrypted; NULL = 2-step sign-in off
  totp_pending    TEXT,                            -- encrypted secret while setting up
  totp_last_step  INTEGER NOT NULL DEFAULT 0,      -- stops the same code being used twice
  active          INTEGER NOT NULL DEFAULT 1,
  failed          INTEGER NOT NULL DEFAULT 0,      -- wrong passwords in a row
  locked_until    INTEGER NOT NULL DEFAULT 0,      -- ms epoch
  created_at      INTEGER NOT NULL,
  last_login      INTEGER
);

-- Sign-in sessions. Only a SHA-256 hash of the cookie value is stored.
CREATE TABLE IF NOT EXISTS sessions (
  id_hash     TEXT PRIMARY KEY,
  user_id     INTEGER NOT NULL,
  created_at  INTEGER NOT NULL,
  last_seen   INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL,                    -- absolute limit
  ip          TEXT,
  ua          TEXT
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);

-- Short-lived step between "password OK" and "2-step code OK".
CREATE TABLE IF NOT EXISTS mfa_tickets (
  id_hash     TEXT PRIMARY KEY,
  user_id     INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL,
  attempts    INTEGER NOT NULL DEFAULT 0
);

-- Simple fixed-window rate limits (sign-in tries, public tracking, etc.).
CREATE TABLE IF NOT EXISTS rate_limits (
  k        TEXT PRIMARY KEY,
  win      INTEGER NOT NULL,
  n        INTEGER NOT NULL
);

-- Who did what, when. Shown to admins on the Staff accounts page.
CREATE TABLE IF NOT EXISTS audit (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  at       INTEGER NOT NULL,
  user_id  INTEGER,
  email    TEXT,
  action   TEXT NOT NULL,
  detail   TEXT,
  ip       TEXT
);
CREATE INDEX IF NOT EXISTS audit_at ON audit(at);

-- Upload API keys for Novus's own system. Only a hash is stored; the key is shown once.
CREATE TABLE IF NOT EXISTS api_keys (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  label       TEXT NOT NULL,
  key_hash    TEXT NOT NULL UNIQUE,
  prefix      TEXT NOT NULL,
  created_by  INTEGER,
  created_at  INTEGER NOT NULL,
  last_used   INTEGER,
  revoked     INTEGER NOT NULL DEFAULT 0
);

-- Shipment database. data = the full record (same shape as data/shipments.json).
CREATE TABLE IF NOT EXISTS shipments (
  tracking_no    TEXT PRIMARY KEY,
  hbl_key        TEXT,
  container_key  TEXT,
  status         TEXT,
  updated_at     TEXT,
  data           TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS shipments_hbl ON shipments(hbl_key);
CREATE INDEX IF NOT EXISTS shipments_container ON shipments(container_key);
