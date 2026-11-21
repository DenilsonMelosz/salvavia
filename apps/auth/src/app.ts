import {
  AUTH_LIMITS,
  DeleteAccountSchema,
  RequestCodeSchema,
  VerifyCodeSchema,
  type ApiErrorResponse,
} from "@salvavia/shared";
import { Hono, type Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { cors } from "hono/cors";
import {
  generateNumericCode,
  generateRandomToken,
  hmacSha256Hex,
  sealAccessLogIpPort,
  sha256Hex,
  signEs256Jwt,
  timingSafeEqualHex,
} from "./crypto.js";
import type { EmailProvider } from "./email.js";
import type { IdentityStore } from "./store.js";

const REFRESH_COOKIE_NAME = "sv_refresh";

export interface AuthAppDeps {
  store: IdentityStore;
  emailProvider: EmailProvider;
  verifyTurnstile: (token: string, ip: string | null) => Promise<boolean>;
  deleteAuthorContent?: ((authorKey: string) => Promise<void>) | undefined;
  emailKey: string;
  linkKey: string;
  jwtPrivateJwk: JsonWebKey;
  legalLogPublicJwk: JsonWebKey | null;
  legalAccessLogEnabled: boolean;
  allowedOrigin: string;
  isProduction: boolean;
  now?: () => number;
}

function apiError(c: Context, status: 400 | 401 | 403 | 429, code: string, message: string) {
  const payload: ApiErrorResponse = { error: { code, message } };
  return c.json(payload, status);
}

function utcDayFromSeconds(epochSeconds: number): string {
  return new Date(epochSeconds * 1000).toISOString().slice(0, 10);
}

export function createAuthApp(deps: AuthAppDeps) {
  const app = new Hono();
  const nowSeconds = deps.now ?? (() => Math.floor(Date.now() / 1000));

  app.use(
    "/auth/*",
    cors({
      origin: deps.allowedOrigin,
      credentials: true,
      allowMethods: ["POST", "OPTIONS"],
      allowHeaders: ["Content-Type"],
    }),
  );

  app.get("/health", (c) => c.json({ ok: true, service: "auth" }));

  app.post("/auth/request-code", async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = RequestCodeSchema.safeParse(raw);
    if (!parsed.success) {
      return apiError(
        c,
        400,
        "DADOS_INVALIDOS",
        parsed.error.issues[0]?.message ?? "Verifique o e-mail informado.",
      );
    }

    const clientIp = c.req.header("cf-connecting-ip") ?? null;
    const turnstileOk = await deps.verifyTurnstile(parsed.data.turnstileToken, clientIp);
    if (!turnstileOk) {
      return apiError(
        c,
        403,
        "ANTI_ROBO_INVALIDO",
        "Não foi possível confirmar a verificação anti-robô. Tente novamente.",
      );
    }

    const now = nowSeconds();
    const emailHmac = await hmacSha256Hex(deps.emailKey, parsed.data.email);
    const existing = await deps.store.getLoginCode(emailHmac);

    // Cooldown de 60s para proteger cota de e-mail, mas retorna 204 sem enumerar conta.
    if (existing && now - existing.sent_at < AUTH_LIMITS.codeResendCooldownSeconds) {
      return c.body(null, 204);
    }

    const code = generateNumericCode(AUTH_LIMITS.codeLength);
    const codeHmac = await hmacSha256Hex(deps.emailKey, `${emailHmac}:${code}`);

    await deps.store.upsertLoginCode({
      email_hmac: emailHmac,
      code_hmac: codeHmac,
      sent_at: now,
      expires_at: now + AUTH_LIMITS.codeTtlSeconds,
      attempts: 0,
    });

    await deps.emailProvider.sendLoginCode(parsed.data.email, code);
    return c.body(null, 204);
  });

  app.post("/auth/verify", async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = VerifyCodeSchema.safeParse(raw);
    if (!parsed.success) {
      return apiError(
        c,
        400,
        "DADOS_INVALIDOS",
        parsed.error.issues[0]?.message ?? "Informe o e-mail e o código de 6 dígitos.",
      );
    }

    const now = nowSeconds();
    const emailHmac = await hmacSha256Hex(deps.emailKey, parsed.data.email);
    const loginCode = await deps.store.getLoginCode(emailHmac);

    if (!loginCode || loginCode.expires_at <= now) {
      if (loginCode) {
        await deps.store.deleteLoginCode(emailHmac);
      }
      return apiError(
        c,
        401,
        "CODIGO_EXPIRADO",
        "Código inválido ou expirado. Peça um novo código por e-mail.",
      );
    }

    const expectedHmac = await hmacSha256Hex(deps.emailKey, `${emailHmac}:${parsed.data.code}`);
    const matches = timingSafeEqualHex(loginCode.code_hmac, expectedHmac);

    if (!matches) {
      const attempts = await deps.store.incrementLoginCodeAttempts(emailHmac);
      if (attempts >= AUTH_LIMITS.maxCodeAttempts) {
        await deps.store.deleteLoginCode(emailHmac);
      }
      return apiError(
        c,
        401,
        "CODIGO_INVALIDO",
        "Código incorreto. Confira os 6 dígitos ou peça um novo código.",
      );
    }

    await deps.store.deleteLoginCode(emailHmac);

    let account = await deps.store.getAccountByEmailHmac(emailHmac);
    if (!account) {
      account = {
        id: crypto.randomUUID(),
        email_hmac: emailHmac,
        role: "user",
        created_day: utcDayFromSeconds(now),
        deleted_at: null,
      };
      await deps.store.createAccount(account);
    }

    if (account.deleted_at !== null) {
      return apiError(c, 403, "CONTA_EXCLUIDA", "Esta conta foi encerrada.");
    }

    if (deps.legalAccessLogEnabled && deps.legalLogPublicJwk) {
      const ip = c.req.header("cf-connecting-ip") ?? "127.0.0.1";
      const port = c.req.header("cf-connecting-port") ?? "0";
      const sealed = await sealAccessLogIpPort(deps.legalLogPublicJwk, `${ip}:${port}`);
      await deps.store.insertAccessLog({
        account_id: account.id,
        at: now,
        ip_port_sealed: sealed,
        expires_at: now + AUTH_LIMITS.accessLogRetentionDays * 86400,
      });
    }

    const authorKey = await hmacSha256Hex(deps.linkKey, account.id);
    const accessToken = await signEs256Jwt(deps.jwtPrivateJwk, {
      sub: authorKey,
      role: account.role,
      iat: now,
      exp: now + AUTH_LIMITS.jwtTtlSeconds,
    });

    const refreshToken = generateRandomToken(32);
    const refreshHash = await sha256Hex(refreshToken);
    await deps.store.createRefreshToken({
      token_hash: refreshHash,
      account_id: account.id,
      expires_at: now + AUTH_LIMITS.refreshTokenTtlSeconds,
      revoked_at: null,
    });

    setCookie(c, REFRESH_COOKIE_NAME, refreshToken, {
      httpOnly: true,
      secure: deps.isProduction,
      sameSite: "Strict",
      path: "/auth",
      maxAge: AUTH_LIMITS.refreshTokenTtlSeconds,
    });

    return c.json({ accessToken });
  });

  app.post("/auth/refresh", async (c) => {
    const rawToken = getCookie(c, REFRESH_COOKIE_NAME);
    if (!rawToken) {
      return apiError(c, 401, "SESSAO_AUSENTE", "Sessão não encontrada. Entre novamente.");
    }

    const now = nowSeconds();
    const tokenHash = await sha256Hex(rawToken);
    const stored = await deps.store.getRefreshToken(tokenHash);

    if (!stored || stored.expires_at <= now) {
      deleteCookie(c, REFRESH_COOKIE_NAME, { path: "/auth" });
      return apiError(c, 401, "SESSAO_EXPIRADA", "Sua sessão expirou. Entre novamente.");
    }

    // Refresh Token Rotation: reuso de token já rotacionado revoga todas as sessões da conta.
    if (stored.revoked_at !== null) {
      await deps.store.revokeAllAccountTokens(stored.account_id, now);
      deleteCookie(c, REFRESH_COOKIE_NAME, { path: "/auth" });
      return apiError(
        c,
        401,
        "SESSAO_REVOGADA",
        "Por segurança, sua sessão foi encerrada. Entre novamente.",
      );
    }

    const account = await deps.store.getAccountById(stored.account_id);
    if (!account || account.deleted_at !== null) {
      deleteCookie(c, REFRESH_COOKIE_NAME, { path: "/auth" });
      return apiError(c, 401, "CONTA_INVALIDA", "Conta indisponível. Entre novamente.");
    }

    await deps.store.revokeRefreshToken(tokenHash, now);

    const newRefresh = generateRandomToken(32);
    const newRefreshHash = await sha256Hex(newRefresh);
    await deps.store.createRefreshToken({
      token_hash: newRefreshHash,
      account_id: account.id,
      expires_at: now + AUTH_LIMITS.refreshTokenTtlSeconds,
      revoked_at: null,
    });

    const authorKey = await hmacSha256Hex(deps.linkKey, account.id);
    const accessToken = await signEs256Jwt(deps.jwtPrivateJwk, {
      sub: authorKey,
      role: account.role,
      iat: now,
      exp: now + AUTH_LIMITS.jwtTtlSeconds,
    });

    setCookie(c, REFRESH_COOKIE_NAME, newRefresh, {
      httpOnly: true,
      secure: deps.isProduction,
      sameSite: "Strict",
      path: "/auth",
      maxAge: AUTH_LIMITS.refreshTokenTtlSeconds,
    });

    return c.json({ accessToken });
  });

  app.post("/auth/logout", async (c) => {
    const rawToken = getCookie(c, REFRESH_COOKIE_NAME);
    if (rawToken) {
      const tokenHash = await sha256Hex(rawToken);
      await deps.store.revokeRefreshToken(tokenHash, nowSeconds());
    }
    deleteCookie(c, REFRESH_COOKIE_NAME, { path: "/auth" });
    return c.body(null, 204);
  });

  app.post("/auth/delete-account", async (c) => {
    const rawToken = getCookie(c, REFRESH_COOKIE_NAME);
    if (!rawToken) {
      return apiError(c, 401, "NAO_AUTENTICADO", "Entre na sua conta antes de excluí-la.");
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = DeleteAccountSchema.safeParse(raw);
    if (!parsed.success) {
      return apiError(
        c,
        400,
        "DADOS_INVALIDOS",
        parsed.error.issues[0]?.message ?? "Confirmação de exclusão inválida.",
      );
    }

    const now = nowSeconds();
    const tokenHash = await sha256Hex(rawToken);
    const stored = await deps.store.getRefreshToken(tokenHash);
    if (!stored || stored.revoked_at !== null || stored.expires_at <= now) {
      return apiError(c, 401, "SESSAO_EXPIRADA", "Sua sessão expirou. Entre novamente.");
    }

    if (parsed.data.mode === "apagar" && deps.deleteAuthorContent) {
      const authorKey = await hmacSha256Hex(deps.linkKey, stored.account_id);
      await deps.deleteAuthorContent(authorKey);
    }

    await deps.store.revokeAllAccountTokens(stored.account_id, now);
    await deps.store.markAccountDeleted(stored.account_id, now);
    deleteCookie(c, REFRESH_COOKIE_NAME, { path: "/auth" });
    return c.body(null, 204);
  });

  return app;
}
