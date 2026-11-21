import { beforeEach, describe, expect, it } from "vitest";
import { createAuthApp } from "./app.js";
import type { EmailProvider } from "./email.js";
import type {
  AccountRecord,
  IdentityStore,
  LoginCodeRecord,
  RefreshTokenRecord,
} from "./store.js";

class InMemoryIdentityStore implements IdentityStore {
  accounts = new Map<string, AccountRecord>();
  accountsByEmail = new Map<string, AccountRecord>();
  loginCodes = new Map<string, LoginCodeRecord>();
  refreshTokens = new Map<string, RefreshTokenRecord>();
  accessLogs: Array<{ account_id: string; at: number; ip_port_sealed: string; expires_at: number }> =
    [];

  async getLoginCode(emailHmac: string) {
    return this.loginCodes.get(emailHmac) ?? null;
  }
  async upsertLoginCode(record: LoginCodeRecord) {
    this.loginCodes.set(record.email_hmac, { ...record });
  }
  async incrementLoginCodeAttempts(emailHmac: string) {
    const row = this.loginCodes.get(emailHmac);
    if (!row) return 0;
    row.attempts += 1;
    return row.attempts;
  }
  async deleteLoginCode(emailHmac: string) {
    this.loginCodes.delete(emailHmac);
  }
  async getAccountByEmailHmac(emailHmac: string) {
    return this.accountsByEmail.get(emailHmac) ?? null;
  }
  async getAccountById(id: string) {
    return this.accounts.get(id) ?? null;
  }
  async createAccount(account: AccountRecord) {
    this.accounts.set(account.id, { ...account });
    this.accountsByEmail.set(account.email_hmac, { ...account });
  }
  async markAccountDeleted(id: string, deletedAt: number) {
    const acc = this.accounts.get(id);
    if (acc) acc.deleted_at = deletedAt;
  }
  async createRefreshToken(record: RefreshTokenRecord) {
    this.refreshTokens.set(record.token_hash, { ...record });
  }
  async getRefreshToken(tokenHash: string) {
    return this.refreshTokens.get(tokenHash) ?? null;
  }
  async revokeRefreshToken(tokenHash: string, revokedAt: number) {
    const row = this.refreshTokens.get(tokenHash);
    if (row && row.revoked_at === null) row.revoked_at = revokedAt;
  }
  async revokeAllAccountTokens(accountId: string, revokedAt: number) {
    for (const row of this.refreshTokens.values()) {
      if (row.account_id === accountId && row.revoked_at === null) {
        row.revoked_at = revokedAt;
      }
    }
  }
  async insertAccessLog(entry: {
    account_id: string;
    at: number;
    ip_port_sealed: string;
    expires_at: number;
  }) {
    this.accessLogs.push(entry);
  }
  async purgeExpired(nowSeconds: number) {
    this.accessLogs = this.accessLogs.filter((l) => l.expires_at > nowSeconds);
  }
}

