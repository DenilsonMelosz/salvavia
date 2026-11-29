import type {
  ApiErrorResponse,
  CreateAnswerInput,
  CreateQuestionInput,
  CreateReportInput,
  MeResponse,
  ReportCategory,
  Severity,
  VoteReportInput,
} from "@salvavia/shared";

const AUTH_BASE_URL =
  import.meta.env.VITE_AUTH_URL ?? (import.meta.env.DEV ? "http://localhost:8787" : "");
const API_BASE_URL =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? "http://localhost:8788" : "");

export class ApiClientError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
  ) {
    super(message);
  }
}

export interface PublicReport {
  id: string;
  category: ReportCategory;
  subtype: string;
  details: Record<string, string | string[]>;
  severity: Severity;
  status: string;
  lat: number;
  lng: number;
  neighborhood: string | null;
  body: string;
  source: string;
  sourceUrl: string | null;
  confirmWeight: number;
  refuteWeight: number;
  neededWeight: number;
  createdAtRounded: string;
  expiresAt: string;
}

export interface PublicQuestion {
  id: string;
  placeLabel: string;
  cep: string | null;
  body: string;
  review: "publicada" | "em_revisao" | "recusada";
  answerCount: number;
  createdAtRounded: string;
}

export interface PublicAnswer {
  id: string;
  questionId: string;
  body: string;
  up: number;
  down: number;
  credibility: string;
  createdAtRounded: string;
}

export interface ModerationQueueItem {
  id: string;
  targetType: "report" | "question" | "answer";
  targetId: string;
  reason: string;
  origin: "denuncia" | "revisao_seguranca" | "deteccao_pessoa";
  dueAt: string;
  createdAt: string;
  slaFractionConsumed: number;
  contentPreview: string;
  flagCount: number;
}

export interface PublicMetrics {
  totalsByCategory: Record<ReportCategory, number>;
  reportsBySource: Array<{ source: string; count: number }>;
  neighborhoods: Array<{ neighborhood: string; count: number }>;
  dailySeries: Array<{ day: string; reports: number; confirmed: number }>;
  moderation?: {
    openCount: number;
    oldestMinutes: number;
    medianResponseMinutes: number;
    withinDuePercent: number;
  };
}

async function parseError(res: Response): Promise<ApiClientError> {
  try {
    const body = (await res.json()) as ApiErrorResponse;
    if (body?.error?.code && body?.error?.message) {
      return new ApiClientError(body.error.code, body.error.message, res.status);
    }
  } catch {
    // fallback abaixo
  }
  return new ApiClientError("ERRO_REDE", "Não foi possível concluir a requisição.", res.status);
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) throw await parseError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export function requestLoginCode(email: string, turnstileToken: string): Promise<void> {
  return apiJson(`${AUTH_BASE_URL}/auth/request-code`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ email, turnstileToken }),
  });
}

