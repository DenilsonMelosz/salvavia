import {
  AUTHOR_RATE_LIMITS,
  CATEGORY_SUBTYPES,
  MODERATION_SLA_HOURS,
  VALIDATION_RULES,
  clampTrust,
  computeCredibilityLabel,
  computeInitialExpiresAt,
  computePublishAt,
  computeRenewedExpiresAt,
  computeVoteWeight,
  containsPersonTerm,
  containsSafetyTerm,
  haversineMeters,
  roundTimeTo5Minutes,
  suggestReportSeverity,
  type AccountRole,
  type CreateAnswerInput,
  type CreateQuestionInput,
  type CreateReportInput,
  type ReportCategory,
  type ReportStatus,
  type Severity,
  type VoteReportInput,
} from "@salvavia/shared";
import {
  DomainError,
  type AuthorProfileData,
  type ContentStore,
  type CreateAppealInput,
  type CreateFlagInput,
  type ModerationActionInput,
  type ModerationQueueItemDto,
  type OfficialReportInput,
  type PublicAnswerDto,
  type PublicMetricsDto,
  type PublicQuestionDto,
  type PublicReportDto,
  type TeamMetricsDto,
} from "./types.js";

interface InternalReport {
  id: string;
  authorKey: string | null;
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
  hidden: boolean;
  confirmWeight: number;
  refuteWeight: number;
  neededWeight: number;
  createdAt: Date;
  publishAt: Date;
  expiresAt: Date;
}

interface InternalQuestion {
  id: string;
  authorKey: string | null;
  placeLabel: string;
  cep: string | null;
  lat: number | null;
  lng: number | null;
  body: string;
  review: "publicada" | "em_revisao" | "recusada";
  hidden: boolean;
  createdAt: Date;
}

interface InternalAnswer {
  id: string;
  questionId: string;
  authorKey: string | null;
  body: string;
  up: number;
  down: number;
  hidden: boolean;
  createdAt: Date;
}

interface InternalFlag {
  targetType: "report" | "question" | "answer";
  targetId: string;
  authorKey: string;
  reason: string;
  createdAt: Date;
}

interface InternalQueueItem {
  id: string;
  targetType: "report" | "question" | "answer";
  targetId: string;
  reason: string;
  origin: "denuncia" | "revisao_seguranca" | "deteccao_pessoa";
  dueAt: Date;
  createdAt: Date;
  resolvedAt: Date | null;
}

interface InternalModAction {
  id: string;
  queueId: string;
  moderatorKey: string;
  targetAuthorKey: string | null;
  targetType: "report" | "question" | "answer";
  targetId: string;
  action: "manter" | "publicar" | "ocultar" | "remover" | "restringir";
  note: string | null;
  appealOf: string | null;
  appealed: boolean;
  createdAt: Date;
}

export class InMemoryContentStore implements ContentStore {
  authors = new Map<string, { trust: number; restrictedUntil: Date | null }>();
  reports = new Map<string, InternalReport>();
  reportVotes = new Map<string, { kind: "confirm" | "refute"; weight: number; createdAt: Date }>();
  lastNearVote = new Map<string, { lat: number; lng: number; at: Date }>();
  questions = new Map<string, InternalQuestion>();
  answers = new Map<string, InternalAnswer>();
  answerVotes = new Map<string, "up" | "down">();
  flags: InternalFlag[] = [];
  queue = new Map<string, InternalQueueItem>();
  modActions = new Map<string, InternalModAction>();
  deterministicPublishDelay = false;

  private ensureAuthor(authorKey: string) {
    let a = this.authors.get(authorKey);
    if (!a) {
      a = { trust: VALIDATION_RULES.initialTrust, restrictedUntil: null };
      this.authors.set(authorKey, a);
    }
    return a;
  }

