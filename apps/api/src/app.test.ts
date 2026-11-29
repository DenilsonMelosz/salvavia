import { beforeEach, describe, expect, it } from "vitest";
import { createApiApp } from "./app.js";
import { InMemoryContentStore } from "./memory-store.js";

async function signTestJwt(
  privateJwk: JsonWebKey,
  claims: { sub: string; role: "user" | "moderator" | "legal"; iat: number; exp: number },
): Promise<string> {
  const encode = (obj: unknown) =>
    btoa(JSON.stringify(obj)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  const key = await crypto.subtle.importKey(
    "jwk",
    privateJwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const input = `${encode({ alg: "ES256", typ: "JWT" })}.${encode(claims)}`;
  const sig = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    new TextEncoder().encode(input),
  );
  const sigB64 = btoa(String.fromCharCode(...new Uint8Array(sig)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
  return `${input}.${sigB64}`;
}

describe("apps/api Fase 0 e Fase 1", () => {
  let jwtPrivateJwk: JsonWebKey;
  let jwtPublicJwk: JsonWebKey;
  let clock: number;
  let store: InMemoryContentStore;
  let app: ReturnType<typeof createApiApp>;

  const tokenFor = (sub: string, role: "user" | "moderator" = "user") =>
    signTestJwt(jwtPrivateJwk, { sub, role, iat: clock, exp: clock + 900 });

  beforeEach(async () => {
    clock = 1_700_000_000;
    const pair = (await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      true,
      ["sign", "verify"],
    )) as CryptoKeyPair;
    jwtPrivateJwk = (await crypto.subtle.exportKey("jwk", pair.privateKey)) as JsonWebKey;
    jwtPublicJwk = (await crypto.subtle.exportKey("jwk", pair.publicKey)) as JsonWebKey;

    store = new InMemoryContentStore();
    store.deterministicPublishDelay = true;

    app = createApiApp({
      store,
      jwtPublicJwk,
      allowedOrigin: "http://localhost:5173",
      fetchCep: async (cep) =>
        cep === "40020000" ? { cep: "40020-000", bairro: "Centro", localidade: "Salvador" } : null,
      now: () => clock,
    });
  });

  it("rejeita /api/me sem Bearer token e com token expirado", async () => {
    const res1 = await app.request("/api/me");
    expect(res1.status).toBe(401);

    const expired = await signTestJwt(jwtPrivateJwk, {
      sub: "a1",
      role: "user",
      iat: clock - 1000,
      exp: clock - 10,
    });
    const res2 = await app.request("/api/me", { headers: { Authorization: `Bearer ${expired}` } });
    expect(res2.status).toBe(401);
  });

  it("cria relato com atraso de publicação, valida no local (300m) até confirmar e sobe confiança", async () => {
    const authorToken = await tokenFor("author_1");
    const v1Token = await tokenFor("voter_1");
    const v2Token = await tokenFor("voter_2");

    const createRes = await app.request("/api/reports", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${authorToken}` },
      body: JSON.stringify({
        category: "alagamento",
        subtype: "rua",
        details: { altura: "Acima do joelho" },
        lat: -12.9714,
        lng: -38.5014,
        neighborhood: "Barra",
        body: "Rua alagada perto do farol",
      }),
    });
    expect(createRes.status).toBe(201);
    const { report } = (await createRes.json()) as { report: { id: string; severity: string } };
    expect(report.severity).toBe("alta");

    // Antes do atraso de publicação (60s), não aparece na lista pública
    const beforeDelay = await app.request("/api/reports");
    expect(((await beforeDelay.json()) as { reports: unknown[] }).reports).toHaveLength(0);

    // Avança 61s: agora aparece na lista pública sem expor author_key
    clock += 61;
    const afterDelay = await app.request("/api/reports");
    const pubText = await afterDelay.text();
    expect(pubText).not.toContain("author_1");
    expect((JSON.parse(pubText) as { reports: unknown[] }).reports).toHaveLength(1);

    // Autor não pode votar no próprio relato
    const selfVote = await app.request(`/api/reports/${report.id}/vote`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${authorToken}` },
      body: JSON.stringify({ kind: "confirm", deviceLat: -12.9715, deviceLng: -38.5014 }),
    });
    expect(selfVote.status).toBe(403);

    // Dois votos presenciais (peso 1.5 cada = 3.0 >= neededWeight 3.0) confirmam o relato
    const vote1 = await app.request(`/api/reports/${report.id}/vote`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${v1Token}` },
      body: JSON.stringify({ kind: "confirm", deviceLat: -12.9718, deviceLng: -38.5014 }),
    });
    expect(vote1.status).toBe(200);
    expect(((await vote1.json()) as { report: { status: string } }).report.status).toBe(
      "em_verificacao",
    );

    const vote2 = await app.request(`/api/reports/${report.id}/vote`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${v2Token}` },
      body: JSON.stringify({ kind: "confirm", deviceLat: -12.9719, deviceLng: -38.5015 }),
    });
    expect(vote2.status).toBe(200);
    expect(((await vote2.json()) as { report: { status: string } }).report.status).toBe(
      "confirmado",
    );

    // Confiança do autor subiu de 50 para 52
    const meRes = await app.request("/api/me", {
      headers: { Authorization: `Bearer ${authorToken}` },
    });
    expect(((await meRes.json()) as { trust: number }).trust).toBe(52);
  });

  it("coloca pergunta sobre segurança em revisão, modera e oculta após 3 denúncias", async () => {
    const userToken = await tokenFor("user_q");
    const modToken = await tokenFor("mod_1", "moderator");

    const qRes = await app.request("/api/questions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        placeLabel: "Rua da Paciência, Rio Vermelho",
        cep: "41950-000",
        body: "Essa rua tem muito assalto à noite ou é movimentada?",
      }),
    });
    expect(qRes.status).toBe(201);
    const { question } = (await qRes.json()) as { question: { id: string; review: string } };
    expect(question.review).toBe("em_revisao");

    // Público não vê pergunta em revisão
    const pubList = await app.request("/api/questions");
    expect(((await pubList.json()) as { questions: unknown[] }).questions).toHaveLength(0);

    // Moderador vê na fila e publica
    const queueRes = await app.request("/api/moderation/queue", {
      headers: { Authorization: `Bearer ${modToken}` },
    });
    const { items } = (await queueRes.json()) as { items: Array<{ id: string }> };
    expect(items).toHaveLength(1);

    const pubAction = await app.request(`/api/moderation/${items[0]!.id}/action`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${modToken}` },
      body: JSON.stringify({ action: "publicar" }),
    });
    expect(pubAction.status).toBe(200);

    // Agora o público vê a pergunta
    const pubListAfter = await app.request("/api/questions");
    expect(((await pubListAfter.json()) as { questions: unknown[] }).questions).toHaveLength(1);

    // 3 denúncias ocultam automaticamente
    for (const u of ["f1", "f2", "f3"]) {
      const fRes = await app.request("/api/flags", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${await tokenFor(u)}` },
        body: JSON.stringify({ targetType: "question", targetId: question.id, reason: "ofensiva" }),
      });
      expect(fRes.status).toBe(201);
    }

    const pubListHidden = await app.request("/api/questions");
    expect(((await pubListHidden.json()) as { questions: unknown[] }).questions).toHaveLength(0);
  });

  it("consulta CEP via proxy e apaga conteúdo na rota interna", async () => {
    const cepRes = await app.request("/api/cep/40020-000");
    expect(cepRes.status).toBe(200);
    expect(cepRes.headers.get("cache-control")).toContain("max-age=2592000");

    const authorToken = await tokenFor("author_del");
    await app.request("/api/reports", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${authorToken}` },
      body: JSON.stringify({
        category: "transito",
        subtype: "obra",
        lat: -12.9714,
        lng: -38.5014,
        body: "Obra na pista",
      }),
    });

    const delRes = await app.request("/internal/authors/author_del/content", {
      method: "DELETE",
    });
    expect(delRes.status).toBe(204);

    clock += 120;
    const list = await app.request("/api/reports");
    expect(((await list.json()) as { reports: unknown[] }).reports).toHaveLength(0);
  });

  it("permite ao próprio autor listar e excluir seu relato, mas bloqueia outro usuário", async () => {
    const ownerToken = await tokenFor("owner_1");
    const otherToken = await tokenFor("other_1");

    const createRes = await app.request("/api/reports", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({
        category: "ruido",
        subtype: "paredao",
        lat: -12.9225,
        lng: -38.4044,
        neighborhood: "Trobogy",
        body: "Paredão na rua",
      }),
    });
    const { report } = (await createRes.json()) as { report: { id: string } };

    const myReportsRes = await app.request("/api/me/reports", {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    expect(myReportsRes.status).toBe(200);
    expect(((await myReportsRes.json()) as { reports: unknown[] }).reports).toHaveLength(1);

    const forbiddenDel = await app.request(`/api/reports/${report.id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${otherToken}` },
    });
    expect(forbiddenDel.status).toBe(403);

    const okDel = await app.request(`/api/reports/${report.id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    expect(okDel.status).toBe(204);

    const afterDel = await app.request("/api/me/reports", {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    expect(((await afterDel.json()) as { reports: unknown[] }).reports).toHaveLength(0);
  });
});
