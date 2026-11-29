import type {
  AccountRole,
  AnswerCredibility,
  CreateAnswerInput,
  CreateAppealInput,
  CreateFlagInput,
  CreateQuestionInput,
  CreateReportInput,
  ModerationActionInput,
  OfficialReportInput,
  ReportCategory,
  ReportStatus,
  Severity,
  VoteReportInput,
} from "@salvavia/shared";

export type {
  CreateAppealInput,
  CreateFlagInput,
  ModerationActionInput,
  OfficialReportInput,
};

export interface PublicReportDto {
  id: string;
  category: ReportCategory;
  subtype: string;
  details: Record<string, string | string[]>;
  severity: Severity;
  status: ReportStatus;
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

export interface PublicAnswerDto {
  id: string;
  questionId: string;
  body: string;
  up: number;
  down: number;
  credibility: AnswerCredibility;
  createdAtRounded: string;
}

export interface PublicQuestionDto {
  id: string;
  placeLabel: string;
  cep: string | null;
  lat: number | null;
  lng: number | null;
  body: string;
  review: "publicada" | "em_revisao" | "recusada";
  answerCount: number;
  createdAtRounded: string;
}

export interface ModerationQueueItemDto {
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

export interface PublicMetricsDto {
  totalsByCategory: Record<ReportCategory, number>;
  reportsBySource: Array<{ source: string; count: number }>;
  neighborhoods: Array<{ neighborhood: string; count: number }>;
  dailySeries: Array<{ day: string; reports: number; confirmed: number }>;
}

export interface TeamMetricsDto extends PublicMetricsDto {
  moderation: {
    openCount: number;
    oldestMinutes: number;
    medianResponseMinutes: number;
    withinDuePercent: number;
  };
}

export interface AuthorProfileData {
  trust: number;
  counts: {
    reports: number;
    votes: number;
    questions: number;
    answers: number;
  };
  notices: Array<{
    id: string;
    action: string;
    targetType: "report" | "question" | "answer";
    targetId: string;
    note: string | null;
    canAppeal: boolean;
    createdAt: string;
  }>;
}

export class DomainError extends Error {
  constructor(
    public readonly status: 400 | 403 | 404 | 409 | 429,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export interface ContentStore {
  getOrCreateAuthorProfile(authorKey: string): Promise<AuthorProfileData>;
  exportAuthorData(authorKey: string): Promise<Record<string, unknown>>;
  deleteAuthorContent(authorKey: string): Promise<void>;

  listPublicReports(params: {
    categories?: ReportCategory[] | undefined;
    viewerAuthorKey?: string | undefined;
    now: Date;
  }): Promise<PublicReportDto[]>;

  listNearReports(params: {
    lat: number;
    lng: number;
    authorKey: string;
    now: Date;
  }): Promise<PublicReportDto[]>;

  createReport(authorKey: string, input: CreateReportInput, now: Date): Promise<PublicReportDto>;
  listAuthorReports(authorKey: string): Promise<PublicReportDto[]>;
  deleteOwnReport(reportId: string, authorKey: string): Promise<void>;

  voteReport(
    reportId: string,
    authorKey: string,
    input: VoteReportInput,
    now: Date,
  ): Promise<PublicReportDto>;

  createOfficialReport(
    moderatorKey: string,
    input: OfficialReportInput,
    now: Date,
  ): Promise<PublicReportDto>;

  listQuestions(viewerAuthorKey?: string): Promise<PublicQuestionDto[]>;
  getQuestionWithAnswers(
    questionId: string,
    viewerAuthorKey?: string,
  ): Promise<{ question: PublicQuestionDto; answers: PublicAnswerDto[] } | null>;
  createQuestion(
    authorKey: string,
    input: CreateQuestionInput,
    now: Date,
  ): Promise<PublicQuestionDto>;
  createAnswer(
    questionId: string,
    authorKey: string,
    input: CreateAnswerInput,
    now: Date,
  ): Promise<PublicAnswerDto>;
  voteAnswer(
    answerId: string,
    authorKey: string,
    dir: "up" | "down",
  ): Promise<{ up: number; down: number }>;

  createFlag(authorKey: string, input: CreateFlagInput, now: Date): Promise<{ hidden: boolean }>;

  getModerationQueue(moderatorKey: string, now: Date): Promise<ModerationQueueItemDto[]>;
  applyModerationAction(
    queueId: string,
    moderatorKey: string,
    role: AccountRole,
    input: ModerationActionInput,
    now: Date,
  ): Promise<{ ok: true }>;
  createAppeal(authorKey: string, input: CreateAppealInput, now: Date): Promise<{ ok: true }>;

  getPublicMetrics(now: Date): Promise<PublicMetricsDto>;
  getTeamMetrics(now: Date): Promise<TeamMetricsDto>;
}