  private assertNotRestricted(authorKey: string, now: Date) {
    const a = this.ensureAuthor(authorKey);
    if (a.restrictedUntil && a.restrictedUntil > now) {
      throw new DomainError(
        403,
        "AUTOR_RESTRITO",
        "Sua conta está temporariamente impedida de publicar pela moderação.",
      );
    }
  }

  private toPublicReport(r: InternalReport): PublicReportDto {
    return {
      id: r.id,
      category: r.category,
      subtype: r.subtype,
      details: r.details,
      severity: r.severity,
      status: r.status,
      lat: r.lat,
      lng: r.lng,
      neighborhood: r.neighborhood,
      body: r.body,
      source: r.source,
      sourceUrl: r.sourceUrl,
      confirmWeight: r.confirmWeight,
      refuteWeight: r.refuteWeight,
      neededWeight: r.neededWeight,
      createdAtRounded: roundTimeTo5Minutes(r.createdAt),
      expiresAt: r.expiresAt.toISOString(),
    };
  }

  private toPublicQuestion(q: InternalQuestion): PublicQuestionDto {
    const count = [...this.answers.values()].filter(
      (a) => a.questionId === q.id && !a.hidden,
    ).length;
    return {
      id: q.id,
      placeLabel: q.placeLabel,
      cep: q.cep,
      lat: q.lat,
      lng: q.lng,
      body: q.body,
      review: q.review,
      answerCount: count,
      createdAtRounded: roundTimeTo5Minutes(q.createdAt),
    };
  }

  async getOrCreateAuthorProfile(authorKey: string): Promise<AuthorProfileData> {
    const author = this.ensureAuthor(authorKey);
    const reports = [...this.reports.values()].filter((r) => r.authorKey === authorKey).length;
    const votes = [...this.reportVotes.keys()].filter((k) => k.endsWith(`:${authorKey}`)).length;
    const questions = [...this.questions.values()].filter((q) => q.authorKey === authorKey).length;
    const answers = [...this.answers.values()].filter((a) => a.authorKey === authorKey).length;

    const notices = [...this.modActions.values()]
      .filter(
        (m) =>
          m.targetAuthorKey === authorKey &&
          ["ocultar", "remover", "restringir"].includes(m.action),
      )
      .map((m) => ({
        id: m.id,
        action: m.action,
        targetType: m.targetType,
        targetId: m.targetId,
        note: m.note,
        canAppeal: !m.appealed && m.appealOf === null,
        createdAt: m.createdAt.toISOString(),
      }));

    return {
      trust: author.trust,
      counts: { reports, votes, questions, answers },
      notices,
    };
  }

  async exportAuthorData(authorKey: string) {
    return {
      profile: await this.getOrCreateAuthorProfile(authorKey),
      reports: [...this.reports.values()]
        .filter((r) => r.authorKey === authorKey)
        .map((r) => this.toPublicReport(r)),
      questions: [...this.questions.values()]
        .filter((q) => q.authorKey === authorKey)
        .map((q) => this.toPublicQuestion(q)),
      answers: [...this.answers.values()]
        .filter((a) => a.authorKey === authorKey)
        .map((a) => ({
          id: a.id,
          questionId: a.questionId,
          body: a.body,
          createdAtRounded: roundTimeTo5Minutes(a.createdAt),
        })),
    };
  }

  async deleteAuthorContent(authorKey: string) {
    for (const [id, r] of this.reports.entries()) {
      if (r.authorKey === authorKey) this.reports.delete(id);
    }
    for (const [id, q] of this.questions.entries()) {
      if (q.authorKey === authorKey) this.questions.delete(id);
    }
    for (const [id, a] of this.answers.entries()) {
      if (a.authorKey === authorKey) this.answers.delete(id);
    }
    this.authors.delete(authorKey);
  }