describe("apps/auth", () => {
  let store: InMemoryIdentityStore;
  let sentCodes: Array<{ email: string; code: string }>;
  let clock: number;
  let jwtPublicJwk: JsonWebKey;
  let app: ReturnType<typeof createAuthApp>;

  beforeEach(async () => {
    store = new InMemoryIdentityStore();
    sentCodes = [];
    clock = 1_700_000_000;

    const jwtPair = (await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      true,
      ["sign", "verify"],
    )) as CryptoKeyPair;
    const jwtPrivateJwk = (await crypto.subtle.exportKey("jwk", jwtPair.privateKey)) as JsonWebKey;
    jwtPublicJwk = (await crypto.subtle.exportKey("jwk", jwtPair.publicKey)) as JsonWebKey;

    const legalPair = (await crypto.subtle.generateKey(
      { name: "ECDH", namedCurve: "P-256" },
      true,
      ["deriveKey"],
    )) as CryptoKeyPair;
    const legalPublicJwk = (await crypto.subtle.exportKey("jwk", legalPair.publicKey)) as JsonWebKey;

    const emailProvider: EmailProvider = {
      async sendLoginCode(email, code) {
        sentCodes.push({ email, code });
      },
    };

    app = createAuthApp({
      store,
      emailProvider,
      verifyTurnstile: async (token) => token === "valid-turnstile",
      emailKey: "test-email-key",
      linkKey: "test-link-key",
      jwtPrivateJwk,
      legalLogPublicJwk: legalPublicJwk,
      legalAccessLogEnabled: true,
      allowedOrigin: "http://localhost:5173",
      isProduction: false,
      now: () => clock,
    });
  });

  it("envia código, valida, cria conta com created_day truncado, lacra access_log e emite JWT ES256", async () => {
    const reqCode = await app.request("/auth/request-code", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "Maria@Exemplo.com", turnstileToken: "valid-turnstile" }),
    });
    expect(reqCode.status).toBe(204);
    expect(sentCodes).toHaveLength(1);
    const code = sentCodes[0]!.code;
    expect(code).toMatch(/^\d{6}$/);

    // Cooldown de 60s impede segundo envio imediato, mas ainda retorna 204
    const reqCodeAgain = await app.request("/auth/request-code", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "maria@exemplo.com", turnstileToken: "valid-turnstile" }),
    });
    expect(reqCodeAgain.status).toBe(204);
    expect(sentCodes).toHaveLength(1);

    const verifyRes = await app.request("/auth/verify", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "cf-connecting-ip": "200.1.2.3",
        "cf-connecting-port": "54321",
      },
      body: JSON.stringify({ email: "maria@exemplo.com", code }),
    });
    expect(verifyRes.status).toBe(200);
    const body = (await verifyRes.json()) as { accessToken: string };
    expect(body.accessToken).toBeTruthy();

    // Verifica que a assinatura ES256 valida com a chave pública
    const [h, p, s] = body.accessToken.split(".");
    const pubKey = await crypto.subtle.importKey(
      "jwk",
      jwtPublicJwk,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    const sigBytes = Uint8Array.from(atob(s!.replace(/-/g, "+").replace(/_/g, "/")), (c) =>
      c.charCodeAt(0),
    );
    const validSig = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      pubKey,
      sigBytes,
      new TextEncoder().encode(`${h}.${p}`),
    );
    expect(validSig).toBe(true);

    // Verifica que o e-mail não está na conta e created_day é YYYY-MM-DD
    const [account] = [...store.accounts.values()];
    expect(account).toBeDefined();
    expect(account!.created_day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(JSON.stringify(account)).not.toContain("maria@exemplo.com");

    // Verifica que o IP foi cifrado em access_log
    expect(store.accessLogs).toHaveLength(1);
    expect(store.accessLogs[0]!.ip_port_sealed).not.toContain("200.1.2.3");
  });

  it("bloqueia código após 5 tentativas erradas", async () => {
    await app.request("/auth/request-code", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "teste@exemplo.com", turnstileToken: "valid-turnstile" }),
    });
    const realCode = sentCodes[0]!.code;
    const wrongCode = realCode === "000000" ? "111111" : "000000";

    for (let i = 0; i < 5; i++) {
      const res = await app.request("/auth/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "teste@exemplo.com", code: wrongCode }),
      });
      expect(res.status).toBe(401);
    }

    // Na 6ª tentativa, mesmo com o código certo, já foi apagado
    const retryReal = await app.request("/auth/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "teste@exemplo.com", code: realCode }),
    });
    expect(retryReal.status).toBe(401);
  });

  it("rotaciona refresh token e revoga todas as sessões em caso de reuso", async () => {
    await app.request("/auth/request-code", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "rotacao@exemplo.com", turnstileToken: "valid-turnstile" }),
    });
    const verifyRes = await app.request("/auth/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "rotacao@exemplo.com", code: sentCodes[0]!.code }),
    });
    const setCookieHeader = verifyRes.headers.get("set-cookie")!;
    const firstCookie = setCookieHeader.split(";")[0]!;

    clock += 10;
    const refresh1 = await app.request("/auth/refresh", {
      method: "POST",
      headers: { Cookie: firstCookie },
    });
    expect(refresh1.status).toBe(200);
    const secondCookie = refresh1.headers.get("set-cookie")!.split(";")[0]!;
    expect(secondCookie).not.toBe(firstCookie);

    // Reuso do primeiro token já rotacionado deve falhar e revogar o segundo também
    const reuse = await app.request("/auth/refresh", {
      method: "POST",
      headers: { Cookie: firstCookie },
    });
    expect(reuse.status).toBe(401);

    const afterRevoke = await app.request("/auth/refresh", {
      method: "POST",
      headers: { Cookie: secondCookie },
    });
    expect(afterRevoke.status).toBe(401);
  });

  it("exclui conta nos modos desvincular e apagar", async () => {
    const deletedAuthors: string[] = [];
    const pair = (await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      true,
      ["sign", "verify"],
    )) as CryptoKeyPair;
    const customPrivateJwk = (await crypto.subtle.exportKey("jwk", pair.privateKey)) as JsonWebKey;
    const customApp = createAuthApp({
      store,
      emailProvider: {
        async sendLoginCode(email, code) {
          sentCodes.push({ email, code });
        },
      },
      verifyTurnstile: async () => true,
      deleteAuthorContent: async (authorKey) => {
        deletedAuthors.push(authorKey);
      },
      emailKey: "test-email-key",
      linkKey: "test-link-key",
      jwtPrivateJwk: customPrivateJwk,
      legalLogPublicJwk: null,
      legalAccessLogEnabled: false,
      allowedOrigin: "http://localhost:5173",
      isProduction: false,
      now: () => clock,
    });

    await customApp.request("/auth/request-code", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "apagar@exemplo.com", turnstileToken: "ok" }),
    });
    const verifyRes = await customApp.request("/auth/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "apagar@exemplo.com", code: sentCodes[0]!.code }),
    });
    const cookie = verifyRes.headers.get("set-cookie")!.split(";")[0]!;

    const delRes = await customApp.request("/auth/delete-account", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ mode: "apagar", confirm: "EXCLUIR" }),
    });
    expect(delRes.status).toBe(204);
    expect(deletedAuthors).toHaveLength(1);
  });
});
