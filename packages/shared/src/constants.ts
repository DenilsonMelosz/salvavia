export const MVP_CATEGORIES = ["alagamento", "transito", "infraestrutura"] as const;
export type ReportCategory = (typeof MVP_CATEGORIES)[number];

export const REPORT_STATUSES = [
  "pendente",
  "em_verificacao",
  "confirmado",
  "refutado",
  "expirado",
] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const SEVERITIES = ["baixa", "media", "alta"] as const;
export type Severity = (typeof SEVERITIES)[number];

export const ACCOUNT_ROLES = ["user", "moderator", "legal"] as const;
export type AccountRole = (typeof ACCOUNT_ROLES)[number];

/** Validade inicial por categoria em segundos (AGENTS.md, seção 8). */
export const CATEGORY_TTL_SECONDS: Record<ReportCategory, number> = {
  transito: 45 * 60,
  alagamento: 3 * 60 * 60,
  infraestrutura: 30 * 24 * 60 * 60,
};

/** Fator máximo de renovação do prazo por confirmações (dobro do original). */
export const MAX_TTL_MULTIPLIER = 2;

/** Atraso aleatório de publicação em segundos (1 a 4 minutos). */
export const PUBLISH_DELAY_SECONDS = {
  min: 60,
  max: 4 * 60,
} as const;

/** Regras de validação comunitária e confiança (AGENTS.md, seção 8). */
export const VALIDATION_RULES = {
  nearRadiusMeters: 300,
  nearMultiplier: 1.5,
  defaultNeededWeight: 3.0,
  denseAreaNeededWeight: 5.0,
  denseAreaThreshold7d: 20,
  initialTrust: 50,
  minTrust: 0,
  maxTrust: 100,
  trustGainOnConfirm: 2,
  trustLossOnRefuteOrRemoval: 5,
  impossibleTravelMeters: 10_000,
  impossibleTravelSeconds: 60,
} as const;

/** Limites de uso por autor (AGENTS.md, seção 8). */
export const AUTHOR_RATE_LIMITS = {
  reportsPerHour: 10,
  votesPerHour: 60,
  questionsPerDay: 5,
  answersPerDay: 30,
} as const;

/** Autenticação e código de login (AGENTS.md, seção 6 e 7). */
export const AUTH_LIMITS = {
  codeLength: 6,
  codeTtlSeconds: 10 * 60,
  codeResendCooldownSeconds: 60,
  maxCodeAttempts: 5,
  jwtTtlSeconds: 15 * 60,
  refreshTokenTtlSeconds: 30 * 24 * 60 * 60,
  accessLogRetentionDays: 180,
} as const;

/** Prazos da fila de moderação em horas. */
export const MODERATION_SLA_HOURS = {
  urgent: 2,
  standard: 24,
} as const;

/** Termos que colocam perguntas do bairro em revisão prévia de segurança. */
export const SAFETY_TERMS = [
  "perigoso",
  "perigosa",
  "assalto",
  "assaltos",
  "roubo",
  "roubos",
  "trafico",
  "tráfico",
  "tiro",
  "tiros",
  "tiroteio",
  "arrastao",
  "arrastão",
  "faccao",
  "facção",
  "arma",
  "armado",
] as const;

/** Termos que indicam possível descrição de pessoa para revisão na moderação. */
export const PERSON_TERMS = [
  "camisa",
  "bone",
  "boné",
  "bermuda",
  "placa",
  "apelido",
  "filho de",
  "moreno",
  "negro",
  "branco",
  "loiro",
  "tatuagem",
  "cicatriz",
  "altura",
] as const;

/** Centro e limites geográficos de Salvador, BA. */
export const SALVADOR_MAP = {
  center: [-38.5014, -12.9714] as const,
  zoom: 12.5,
  minZoom: 10,
  maxZoom: 18,
  bounds: [
    [-38.72, -13.12],
    [-38.28, -12.75],
  ] as const,
} as const;

export interface NeighborhoodPreset {
  name: string;
  lat: number;
  lng: number;
}

/** Principais bairros de Salvador para navegação rápida e filtro no mapa. */
export const SALVADOR_NEIGHBORHOODS: readonly NeighborhoodPreset[] = [
  { name: "Barra", lat: -13.0103, lng: -38.5326 },
  { name: "Brotas", lat: -12.9897, lng: -38.4902 },
  { name: "Cabula", lat: -12.9522, lng: -38.4589 },
  { name: "Cajazeiras", lat: -12.8994, lng: -38.4094 },
  { name: "Caminho das Árvores", lat: -12.9794, lng: -38.4556 },
  { name: "Centro", lat: -12.9747, lng: -38.5124 },
  { name: "Graça", lat: -12.9994, lng: -38.5236 },
  { name: "Itapuã", lat: -12.9486, lng: -38.3636 },
  { name: "Liberdade", lat: -12.9456, lng: -38.4969 },
  { name: "Ondina", lat: -13.0061, lng: -38.5078 },
  { name: "Paripe", lat: -12.8289, lng: -38.4728 },
  { name: "Pituba", lat: -13.0014, lng: -38.4567 },
  { name: "Rio Vermelho", lat: -13.0131, lng: -38.4914 },
];

/** Subtipos válidos por categoria no MVP (derivados de REPORT_FORMS do protótipo). */
export const CATEGORY_SUBTYPES: Record<ReportCategory, readonly string[]> = {
  transito: [
    "acidente",
    "engarrafamento",
    "interditada",
    "obra",
    "semaforo",
    "quebrado",
    "evento",
  ],
  alagamento: ["rua", "bueiro", "imovel", "deslizamento", "encosta"],
  infraestrutura: ["buraco", "luz", "calcada", "arvore", "fio", "tampa", "esgoto", "lixo"],
};
