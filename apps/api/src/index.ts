import { createApiApp } from "./app.js";
import { PostgresContentStore } from "./store.js";

export interface ApiEnv {
  DATABASE_URL: string;
  JWT_PUBLIC_JWK: string;
  ALLOWED_ORIGIN?: string;
}

export default {
  async fetch(request: Request, env: ApiEnv): Promise<Response> {
    const jwtPublicJwk = JSON.parse(env.JWT_PUBLIC_JWK) as JsonWebKey;
    const app = createApiApp({
      store: new PostgresContentStore(env.DATABASE_URL),
      jwtPublicJwk,
      allowedOrigin: env.ALLOWED_ORIGIN ?? "http://localhost:5173",
    });

    return app.fetch(request);
  },
};
