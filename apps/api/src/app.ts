import {
  CreateAnswerSchema,
  CreateAppealSchema,
  CreateFlagSchema,
  CreateQuestionSchema,
  CreateReportSchema,
  ModerationActionSchema,
  OfficialReportSchema,
  ReportCategorySchema,
  VoteAnswerSchema,
  VoteReportSchema,
  type ApiErrorResponse,
  type JwtClaims,
  type MeResponse,
  type ReportCategory,
} from "@salvavia/shared";
import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import { verifyEs256Jwt } from "./jwt.js";
import { DomainError, type ContentStore } from "./types.js";

export interface ApiAppDeps {
  store: ContentStore;
  jwtPublicJwk: JsonWebKey;
  allowedOrigin: string;
  fetchCep?: (cepDigits: string) => Promise<Record<string, unknown> | null>;
  now?: () => number;
}

type Variables = {
  claims?: JwtClaims;
};

function apiError(
  c: Context,
  status: 400 | 401 | 403 | 404 | 409 | 429 | 502,
  code: string,
  message: string,
) {
  const payload: ApiErrorResponse = { error: { code, message } };
  return c.json(payload, status);
}

async function defaultFetchCep(cepDigits: string): Promise<Record<string, unknown> | null> {
  const res = await fetch(`https://viacep.com.br/ws/${cepDigits}/json/`);
  if (!res.ok) return null;
  const data = (await res.json()) as Record<string, unknown>;
  if (data.erro) return null;
  return {
    cep: data.cep ?? cepDigits,
    logradouro: data.logradouro ?? "",
    bairro: data.bairro ?? "",
    localidade: data.localidade ?? "Salvador",
    uf: data.uf ?? "BA",
  };
}

