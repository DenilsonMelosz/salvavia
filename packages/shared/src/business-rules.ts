import {
  CATEGORY_TTL_SECONDS,
  MAX_TTL_MULTIPLIER,
  PERSON_TERMS,
  PUBLISH_DELAY_SECONDS,
  SAFETY_TERMS,
  VALIDATION_RULES,
  type ReportCategory,
} from "./constants.js";

function normalizeForMatch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function roundTimeTo5Minutes(date: Date): string {
  const ms = 5 * 60 * 1000;
  return new Date(Math.floor(date.getTime() / ms) * ms).toISOString();
}

export function computePublishAt(createdAt: Date, randomValue = Math.random()): Date {
  const span = PUBLISH_DELAY_SECONDS.max - PUBLISH_DELAY_SECONDS.min;
  const delaySeconds = PUBLISH_DELAY_SECONDS.min + Math.floor(randomValue * (span + 1));
  return new Date(createdAt.getTime() + delaySeconds * 1000);
}

export function computeInitialExpiresAt(createdAt: Date, category: ReportCategory): Date {
  return new Date(createdAt.getTime() + CATEGORY_TTL_SECONDS[category] * 1000);
}

export function computeRenewedExpiresAt(
  createdAt: Date,
  currentExpiresAt: Date,
  category: ReportCategory,
  now = new Date(),
): Date {
  const ttlMs = CATEGORY_TTL_SECONDS[category] * 1000;
  const maxAllowed = createdAt.getTime() + ttlMs * MAX_TTL_MULTIPLIER;
  const candidate = Math.max(currentExpiresAt.getTime(), now.getTime() + ttlMs);
  return new Date(Math.min(candidate, maxAllowed));
}

export function computeVoteWeight(trust: number, wasNear: boolean): number {
  const clampedTrust = Math.max(
    VALIDATION_RULES.minTrust,
    Math.min(VALIDATION_RULES.maxTrust, trust),
  );
  const base = 0.5 + clampedTrust / 100;
  return Number((wasNear ? base * VALIDATION_RULES.nearMultiplier : base).toFixed(4));
}

export function clampTrust(trust: number): number {
  return Math.max(
    VALIDATION_RULES.minTrust,
    Math.min(VALIDATION_RULES.maxTrust, Math.round(trust)),
  );
}

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function containsSafetyTerm(text: string): boolean {
  const normalized = normalizeForMatch(text);
  return SAFETY_TERMS.some((term) => {
    const t = normalizeForMatch(term);
    return new RegExp(`\\b${t}\\b`, "i").test(normalized);
  });
}

export function containsPersonTerm(text: string): boolean {
  const normalized = normalizeForMatch(text);
  return PERSON_TERMS.some((term) => {
    const t = normalizeForMatch(term);
    return normalized.includes(t);
  });
}

export type AnswerCredibility =
  | "Poucas avaliações"
  | "Bem avaliado"
  | "Contestado"
  | "Opiniões divididas";

export function computeCredibilityLabel(up: number, down: number): AnswerCredibility {
  const total = up + down;
  if (total < 3) return "Poucas avaliações";
  const ratio = up / total;
  if (ratio >= 0.75) return "Bem avaliado";
  if (ratio <= 0.4) return "Contestado";
  return "Opiniões divididas";
}
