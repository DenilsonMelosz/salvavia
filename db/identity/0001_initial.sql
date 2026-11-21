-- SalvaVia: Banco de Identidade (Cloudflare D1 / SQLite)
-- Nunca armazenar e-mail em texto claro ou ligar conta ao conteúdo.

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  email_hmac TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'moderator', 'legal')),
  created_day TEXT NOT NULL,
  deleted_at INTEGER
);

CREATE TABLE IF NOT EXISTS login_codes (
  email_hmac TEXT PRIMARY KEY,
  code_hmac TEXT NOT NULL,
  sent_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  token_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER
);

CREATE INDEX IF NOT EXISTS refresh_tokens_account_idx ON refresh_tokens(account_id);

CREATE TABLE IF NOT EXISTS access_log (
  account_id TEXT NOT NULL,
  at INTEGER NOT NULL,
  ip_port_sealed TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS access_log_expires_idx ON access_log(expires_at);

CREATE TABLE IF NOT EXISTS disclosure_requests (
  id TEXT PRIMARY KEY,
  court_order_ref TEXT NOT NULL,
  target TEXT NOT NULL,
  requested_by TEXT NOT NULL,
  approved_by TEXT,
  status TEXT NOT NULL DEFAULT 'aberto' CHECK (status IN ('aberto', 'aprovado', 'negado', 'entregue')),
  created_at INTEGER NOT NULL,
  closed_at INTEGER
);