export function createApiApp(deps: ApiAppDeps) {
  const app = new Hono<{ Variables: Variables }>();
  const nowSeconds = deps.now ?? (() => Math.floor(Date.now() / 1000));
  const nowDate = () => new Date(nowSeconds() * 1000);
  const fetchCep = deps.fetchCep ?? defaultFetchCep;

  app.use(
    "/api/*",
    cors({
      origin: deps.allowedOrigin,
      allowMethods: ["GET", "POST", "DELETE", "OPTIONS"],
      allowHeaders: ["Content-Type", "Authorization"],
    }),
  );

  app.onError((err, c) => {
    if (err instanceof DomainError) {
      return apiError(c, err.status, err.code, err.message);
    }
    return apiError(c, 400, "ERRO_INTERNO", "Não foi possível processar a solicitação.");
  });

  app.get("/health", (c) => c.json({ ok: true, service: "api" }));

  const optionalAuth = async (c: Context<{ Variables: Variables }>, next: () => Promise<void>) => {
    const authHeader = c.req.header("Authorization");
    if (authHeader?.startsWith("Bearer ")) {
      const token = authHeader.slice("Bearer ".length).trim();
      const claims = await verifyEs256Jwt(token, deps.jwtPublicJwk, nowSeconds());
      if (claims) c.set("claims", claims);
    }
    await next();
  };

  const requireAuth = async (c: Context<{ Variables: Variables }>, next: () => Promise<void>) => {
    const authHeader = c.req.header("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return apiError(c, 401, "NAO_AUTENTICADO", "Entre com seu e-mail para acessar este recurso.");
    }
    const token = authHeader.slice("Bearer ".length).trim();
    const claims = await verifyEs256Jwt(token, deps.jwtPublicJwk, nowSeconds());
    if (!claims) {
      return apiError(
        c,
        401,
        "TOKEN_INVALIDO",
        "Sua sessão expirou ou é inválida. Atualize a sessão ou entre novamente.",
      );
    }
    c.set("claims", claims);
    await next();
  };

  const requireModerator = async (
    c: Context<{ Variables: Variables }>,
    next: () => Promise<void>,
  ) => {
    const claims = c.get("claims");
    if (!claims || claims.role !== "moderator") {
      return apiError(c, 403, "SEM_PERMISSAO", "Recurso exclusivo da equipe de moderação.");
    }
    await next();
  };

  // --- Relatos ---
  app.get("/api/reports", optionalAuth, async (c) => {
    const rawCats = c.req.query("categories");
    let categories: ReportCategory[] | undefined;
    if (rawCats) {
      const parsed = rawCats
        .split(",")
        .map((s) => ReportCategorySchema.safeParse(s.trim()))
        .filter((r) => r.success)
        .map((r) => r.data);
      if (parsed.length) categories = parsed;
    }

    const viewer = c.get("claims")?.sub;
    const reports = await deps.store.listPublicReports({
      categories,
      viewerAuthorKey: viewer,
      now: nowDate(),
    });

    if (!viewer) {
      c.header("Cache-Control", "public, max-age=30");
    }
    return c.json({ reports });
  });

  app.get("/api/reports/near", requireAuth, async (c) => {
    const lat = Number(c.req.query("lat"));
    const lng = Number(c.req.query("lng"));
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return apiError(c, 400, "COORDENADAS_INVALIDAS", "Informe latitude e longitude válidas.");
    }
    const reports = await deps.store.listNearReports({
      lat,
      lng,
      authorKey: c.get("claims")!.sub,
      now: nowDate(),
    });
    return c.json({ reports });
  });

  app.post("/api/reports", requireAuth, async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = CreateReportSchema.safeParse(raw);
    if (!parsed.success) {
      return apiError(
        c,
        400,
        "DADOS_INVALIDOS",
        parsed.error.issues[0]?.message ?? "Verifique os campos do relato.",
      );
    }
    const report = await deps.store.createReport(c.get("claims")!.sub, parsed.data, nowDate());
    return c.json({ report }, 201);
  });

  app.get("/api/me/reports", requireAuth, async (c) => {
    const reports = await deps.store.listAuthorReports(c.get("claims")!.sub);
    return c.json({ reports });
  });

  app.delete("/api/reports/:id", requireAuth, async (c) => {
    await deps.store.deleteOwnReport(c.req.param("id"), c.get("claims")!.sub);
    return c.body(null, 204);
  });

  app.post("/api/reports/:id/vote", requireAuth, async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = VoteReportSchema.safeParse(raw);
    if (!parsed.success) {
      return apiError(
        c,
        400,
        "DADOS_INVALIDOS",
        parsed.error.issues[0]?.message ?? "Informe se confirma ou refuta e sua localização.",
      );
    }
    const report = await deps.store.voteReport(
      c.req.param("id"),
      c.get("claims")!.sub,
      parsed.data,
      nowDate(),
    );
    return c.json({ report });
  });

  // --- Perguntas do bairro ---
  app.get("/api/questions", optionalAuth, async (c) => {
    const questions = await deps.store.listQuestions(c.get("claims")?.sub);
    return c.json({ questions });
  });

  app.post("/api/questions", requireAuth, async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = CreateQuestionSchema.safeParse(raw);
    if (!parsed.success) {
      return apiError(
        c,
        400,
        "DADOS_INVALIDOS",
        parsed.error.issues[0]?.message ?? "Verifique os campos da pergunta.",
      );
    }
    const question = await deps.store.createQuestion(c.get("claims")!.sub, parsed.data, nowDate());
    return c.json({ question }, 201);
  });

  app.get("/api/questions/:id", optionalAuth, async (c) => {
    const result = await deps.store.getQuestionWithAnswers(
      c.req.param("id"),
      c.get("claims")?.sub,
    );
    if (!result) {
      return apiError(c, 404, "PERGUNTA_NAO_ENCONTRADA", "Pergunta não encontrada.");
    }
    return c.json(result);
  });

  app.post("/api/questions/:id/answers", requireAuth, async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = CreateAnswerSchema.safeParse(raw);
    if (!parsed.success) {
      return apiError(
        c,
        400,
        "DADOS_INVALIDOS",
        parsed.error.issues[0]?.message ?? "Escreva uma resposta válida.",
      );
    }
    const answer = await deps.store.createAnswer(
      c.req.param("id"),
      c.get("claims")!.sub,
      parsed.data,
      nowDate(),
    );
    return c.json({ answer }, 201);
  });

  app.post("/api/answers/:id/vote", requireAuth, async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = VoteAnswerSchema.safeParse(raw);
    if (!parsed.success) {
      return apiError(c, 400, "DADOS_INVALIDOS", "Informe 'up' ou 'down'.");
    }
    const counts = await deps.store.voteAnswer(
      c.req.param("id"),
      c.get("claims")!.sub,
      parsed.data.dir,
    );
    return c.json(counts);
  });

  // --- CEP Proxy ---
  app.get("/api/cep/:cep", async (c) => {
    const digits = c.req.param("cep").replace(/\D/g, "");
    if (!/^\d{8}$/.test(digits)) {
      return apiError(c, 400, "CEP_INVALIDO", "Informe um CEP válido com 8 dígitos.");
    }
    const data = await fetchCep(digits);
    if (!data) {
      return apiError(c, 404, "CEP_NAO_ENCONTRADO", "CEP não encontrado.");
    }
    c.header("Cache-Control", "public, max-age=2592000"); // 30 dias
    return c.json(data);
  });

  // --- Denúncias e Moderação ---
  app.post("/api/flags", requireAuth, async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = CreateFlagSchema.safeParse(raw);
    if (!parsed.success) {
      return apiError(
        c,
        400,
        "DADOS_INVALIDOS",
        parsed.error.issues[0]?.message ?? "Verifique os dados da denúncia.",
      );
    }
    const result = await deps.store.createFlag(c.get("claims")!.sub, parsed.data, nowDate());
    return c.json(result, 201);
  });

  app.get("/api/moderation/queue", requireAuth, requireModerator, async (c) => {
    const items = await deps.store.getModerationQueue(c.get("claims")!.sub, nowDate());
    return c.json({ items });
  });

  app.post("/api/moderation/:queueId/action", requireAuth, requireModerator, async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = ModerationActionSchema.safeParse(raw);
    if (!parsed.success) {
      return apiError(c, 400, "DADOS_INVALIDOS", "Ação de moderação inválida.");
    }
    const claims = c.get("claims")!;
    const result = await deps.store.applyModerationAction(
      c.req.param("queueId"),
      claims.sub,
      claims.role,
      parsed.data,
      nowDate(),
    );
    return c.json(result);
  });

  app.post("/api/moderation/appeals", requireAuth, async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = CreateAppealSchema.safeParse(raw);
    if (!parsed.success) {
      return apiError(
        c,
        400,
        "DADOS_INVALIDOS",
        parsed.error.issues[0]?.message ?? "Explique o motivo do recurso.",
      );
    }
    const result = await deps.store.createAppeal(c.get("claims")!.sub, parsed.data, nowDate());
    return c.json(result, 201);
  });

  app.post("/api/official/reports", requireAuth, requireModerator, async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = OfficialReportSchema.safeParse(raw);
    if (!parsed.success) {
      return apiError(
        c,
        400,
        "DADOS_INVALIDOS",
        parsed.error.issues[0]?.message ?? "Verifique os campos da fonte oficial.",
      );
    }
    const report = await deps.store.createOfficialReport(
      c.get("claims")!.sub,
      parsed.data,
      nowDate(),
    );
    return c.json({ report }, 201);
  });

  // --- Perfil e Métricas ---
  app.get("/api/me", requireAuth, async (c) => {
    const claims = c.get("claims")!;
    const profile = await deps.store.getOrCreateAuthorProfile(claims.sub);

    const payload: MeResponse = {
      authorKeyPresent: true,
      role: claims.role,
      trust: profile.trust,
      counts: profile.counts,
      notices: profile.notices,
    };

    return c.json(payload);
  });

  app.get("/api/me/export", requireAuth, async (c) => {
    const data = await deps.store.exportAuthorData(c.get("claims")!.sub);
    return c.json(data);
  });

  app.get("/api/metrics/public", async (c) => {
    const metrics = await deps.store.getPublicMetrics(nowDate());
    c.header("Cache-Control", "public, max-age=60");
    return c.json(metrics);
  });

  app.get("/api/metrics/team", requireAuth, requireModerator, async (c) => {
    const metrics = await deps.store.getTeamMetrics(nowDate());
    return c.json(metrics);
  });

  // --- Rota interna via Service Binding (exclusão de conta) ---
  app.delete("/internal/authors/:authorKey/content", async (c) => {
    await deps.store.deleteAuthorContent(c.req.param("authorKey"));
    return c.body(null, 204);
  });

  return app;
}
