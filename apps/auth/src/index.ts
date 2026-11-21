import { createAuthApp } from "./app.js";
import { DevConsoleEmailProvider, ResendEmailProvider } from "./email.js";
import { D1IdentityStore } from "./store.js";

export interface AuthEnv {
  IDENTITY_DB: D1Database;
  CONTENT_API?: Fetcher;
  ENVIRONMENT?: string;
  LEGAL_ACCESS_LOG?: string;
  ALLOWED_ORIGIN?: string;
  EMAIL_KEY: string;
  LINK_KEY: string;
  JWT_PRIVATE_JWK: string;
  LEGAL_LOG_PUBLIC_JWK?: string;
  TURNSTILE_SECRET_KEY?: string;
  EMAIL_API_KEY?: string;
}

async function verifyTurnstileToken(
  secret: string | undefined,
  token: string,
  ip: string | null,
  isProduction: boolean,
): Promise<boolean> {
  if (!isProduction && !secret) {
    return token.length > 0;
  }
  if (!secret) return false;

  const form = new URLSearchParams({ secret, response: token });
  if (ip) form.set("remoteip", ip);

  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: form,
  });
  if (!res.ok) return false;
  const data = (await res.json()) as { success?: boolean };
  return data.success === true;
}

export default {
  async fetch(request: Request, env: AuthEnv): Promise<Response> {
    const isProduction = env.ENVIRONMENT === "production";
    const jwtPrivateJwk = JSON.parse(env.JWT_PRIVATE_JWK) as JsonWebKey;
    const legalLogPublicJwk = env.LEGAL_LOG_PUBLIC_JWK
      ? (JSON.parse(env.LEGAL_LOG_PUBLIC_JWK) as JsonWebKey)
      : null;

    const app = createAuthApp({
      store: new D1IdentityStore(env.IDENTITY_DB),
      emailProvider:
        isProduction && env.EMAIL_API_KEY
          ? new ResendEmailProvider(env.EMAIL_API_KEY)
          : new DevConsoleEmailProvider(),
      verifyTurnstile: (token, ip) =>
        verifyTurnstileToken(env.TURNSTILE_SECRET_KEY, token, ip, isProduction),
      deleteAuthorContent: env.CONTENT_API
        ? async (authorKey: string) => {
            const res = await env.CONTENT_API!.fetch(
              `http://internal/internal/authors/${encodeURIComponent(authorKey)}/content`,
              { method: "DELETE" },
            );
            if (!res.ok) {
              throw new Error(`Falha ao apagar conteúdo do autor: ${res.status}`);
            }
          }
        : undefined,
      emailKey: env.EMAIL_KEY,
      linkKey: env.LINK_KEY,
      jwtPrivateJwk,
      legalLogPublicJwk,
      legalAccessLogEnabled: env.LEGAL_ACCESS_LOG !== "off",
      allowedOrigin: env.ALLOWED_ORIGIN ?? "http://localhost:5173",
      isProduction,
    });

    return app.fetch(request);
  },

  async scheduled(_event: ScheduledEvent, env: AuthEnv): Promise<void> {
    const store = new D1IdentityStore(env.IDENTITY_DB);
    await store.purgeExpired(Math.floor(Date.now() / 1000));
  },
};