  async listPublicReports(params: {
    categories?: ReportCategory[] | undefined;
    viewerAuthorKey?: string | undefined;
    now: Date;
  }) {
    const flaggedByViewer = new Set(
      params.viewerAuthorKey
        ? this.flags
            .filter((f) => f.targetType === "report" && f.authorKey === params.viewerAuthorKey)
            .map((f) => f.targetId)
        : [],
    );

    return [...this.reports.values()]
      .filter((r) => {
        if (r.hidden) return false;
        if (r.publishAt > params.now) return false;
        if (r.expiresAt <= params.now) return false;
        if (r.status === "refutado" || r.status === "expirado") return false;
        if (flaggedByViewer.has(r.id)) return false;
        if (params.categories?.length && !params.categories.includes(r.category)) return false;
        return true;
      })
      .map((r) => this.toPublicReport(r));
  }

  async listNearReports(params: { lat: number; lng: number; authorKey: string; now: Date }) {
    return [...this.reports.values()]
      .filter((r) => {
        if (r.hidden || r.source !== "comunidade") return false;
        if (r.authorKey === params.authorKey) return false;
        if (r.publishAt > params.now || r.expiresAt <= params.now) return false;
        if (r.status === "confirmado" || r.status === "refutado") return false;
        return (
          haversineMeters(params.lat, params.lng, r.lat, r.lng) <= VALIDATION_RULES.nearRadiusMeters
        );
      })
      .map((r) => this.toPublicReport(r));
  }

  async createReport(authorKey: string, input: CreateReportInput, now: Date) {
    this.assertNotRestricted(authorKey, now);

    if (!CATEGORY_SUBTYPES[input.category].includes(input.subtype)) {
      throw new DomainError(400, "SUBTIPO_INVALIDO", "Selecione um tipo válido para a categoria.");
    }

    const oneHourAgo = new Date(now.getTime() - 3600_000);
    const recentCount = [...this.reports.values()].filter(
      (r) => r.authorKey === authorKey && r.createdAt >= oneHourAgo,
    ).length;
    if (recentCount >= AUTHOR_RATE_LIMITS.reportsPerHour) {
      throw new DomainError(429, "LIMITE_RELATOS", "Limite de 10 relatos por hora atingido.");
    }

    const sevenDaysAgo = new Date(now.getTime() - 7 * 86400_000);
    const nearby7d = [...this.reports.values()].filter(
      (r) =>
        r.createdAt >= sevenDaysAgo &&
        haversineMeters(input.lat, input.lng, r.lat, r.lng) <= VALIDATION_RULES.nearRadiusMeters,
    ).length;
    const neededWeight =
      nearby7d > VALIDATION_RULES.denseAreaThreshold7d
        ? VALIDATION_RULES.denseAreaNeededWeight
        : VALIDATION_RULES.defaultNeededWeight;

    const selectedArrays: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(input.details)) {
      selectedArrays[k] = Array.isArray(v) ? v : [v];
    }
    const severity =
      input.severity ?? suggestReportSeverity(input.category, input.subtype, selectedArrays);

    const id = crypto.randomUUID();
    const publishAt = this.deterministicPublishDelay
      ? new Date(now.getTime() + 60_000)
      : computePublishAt(now);
    const expiresAt = computeInitialExpiresAt(now, input.category);

    const report: InternalReport = {
      id,
      authorKey,
      category: input.category,
      subtype: input.subtype,
      details: input.details,
      severity,
      status: "pendente",
      lat: input.lat,
      lng: input.lng,
      neighborhood: input.neighborhood ?? null,
      body: input.body,
      source: "comunidade",
      sourceUrl: null,
      hidden: false,
      confirmWeight: 0,
      refuteWeight: 0,
      neededWeight,
      createdAt: now,
      publishAt,
      expiresAt,
    };
    this.reports.set(id, report);

    if (containsPersonTerm(input.body)) {
      this.openQueueItem("report", id, "deteccao_pessoa", "deteccao_pessoa", now, true);
    }