export async function verifyLoginCode(email: string, code: string): Promise<string> {
  const data = await apiJson<{ accessToken: string }>(`${AUTH_BASE_URL}/auth/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ email, code }),
  });
  return data.accessToken;
}

export async function refreshAccessToken(): Promise<string> {
  const data = await apiJson<{ accessToken: string }>(`${AUTH_BASE_URL}/auth/refresh`, {
    method: "POST",
    credentials: "include",
  });
  return data.accessToken;
}

export function logoutSession(): Promise<void> {
  return apiJson(`${AUTH_BASE_URL}/auth/logout`, {
    method: "POST",
    credentials: "include",
  });
}

export function deleteMyAccount(mode: "desvincular" | "apagar"): Promise<void> {
  return apiJson(`${AUTH_BASE_URL}/auth/delete-account`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ mode, confirm: "EXCLUIR" }),
  });
}

export function fetchMyProfile(accessToken: string): Promise<MeResponse> {
  return apiJson(`${API_BASE_URL}/api/me`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

export function exportMyData(accessToken: string): Promise<Record<string, unknown>> {
  return apiJson(`${API_BASE_URL}/api/me/export`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

export async function fetchMyReports(accessToken: string): Promise<PublicReport[]> {
  const data = await apiJson<{ reports: PublicReport[] }>(`${API_BASE_URL}/api/me/reports`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return data.reports;
}

export function deleteMyReport(accessToken: string, reportId: string): Promise<void> {
  return apiJson(`${API_BASE_URL}/api/reports/${reportId}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

export async function fetchPublicReports(categories?: ReportCategory[]): Promise<PublicReport[]> {
  if (!API_BASE_URL) return [];
  const qs = categories?.length ? `?categories=${encodeURIComponent(categories.join(","))}` : "";
  const data = await apiJson<{ reports: PublicReport[] }>(`${API_BASE_URL}/api/reports${qs}`);
  return data.reports;
}

export async function fetchNearReports(
  accessToken: string,
  lat: number,
  lng: number,
): Promise<PublicReport[]> {
  const data = await apiJson<{ reports: PublicReport[] }>(
    `${API_BASE_URL}/api/reports/near?lat=${lat}&lng=${lng}`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  return data.reports;
}

export async function createReport(
  accessToken: string,
  input: CreateReportInput,
): Promise<PublicReport> {
  const data = await apiJson<{ report: PublicReport }>(`${API_BASE_URL}/api/reports`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(input),
  });
  return data.report;
}

export async function voteReport(
  accessToken: string,
  reportId: string,
  input: VoteReportInput,
): Promise<PublicReport> {
  const data = await apiJson<{ report: PublicReport }>(
    `${API_BASE_URL}/api/reports/${reportId}/vote`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(input),
    },
  );
  return data.report;
}

export async function fetchQuestions(accessToken?: string | null): Promise<PublicQuestion[]> {
  const headers: Record<string, string> = {};
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  const data = await apiJson<{ questions: PublicQuestion[] }>(`${API_BASE_URL}/api/questions`, {
    headers,
  });
  return data.questions;
}

export function fetchQuestionDetail(
  questionId: string,
  accessToken?: string | null,
): Promise<{ question: PublicQuestion; answers: PublicAnswer[] }> {
  const headers: Record<string, string> = {};
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  return apiJson(`${API_BASE_URL}/api/questions/${questionId}`, { headers });
}

export async function createQuestion(
  accessToken: string,
  input: CreateQuestionInput,
): Promise<PublicQuestion> {
  const data = await apiJson<{ question: PublicQuestion }>(`${API_BASE_URL}/api/questions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(input),
  });
  return data.question;
}

export async function createAnswer(
  accessToken: string,
  questionId: string,
  input: CreateAnswerInput,
): Promise<PublicAnswer> {
  const data = await apiJson<{ answer: PublicAnswer }>(
    `${API_BASE_URL}/api/questions/${questionId}/answers`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(input),
    },
  );
  return data.answer;
}

export function voteAnswer(
  accessToken: string,
  answerId: string,
  dir: "up" | "down",
): Promise<{ up: number; down: number }> {
  return apiJson(`${API_BASE_URL}/api/answers/${answerId}/vote`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ dir }),
  });
}

export function lookupCep(cep: string): Promise<{ bairro?: string; logradouro?: string }> {
  return apiJson(`${API_BASE_URL}/api/cep/${encodeURIComponent(cep)}`);
}

export function createFlag(
  accessToken: string,
  targetType: "report" | "question" | "answer",
  targetId: string,
  reason: "falsa" | "ofensiva" | "dados" | "spam" | "outro",
): Promise<{ hidden: boolean }> {
  return apiJson(`${API_BASE_URL}/api/flags`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ targetType, targetId, reason }),
  });
}

export async function fetchModerationQueue(accessToken: string): Promise<ModerationQueueItem[]> {
  const data = await apiJson<{ items: ModerationQueueItem[] }>(
    `${API_BASE_URL}/api/moderation/queue`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  return data.items;
}

export function applyModerationAction(
  accessToken: string,
  queueId: string,
  action: "manter" | "publicar" | "ocultar" | "remover" | "restringir",
  note?: string,
): Promise<{ ok: true }> {
  return apiJson(`${API_BASE_URL}/api/moderation/${queueId}/action`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ action, note }),
  });
}

export function createAppeal(
  accessToken: string,
  actionId: string,
  text: string,
): Promise<{ ok: true }> {
  return apiJson(`${API_BASE_URL}/api/moderation/appeals`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ actionId, text }),
  });
}

export function createOfficialReport(
  accessToken: string,
  input: {
    category: ReportCategory;
    subtype: string;
    severity: Severity;
    lat: number;
    lng: number;
    neighborhood?: string;
    body: string;
    source: string;
    sourceUrl: string;
  },
): Promise<{ report: PublicReport }> {
  return apiJson(`${API_BASE_URL}/api/official/reports`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(input),
  });
}

export function fetchPublicMetrics(): Promise<PublicMetrics> {
  return apiJson(`${API_BASE_URL}/api/metrics/public`);
}

export function fetchTeamMetrics(accessToken: string): Promise<PublicMetrics> {
  return apiJson(`${API_BASE_URL}/api/metrics/team`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}
