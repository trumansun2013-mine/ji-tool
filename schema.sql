-- JI Tool 数据库结构
-- 用法：npx wrangler d1 execute jitool --remote --file=./schema.sql

-- 保险箱（零知识：服务器只存密码派生出的校验哈希，无法解密文件）
CREATE TABLE IF NOT EXISTS vaults (
  id          TEXT PRIMARY KEY,
  auth_hash   TEXT NOT NULL,
  created_at  TEXT NOT NULL
);

-- 保险箱文件元数据（文件本体存在 R2）
CREATE TABLE IF NOT EXISTS vault_files (
  id          TEXT PRIMARY KEY,
  vault_id    TEXT NOT NULL,
  name        TEXT NOT NULL,
  type        TEXT,
  size        INTEGER,
  iv          TEXT,
  created_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_vault_files_vault ON vault_files(vault_id);

-- 旧的授权码表（当前未启用，保留）
CREATE TABLE IF NOT EXISTS licenses (
  key                 TEXT PRIMARY KEY,
  email               TEXT,
  plan                TEXT NOT NULL DEFAULT 'pro',
  status              TEXT NOT NULL DEFAULT 'active',
  created_at          TEXT NOT NULL,
  expires_at          TEXT,
  stripe_session_id   TEXT UNIQUE,
  stripe_customer_id  TEXT
);
