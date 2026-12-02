-- JI Tool 授权码表
-- 用法：npx wrangler d1 execute jitool --remote --file=./schema.sql

CREATE TABLE IF NOT EXISTS licenses (
  key                 TEXT PRIMARY KEY,
  email               TEXT,
  plan                TEXT NOT NULL DEFAULT 'pro',
  status              TEXT NOT NULL DEFAULT 'active',   -- active | revoked | refunded
  created_at          TEXT NOT NULL,
  expires_at          TEXT,                              -- NULL 表示永久
  stripe_session_id   TEXT UNIQUE,
  stripe_customer_id  TEXT
);

CREATE INDEX IF NOT EXISTS idx_licenses_email    ON licenses(email);
CREATE INDEX IF NOT EXISTS idx_licenses_customer ON licenses(stripe_customer_id);