    return this.toPublicReport(report);
  }

  async listAuthorReports(authorKey: string): Promise<PublicReportDto[]> {
    return [...this.reports.values()]
      .filter((r) => r.authorKey === authorKey)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((r) => this.toPublicReport(r));
  }

  async deleteOwnReport(reportId: string, authorKey: string): Promise<void> {
    const report = this.reports.get(reportId);
    if (!report) {
      throw new DomainError(404, "RELATO_NAO_ENCONTRADO", "Relato não encontrado.");
    }
    if (report.authorKey !== authorKey) {
      throw new DomainError(403, "SEM_PERMISSAO", "Você só pode excluir os seus próprios relatos.");
    }
    this.reports.delete(reportId);
  }

  async voteReport(reportId: string, authorKey: string, input: VoteReportInput, now: Date) {
    this.assertNotRestricted(authorKey, now);
    const report = this.reports.get(reportId);
    if (!report || report.hidden) {
      throw new DomainError(404, "RELATO_NAO_ENCONTRADO", "Relato não encontrado.");
    }
    if (report.source !== "comunidade") {
      throw new DomainError(400, "FONTE_OFICIAL", "Relatos de fontes oficiais não recebem votos.");
    }
    if (report.authorKey === authorKey) {
      throw new DomainError(403, "PROPRIO_RELATO", "Você não pode validar o próprio relato.");
    }

    const voteKey = `${reportId}:${authorKey}`;
    if (this.reportVotes.has(voteKey)) {
      throw new DomainError(409, "VOTO_DUPLICADO", "Você já votou neste relato.");
    }

    const dist = haversineMeters(input.deviceLat, input.deviceLng, report.lat, report.lng);
    let wasNear = dist > 0.0001 && dist <= VALIDATION_RULES.nearRadiusMeters;

    if (wasNear) {
      const prev = this.lastNearVote.get(authorKey);
      if (prev) {
        const dt = (now.getTime() - prev.at.getTime()) / 1000;
        const jump = haversineMeters(prev.lat, prev.lng, input.deviceLat, input.deviceLng);
        if (
          dt < VALIDATION_RULES.impossibleTravelSeconds &&
          jump > VALIDATION_RULES.impossibleTravelMeters
        ) {
          wasNear = false;
        }
      }
      if (wasNear) {
        this.lastNearVote.set(authorKey, { lat: input.deviceLat, lng: input.deviceLng, at: now });
      }
    }

    const voter = this.ensureAuthor(authorKey);
    const weight = computeVoteWeight(voter.trust, wasNear);
    this.reportVotes.set(voteKey, { kind: input.kind, weight, createdAt: now });

    const prevStatus = report.status;
    if (input.kind === "confirm") {
      report.confirmWeight = Number((report.confirmWeight + weight).toFixed(4));
      if (report.status === "pendente") report.status = "em_verificacao";
      report.expiresAt = computeRenewedExpiresAt(
        report.createdAt,
        report.expiresAt,
        report.category,
        now,
      );
      if (report.confirmWeight >= report.neededWeight) {
        report.status = "confirmado";
      }
    } else {
      report.refuteWeight = Number((report.refuteWeight + weight).toFixed(4));
      if (report.refuteWeight >= report.neededWeight) {
        report.status = "refutado";
      }
    }

    if (prevStatus !== report.status && (report.status === "confirmado" || report.status === "refutado")) {
      if (report.authorKey) {
        const author = this.ensureAuthor(report.authorKey);
        author.trust = clampTrust(
          author.trust +
            (report.status === "confirmado"
              ? VALIDATION_RULES.trustGainOnConfirm
              : -VALIDATION_RULES.trustLossOnRefuteOrRemoval),
        );
      }
    }

    return this.toPublicReport(report);
  }

  async createOfficialReport(_moderatorKey: string, input: OfficialReportInput, now: Date) {
    const id = crypto.randomUUID();
    const report: InternalReport = {
      id,
      authorKey: null,
      category: input.category,
      subtype: input.subtype,
      details: {},
      severity: input.severity,
      status: "confirmado",
      lat: input.lat,
      lng: input.lng,
      neighborhood: input.neighborhood ?? null,
      body: input.body,
      source: input.source,
      sourceUrl: input.sourceUrl,
      hidden: false,
      confirmWeight: 0,
      refuteWeight: 0,
      neededWeight: 0,
      createdAt: now,
      publishAt: now,
      expiresAt: computeInitialExpiresAt(now, input.category),
    };
    this.reports.set(id, report);
    return this.toPublicReport(report);
  }

  async listQuestions(viewerAuthorKey?: string) {
    const flagged = new Set(
      viewerAuthorKey
        ? this.flags
            .filter((f) => f.targetType === "question" && f.authorKey === viewerAuthorKey)
            .map((f) => f.targetId)
        : [],
    );

    return [...this.questions.values()]
      .filter((q) => {
        if (q.hidden || flagged.has(q.id)) return false;
        if (q.review === "publicada") return true;
        return q.review === "em_revisao" && q.authorKey === viewerAuthorKey;
      })
      .map((q) => this.toPublicQuestion(q));
  }

  async getQuestionWithAnswers(questionId: string, viewerAuthorKey?: string) {
    const q = this.questions.get(questionId);
    if (!q || q.hidden) return null;
    if (q.review !== "publicada" && q.authorKey !== viewerAuthorKey) return null;

    const answers: PublicAnswerDto[] = [...this.answers.values()]
      .filter((a) => a.questionId === questionId && !a.hidden)
      .sort((a, b) => b.up - b.down - (a.up - a.down))
      .map((a) => ({
        id: a.id,
        questionId: a.questionId,
        body: a.body,
        up: a.up,
        down: a.down,
        credibility: computeCredibilityLabel(a.up, a.down),
        createdAtRounded: roundTimeTo5Minutes(a.createdAt),
      }));

    return { question: this.toPublicQuestion(q), answers };
  }

  async createQuestion(authorKey: string, input: CreateQuestionInput, now: Date) {
    this.assertNotRestricted(authorKey, now);
    const dayAgo = new Date(now.getTime() - 86400_000);
    const count = [...this.questions.values()].filter(
      (q) => q.authorKey === authorKey && q.createdAt >= dayAgo,
    ).length;
    if (count >= AUTHOR_RATE_LIMITS.questionsPerDay) {
      throw new DomainError(429, "LIMITE_PERGUNTAS", "Limite de 5 perguntas por dia atingido.");
    }

    const needsReview = containsSafetyTerm(input.body);
    const id = crypto.randomUUID();
    const q: InternalQuestion = {
      id,
      authorKey,
      placeLabel: input.placeLabel,
      cep: input.cep ?? null,
      lat: input.lat ?? null,
      lng: input.lng ?? null,
      body: input.body,
      review: needsReview ? "em_revisao" : "publicada",
      hidden: false,
      createdAt: now,
    };
    this.questions.set(id, q);

    if (needsReview) {
      this.openQueueItem("question", id, "revisao_seguranca", "revisao_seguranca", now, false);
    }

    return this.toPublicQuestion(q);
  }

  async createAnswer(questionId: string, authorKey: string, input: CreateAnswerInput, now: Date) {
    this.assertNotRestricted(authorKey, now);
    const q = this.questions.get(questionId);
    if (!q || q.hidden || q.review !== "publicada") {
      throw new DomainError(404, "PERGUNTA_NAO_ENCONTRADA", "Pergunta não encontrada.");
    }

    const dayAgo = new Date(now.getTime() - 86400_000);
    const count = [...this.answers.values()].filter(
      (a) => a.authorKey === authorKey && a.createdAt >= dayAgo,
    ).length;
    if (count >= AUTHOR_RATE_LIMITS.answersPerDay) {
      throw new DomainError(429, "LIMITE_RESPOSTAS", "Limite de 30 respostas por dia atingido.");
    }

    const id = crypto.randomUUID();
    const a: InternalAnswer = {
      id,
      questionId,
      authorKey,
      body: input.body,
      up: 0,
      down: 0,
      hidden: false,
      createdAt: now,
    };
    this.answers.set(id, a);

    if (containsPersonTerm(input.body)) {
      this.openQueueItem("answer", id, "deteccao_pessoa", "deteccao_pessoa", now, true);
    }

    return {
      id: a.id,
      questionId: a.questionId,
      body: a.body,
      up: 0,
      down: 0,
      credibility: computeCredibilityLabel(0, 0),
      createdAtRounded: roundTimeTo5Minutes(a.createdAt),
    };
  }

  async voteAnswer(answerId: string, authorKey: string, dir: "up" | "down") {
    const a = this.answers.get(answerId);
    if (!a || a.hidden) {
      throw new DomainError(404, "RESPOSTA_NAO_ENCONTRADA", "Resposta não encontrada.");
    }
    if (a.authorKey === authorKey) {
      throw new DomainError(403, "PROPRIA_RESPOSTA", "Você não pode votar na própria resposta.");
    }

    const key = `${answerId}:${authorKey}`;
    const prev = this.answerVotes.get(key);
    if (prev === dir) {
      this.answerVotes.delete(key);
      if (dir === "up") a.up -= 1;
      else a.down -= 1;
    } else {
      if (prev === "up") a.up -= 1;
      if (prev === "down") a.down -= 1;
      this.answerVotes.set(key, dir);
      if (dir === "up") a.up += 1;
      else a.down += 1;
    }

    return { up: a.up, down: a.down };
  }

  private openQueueItem(
    targetType: "report" | "question" | "answer",
    targetId: string,
    reason: string,
    origin: "denuncia" | "revisao_seguranca" | "deteccao_pessoa",
    now: Date,
    urgent: boolean,
  ) {
    const existing = [...this.queue.values()].find((item) => item.targetId === targetId);
    if (existing) return existing;

    const hours = urgent ? MODERATION_SLA_HOURS.urgent : MODERATION_SLA_HOURS.standard;
    const item: InternalQueueItem = {
      id: crypto.randomUUID(),
      targetType,
      targetId,
      reason,
      origin,
      dueAt: new Date(now.getTime() + hours * 3600_000),
      createdAt: now,
      resolvedAt: null,
    };
    this.queue.set(item.id, item);
    return item;
  }

  async createFlag(authorKey: string, input: CreateFlagInput, now: Date) {
    const targetAuthor =
      input.targetType === "report"
        ? this.reports.get(input.targetId)?.authorKey
        : input.targetType === "question"
          ? this.questions.get(input.targetId)?.authorKey
          : this.answers.get(input.targetId)?.authorKey;

    if (targetAuthor === undefined) {
      throw new DomainError(404, "ALVO_NAO_ENCONTRADO", "Conteúdo não encontrado.");
    }
    if (targetAuthor === authorKey) {
      throw new DomainError(403, "PROPRIO_CONTEUDO", "Você não pode denunciar o próprio conteúdo.");
    }

    const dup = this.flags.some(
      (f) =>
        f.targetType === input.targetType &&
        f.targetId === input.targetId &&
        f.authorKey === authorKey,
    );
    if (dup) {
      throw new DomainError(409, "DENUNCIA_DUPLICADA", "Você já denunciou este conteúdo.");
    }

    this.flags.push({ ...input, authorKey, createdAt: now });

    const urgent = input.reason === "dados" || input.reason === "ofensiva";
    this.openQueueItem(input.targetType, input.targetId, input.reason, "denuncia", now, urgent);

    const distinctFlags = this.flags.filter(
      (f) => f.targetType === input.targetType && f.targetId === input.targetId,
    ).length;

    let hidden = false;
    if (distinctFlags >= 3) {
      hidden = true;
      if (input.targetType === "report") this.reports.get(input.targetId)!.hidden = true;
      if (input.targetType === "question") this.questions.get(input.targetId)!.hidden = true;
      if (input.targetType === "answer") this.answers.get(input.targetId)!.hidden = true;
    }

    return { hidden };
  }

  async getModerationQueue(moderatorKey: string, now: Date): Promise<ModerationQueueItemDto[]> {
    const flaggedByMod = new Set(
      this.flags.filter((f) => f.authorKey === moderatorKey).map((f) => f.targetId),
    );

    return [...this.queue.values()]
      .filter((item) => item.resolvedAt === null && !flaggedByMod.has(item.targetId))
      .map((item) => {
        const totalMs = Math.max(1, item.dueAt.getTime() - item.createdAt.getTime());
        const elapsedMs = Math.max(0, now.getTime() - item.createdAt.getTime());
        const contentPreview =
          item.targetType === "report"
            ? (this.reports.get(item.targetId)?.body ?? "")
            : item.targetType === "question"
              ? (this.questions.get(item.targetId)?.body ?? "")
              : (this.answers.get(item.targetId)?.body ?? "");

        return {
          id: item.id,
          targetType: item.targetType,
          targetId: item.targetId,
          reason: item.reason,
          origin: item.origin,
          dueAt: item.dueAt.toISOString(),
          createdAt: item.createdAt.toISOString(),
          slaFractionConsumed: Number((elapsedMs / totalMs).toFixed(3)),
          contentPreview,
          flagCount: this.flags.filter((f) => f.targetId === item.targetId).length,
        };
      })
      .sort((a, b) => b.slaFractionConsumed - a.slaFractionConsumed);
  }

  async applyModerationAction(
    queueId: string,
    moderatorKey: string,
    role: AccountRole,
    input: ModerationActionInput,
    now: Date,
  ) {
    if (role !== "moderator") {
      throw new DomainError(403, "SEM_PERMISSAO", "Apenas moderadores podem decidir itens.");
    }
    const item = this.queue.get(queueId);
    if (!item || item.resolvedAt !== null) {
      throw new DomainError(404, "ITEM_NAO_ENCONTRADO", "Item de moderação não encontrado.");
    }

    const modFlagged = this.flags.some(
      (f) => f.targetId === item.targetId && f.authorKey === moderatorKey,
    );
    if (modFlagged) {
      throw new DomainError(
        403,
        "CONFLITO_INTERESSE",
        "Você não pode moderar um conteúdo que você mesmo denunciou.",
      );
    }

    let targetAuthorKey: string | null = null;
    if (item.targetType === "report") {
      const r = this.reports.get(item.targetId);
      targetAuthorKey = r?.authorKey ?? null;
      if (r) {
        if (input.action === "manter") r.hidden = false;
        if (input.action === "ocultar" || input.action === "remover" || input.action === "restringir") {
          r.hidden = true;
        }
      }
    } else if (item.targetType === "question") {
      const q = this.questions.get(item.targetId);
      targetAuthorKey = q?.authorKey ?? null;
      if (q) {
        if (input.action === "publicar" || input.action === "manter") {
          q.review = "publicada";
          q.hidden = false;
        } else {
          q.review = "recusada";
          q.hidden = true;
        }
      }
    } else {
      const a = this.answers.get(item.targetId);
      targetAuthorKey = a?.authorKey ?? null;
      if (a) {
        a.hidden = input.action !== "manter";
      }
    }

    if (
      targetAuthorKey &&
      (input.action === "remover" || input.action === "restringir")
    ) {
      const author = this.ensureAuthor(targetAuthorKey);
      author.trust = clampTrust(author.trust - VALIDATION_RULES.trustLossOnRefuteOrRemoval);
      if (input.action === "restringir") {
        author.restrictedUntil = new Date(now.getTime() + 7 * 86400_000);
      }
    }

    item.resolvedAt = now;
    const actionId = crypto.randomUUID();
    this.modActions.set(actionId, {
      id: actionId,
      queueId,
      moderatorKey,
      targetAuthorKey,
      targetType: item.targetType,
      targetId: item.targetId,
      action: input.action,
      note: input.note ?? null,
      appealOf: null,
      appealed: false,
      createdAt: now,
    });

    return { ok: true as const };
  }

  async createAppeal(authorKey: string, input: CreateAppealInput, now: Date) {
    const action = this.modActions.get(input.actionId);
    if (!action || action.targetAuthorKey !== authorKey) {
      throw new DomainError(404, "DECISAO_NAO_ENCONTRADA", "Decisão não encontrada.");
    }
    if (action.appealed) {
      throw new DomainError(409, "RECURSO_JA_ENVIADO", "Você já pediu revisão desta decisão.");
    }
    action.appealed = true;
    const oldQueue = this.queue.get(action.queueId);
    if (oldQueue) {
      oldQueue.resolvedAt = null;
      oldQueue.reason = `recurso: ${input.text.slice(0, 80)}`;
      oldQueue.dueAt = new Date(now.getTime() + MODERATION_SLA_HOURS.standard * 3600_000);
    }
    return { ok: true as const };
  }

  async getPublicMetrics(now: Date): Promise<PublicMetricsDto> {
    const totalsByCategory: Record<ReportCategory, number> = {
      alagamento: 0,
      transito: 0,
      infraestrutura: 0,
      ruido: 0,
    };
    const bySourceMap = new Map<string, number>();
    const byNeighborhoodMap = new Map<string, number>();

    for (const r of this.reports.values()) {
      if (r.hidden) continue;
      totalsByCategory[r.category] += 1;
      bySourceMap.set(r.source, (bySourceMap.get(r.source) ?? 0) + 1);
      if (r.neighborhood) {
        byNeighborhoodMap.set(r.neighborhood, (byNeighborhoodMap.get(r.neighborhood) ?? 0) + 1);
      }
    }

    return {
      totalsByCategory,
      reportsBySource: [...bySourceMap.entries()].map(([source, count]) => ({ source, count })),
      // Regra 10: grupo com menos de 5 itens não é exibido
      neighborhoods: [...byNeighborhoodMap.entries()]
        .filter(([, count]) => count >= 5)
        .map(([neighborhood, count]) => ({ neighborhood, count })),
      dailySeries: [
        {
          day: now.toISOString().slice(0, 10),
          reports: [...this.reports.values()].filter((r) => !r.hidden).length,
          confirmed: [...this.reports.values()].filter((r) => r.status === "confirmado").length,
        },
      ],
    };
  }

  async getTeamMetrics(now: Date): Promise<TeamMetricsDto> {
    const pub = await this.getPublicMetrics(now);
    const openItems = [...this.queue.values()].filter((q) => q.resolvedAt === null);
    const resolvedItems = [...this.queue.values()].filter((q) => q.resolvedAt !== null);

    const oldestMinutes = openItems.length
      ? Math.max(...openItems.map((q) => Math.round((now.getTime() - q.createdAt.getTime()) / 60_000)))
      : 0;

    const responseMinutes = resolvedItems
      .map((q) => Math.round((q.resolvedAt!.getTime() - q.createdAt.getTime()) / 60_000))
      .sort((a, b) => a - b);
    const medianResponseMinutes = responseMinutes.length
      ? responseMinutes[Math.floor(responseMinutes.length / 2)]!
      : 0;
    const withinDue = resolvedItems.filter((q) => q.resolvedAt! <= q.dueAt).length;
    const withinDuePercent = resolvedItems.length
      ? Math.round((withinDue / resolvedItems.length) * 100)
      : 100;

    return {
      ...pub,
      moderation: {
        openCount: openItems.length,
        oldestMinutes,
        medianResponseMinutes,
        withinDuePercent,
      },
    };
  }
}
