import { z } from "zod";
import { ACCOUNT_ROLES, AUTH_LIMITS, MVP_CATEGORIES, SEVERITIES } from "./constants.js";

export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
  }),
});
export type ApiErrorResponse = z.infer<typeof ApiErrorSchema>;

export const EmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Informe um endereço de e-mail válido.");

export const RequestCodeSchema = z.object({
  email: EmailSchema,
  turnstileToken: z.string().min(1, "Confirme a verificação anti-robô."),
});
export type RequestCodeInput = z.infer<typeof RequestCodeSchema>;

export const VerifyCodeSchema = z.object({
  email: EmailSchema,
  code: z
    .string()
    .trim()
    .regex(new RegExp(`^\\d{${AUTH_LIMITS.codeLength}}$`), "O código deve ter 6 dígitos."),
});
export type VerifyCodeInput = z.infer<typeof VerifyCodeSchema>;

export const DeleteAccountSchema = z.object({
  mode: z.enum(["desvincular", "apagar"]),
  confirm: z.literal("EXCLUIR", {
    errorMap: () => ({ message: 'Digite "EXCLUIR" para confirmar a exclusão.' }),
  }),
});
export type DeleteAccountInput = z.infer<typeof DeleteAccountSchema>;

export const JwtClaimsSchema = z.object({
  sub: z.string().min(1),
  role: z.enum(ACCOUNT_ROLES),
  iat: z.number().int(),
  exp: z.number().int(),
});
export type JwtClaims = z.infer<typeof JwtClaimsSchema>;

export const MeResponseSchema = z.object({
  authorKeyPresent: z.literal(true),
  role: z.enum(ACCOUNT_ROLES),
  trust: z.number().int().min(0).max(100),
  counts: z.object({
    reports: z.number().int().min(0),
    votes: z.number().int().min(0),
    questions: z.number().int().min(0),
    answers: z.number().int().min(0),
  }),
  notices: z.array(
    z.object({
      id: z.string(),
      action: z.string(),
      targetType: z.enum(["report", "question", "answer"]),
      targetId: z.string(),
      note: z.string().nullable(),
      canAppeal: z.boolean(),
      createdAt: z.string(),
    }),
  ),
});
export type MeResponse = z.infer<typeof MeResponseSchema>;

export const ReportCategorySchema = z.enum(MVP_CATEGORIES);
export const SeveritySchema = z.enum(SEVERITIES);

export const CreateReportSchema = z.object({
  category: ReportCategorySchema,
  subtype: z.string().trim().min(1, "Escolha o que houve."),
  details: z.record(z.string(), z.union([z.string(), z.array(z.string())])).default({}),
  severity: SeveritySchema.optional(),
  lat: z.number().min(-13.2).max(-12.7),
  lng: z.number().min(-38.8).max(-38.2),
  neighborhood: z.string().trim().max(80).optional(),
  body: z.string().trim().max(280, "A descrição pode ter no máximo 280 caracteres.").default(""),
});
export type CreateReportInput = z.infer<typeof CreateReportSchema>;

export const VoteReportSchema = z.object({
  kind: z.enum(["confirm", "refute"]),
  deviceLat: z.number().min(-90).max(90),
  deviceLng: z.number().min(-180).max(180),
});
export type VoteReportInput = z.infer<typeof VoteReportSchema>;

export const CreateQuestionSchema = z.object({
  placeLabel: z.string().trim().min(3, "Informe o endereço ou ponto de referência.").max(140),
  cep: z
    .string()
    .trim()
    .regex(/^\d{5}-?\d{3}$/, "CEP inválido.")
    .optional(),
  lat: z.number().min(-13.2).max(-12.7).optional(),
  lng: z.number().min(-38.8).max(-38.2).optional(),
  body: z.string().trim().min(10, "Escreva sua pergunta com pelo menos 10 caracteres.").max(500),
});
export type CreateQuestionInput = z.infer<typeof CreateQuestionSchema>;

export const CreateAnswerSchema = z.object({
  body: z.string().trim().min(3, "Escreva uma resposta válida.").max(500),
});
export type CreateAnswerInput = z.infer<typeof CreateAnswerSchema>;

export const VoteAnswerSchema = z.object({
  dir: z.enum(["up", "down"]),
});

export const CreateFlagSchema = z.object({
  targetType: z.enum(["report", "question", "answer"]),
  targetId: z.string().uuid("Identificador inválido."),
  reason: z.enum(["falsa", "ofensiva", "dados", "spam", "outro"]),
});
export type CreateFlagInput = z.infer<typeof CreateFlagSchema>;

export const ModerationActionSchema = z.object({
  action: z.enum(["manter", "publicar", "ocultar", "remover", "restringir"]),
  note: z.string().trim().max(300).optional(),
});
export type ModerationActionInput = z.infer<typeof ModerationActionSchema>;

export const CreateAppealSchema = z.object({
  actionId: z.string().uuid("Identificador da decisão inválido."),
  text: z.string().trim().min(10, "Explique o motivo do pedido de revisão.").max(400),
});
export type CreateAppealInput = z.infer<typeof CreateAppealSchema>;

export const OfficialReportSchema = z.object({
  category: ReportCategorySchema,
  subtype: z.string().trim().min(1),
  severity: SeveritySchema,
  lat: z.number().min(-13.2).max(-12.7),
  lng: z.number().min(-38.8).max(-38.2),
  neighborhood: z.string().trim().max(80).optional(),
  body: z.string().trim().min(5).max(280),
  source: z.string().trim().min(2).max(40),
  sourceUrl: z.string().url("Informe a URL oficial da fonte."),
});
export type OfficialReportInput = z.infer<typeof OfficialReportSchema>;
