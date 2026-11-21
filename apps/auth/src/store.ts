import type { AccountRole } from "@salvavia/shared";

export interface AccountRecord {
  id: string;
  email_hmac: string;
  role: AccountRole;
  created_day: string;
  deleted_at: number | null;
}

export interface LoginCodeRecord {
  email_hmac: string;
  code_hmac: string;
  sent_at: number;
  expires_at: number;
  attempts: number;
}

export interface RefreshTokenRecord {
  token_hash: string;
  account_id: string;
  expires_at: number;
  revoked_at: number | null;
}

export interface IdentityStore {
  getLoginCode(emailHmac: string): Promise<LoginCodeRecord | null>;
  upsertLoginCode(record: LoginCodeRecord): Promise<void>;
  incrementLoginCodeAttempts(emailHmac: string): Promise<number>;
  deleteLoginCode(emailHmac: string): Promise<void>;

  getAccountByEmailHmac(emailHmac: string): Promise<AccountRecord | null>;
  getAccountById(id: string): Promise<AccountRecord | null>;
  createAccount(account: AccountRecord): Promise<void>;
  markAccountDeleted(id: string, deletedAt: number): Promise<void>;

  createRefreshToken(record: RefreshTokenRecord): Promise<void>;
  getRefreshToken(tokenHash: string): Promise<RefreshTokenRecord | null>;
  revokeRefreshToken(tokenHash: string, revokedAt: number): Promise<void>;
  revokeAllAccountTokens(accountId: string, revokedAt: number): Promise<void>;

  insertAccessLog(entry: {
    account_id: string;
    at: number;
    ip_port_sealed: string;
    expires_at: number;
  }): Promise<void>;
  purgeExpired(nowSeconds: number): Promise<void>;
}

export class D1IdentityStore implements IdentityStore {
  constructor(private readonly db: D1Database) {}

  async getLoginCode(emailHmac: string): Promise<LoginCodeRecord | null> {
    return this.db
      .prepare("SELECT email_hmac, code_hmac, sent_at, expires_at, attempts FROM login_codes WHERE email_hmac = ?")
      .bind(emailHmac)
      .first<LoginCodeRecord>();
  }

  async upsertLoginCode(record: LoginCodeRecord): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO login_codes (email_hmac, code_hmac, sent_at, expires_at, attempts)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(email_hmac) DO UPDATE SET
           code_hmac = excluded.code_hmac,
           sent_at = excluded.sent_at,
           expires_at = excluded.expires_at,
           attempts = excluded.attempts`,
      )
      .bind(record.email_hmac, record.code_hmac, record.sent_at, record.expires_at, record.attempts)
      .run();
  }

  async incrementLoginCodeAttempts(emailHmac: string): Promise<number> {
    const row = await this.db
      .prepare(
        `UPDATE login_codes SET attempts = attempts + 1
         WHERE email_hmac = ?
         RETURNING attempts`,
      )
      .bind(emailHmac)
      .first<{ attempts: number }>();
    return row?.attempts ?? 0;
  }

  async deleteLoginCode(emailHmac: string): Promise<void> {
    await this.db.prepare("DELETE FROM login_codes WHERE email_hmac = ?").bind(emailHmac).run();
  }

  async getAccountByEmailHmac(emailHmac: string): Promise<AccountRecord | null> {
    return this.db
      .prepare("SELECT id, email_hmac, role, created_day, deleted_at FROM accounts WHERE email_hmac = ?")
      .bind(emailHmac)
      .first<AccountRecord>();
  }

  async getAccountById(id: string): Promise<AccountRecord | null> {
    return this.db
      .prepare("SELECT id, email_hmac, role, created_day, deleted_at FROM accounts WHERE id = ?")
      .bind(id)
      .first<AccountRecord>();
  }

  async createAccount(account: AccountRecord): Promise<void> {
    await this.db
      .prepare(
        "INSERT INTO accounts (id, email_hmac, role, created_day, deleted_at) VALUES (?, ?, ?, ?, ?)",
      )
      .bind(account.id, account.email_hmac, account.role, account.created_day, account.deleted_at)
      .run();
  }

  async markAccountDeleted(id: string, deletedAt: number): Promise<void> {
    await this.db
      .prepare("UPDATE accounts SET deleted_at = ? WHERE id = ?")
      .bind(deletedAt, id)
      .run();
  }

  async createRefreshToken(record: RefreshTokenRecord): Promise<void> {
    await this.db
      .prepare(
        "INSERT INTO refresh_tokens (token_hash, account_id, expires_at, revoked_at) VALUES (?, ?, ?, ?)",
      )
      .bind(record.token_hash, record.account_id, record.expires_at, record.revoked_at)
      .run();
  }

  async getRefreshToken(tokenHash: string): Promise<RefreshTokenRecord | null> {
    return this.db
      .prepare("SELECT token_hash, account_id, expires_at, revoked_at FROM refresh_tokens WHERE token_hash = ?")
      .bind(tokenHash)
      .first<RefreshTokenRecord>();
  }

  async revokeRefreshToken(tokenHash: string, revokedAt: number): Promise<void> {
    await this.db
      .prepare("UPDATE refresh_tokens SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL")
      .bind(revokedAt, tokenHash)
      .run();
  }

  async revokeAllAccountTokens(accountId: string, revokedAt: number): Promise<void> {
    await this.db
      .prepare("UPDATE refresh_tokens SET revoked_at = ? WHERE account_id = ? AND revoked_at IS NULL")
      .bind(revokedAt, accountId)
      .run();
  }

  async insertAccessLog(entry: {
    account_id: string;
    at: number;
    ip_port_sealed: string;
    expires_at: number;
  }): Promise<void> {
    await this.db
      .prepare(
        "INSERT INTO access_log (account_id, at, ip_port_sealed, expires_at) VALUES (?, ?, ?, ?)",
      )
      .bind(entry.account_id, entry.at, entry.ip_port_sealed, entry.expires_at)
      .run();
  }

  async purgeExpired(nowSeconds: number): Promise<void> {
    await this.db.batch([
      this.db.prepare("DELETE FROM access_log WHERE expires_at <= ?").bind(nowSeconds),
      this.db.prepare("DELETE FROM login_codes WHERE expires_at <= ?").bind(nowSeconds),
      this.db.prepare("DELETE FROM refresh_tokens WHERE expires_at <= ?").bind(nowSeconds),
    ]);
  }
}
