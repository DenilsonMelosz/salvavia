import {
  AUTHOR_RATE_LIMITS,
  CATEGORY_SUBTYPES,
  MODERATION_SLA_HOURS,
  VALIDATION_RULES,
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
import postgres from "postgres";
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

interface DbReportRow {
  id: string;
  author_key: string | null;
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
  source_url: string | null;
  hidden: boolean;
  confirm_weight: number;
  refute_weight: number;
  needed_weight: number;
  created_at: Date;
  publish_at: Date;
  expires_at: Date;
}

function mapReportRow(r: DbReportRow): PublicReportDto {
  return {
    id: r.id,
    category: r.category,
    subtype: r.subtype,
    details: r.details ?? {},
    severity: r.severity,
    status: r.status,
    lat: Number(r.lat),
    lng: Number(r.lng),
    neighborhood: r.neighborhood,
    body: r.body,
    source: r.source,
    sourceUrl: r.source_url,
    confirmWeight: Number(r.confirm_weight),
    refuteWeight: Number(r.refute_weight),
    neededWeight: Number(r.needed_weight),
    createdAtRounded: roundTimeTo5Minutes(new Date(r.created_at)),
    expiresAt: new Date(r.expires_at).toISOString(),
  };
}

/**
 * Conector de produção para Postgres + PostGIS (Supabase via Supavisor Pooler porta 6543).
 */
export class PostgresContentStore implements ContentStore {
  private readonly sql: postgres.Sql;
  private readonly lastNearVote = new Map<string, { lat: number; lng: number; at: Date }>();

  constructor(databaseUrl: string) {
    this.sql = postgres(databaseUrl, { prepare: false, max: 3 });
  }

  private async ensureAuthor(authorKey: string, tx: postgres.Sql = this.sql) {
    await tx`
      INSERT INTO authors (author_key, trust)
      VALUES (${authorKey}, ${VALIDATION_RULES.initialTrust})
      ON CONFLICT (author_key) DO NOTHING
    `;
  }

  private async assertNotRestricted(authorKey: string, now: Date) {
    const [restricted] = await this.sql<Array<{ until: Date }>>`
      SELECT until FROM author_restrictions
      WHERE author_key = ${authorKey} AND until > ${now}
      LIMIT 1
    `;
    if (restricted) {
      throw new DomainError(
        403,
        "AUTOR_RESTRITO",
        "Sua conta está temporariamente impedida de publicar pela moderação.",
      );
    }
  }

  private async bumpMetric(
    tx: postgres.Sql,
    now: Date,
    metric: string,
    dimension = "",
    delta = 1,
  ) {
    const day = now.toISOString().slice(0, 10);
    await tx`
      INSERT INTO metrics_daily (day, metric, dimension, value)
      VALUES (${day}, ${metric}, ${dimension}, ${delta})
      ON CONFLICT (day, metric, dimension)
      DO UPDATE SET value = metrics_daily.value + ${delta}
    `;
  }

  async getOrCreateAuthorProfile(authorKey: string): Promise<AuthorProfileData> {
    await this.ensureAuthor(authorKey);

    const [author] = await this.sql<Array<{ trust: number }>>`
      SELECT trust FROM authors WHERE author_key = ${authorKey}
    `;

    const [counts] = await this.sql<
      Array<{ reports: number; votes: number; questions: number; answers: number }>
    >`
      SELECT
        (SELECT count(*)::int FROM reports WHERE author_key = ${authorKey}) AS reports,
        (SELECT count(*)::int FROM report_votes WHERE author_key = ${authorKey}) AS votes,
        (SELECT count(*)::int FROM questions WHERE author_key = ${authorKey}) AS questions,
        (SELECT count(*)::int FROM answers WHERE author_key = ${authorKey}) AS answers
    `;

    const noticeRows = await this.sql<
      Array<{
        id: string;
        action: string;
        target_type: "report" | "question" | "answer";
        target_id: string;
        note: string | null;
        created_at: Date;
        has_appeal: boolean;
      }>
    >`
      SELECT ma.id, ma.action, mq.target_type, mq.target_id, ma.note, ma.created_at,
        EXISTS(SELECT 1 FROM moderation_actions a2 WHERE a2.appeal_of = ma.id) AS has_appeal
      FROM moderation_actions ma
      JOIN moderation_queue mq ON mq.id = ma.queue_id
      LEFT JOIN reports r ON mq.target_type = 'report' AND r.id = mq.target_id
      LEFT JOIN questions q ON mq.target_type = 'question' AND q.id = mq.target_id
      LEFT JOIN answers an ON mq.target_type = 'answer' AND an.id = mq.target_id
      WHERE ma.action IN ('ocultar', 'remover', 'restringir')
        AND COALESCE(r.author_key, q.author_key, an.author_key) = ${authorKey}
      ORDER BY ma.created_at DESC
      LIMIT 20
    `;

    return {
      trust: author?.trust ?? VALIDATION_RULES.initialTrust,
      counts: counts ?? { reports: 0, votes: 0, questions: 0, answers: 0 },
      notices: noticeRows.map((n) => ({
        id: n.id,
        action: n.action,
        targetType: n.target_type,
        targetId: n.target_id,
        note: n.note,
        canAppeal: !n.has_appeal,
        createdAt: new Date(n.created_at).toISOString(),
      })),
    };
  }

  async exportAuthorData(authorKey: string): Promise<Record<string, unknown>> {
    const profile = await this.getOrCreateAuthorProfile(authorKey);
    const reports = await this.sql<DbReportRow[]>`
      SELECT *, ST_Y(geom::geometry) AS lat, ST_X(geom::geometry) AS lng
      FROM reports WHERE author_key = ${authorKey}
    `;
    const questions = await this.sql`
      SELECT id, place_label, cep, body, review, created_at
      FROM questions WHERE author_key = ${authorKey}
    `;
    const answers = await this.sql`
      SELECT id, question_id, body, created_at
      FROM answers WHERE author_key = ${authorKey}
    `;
    return {
      profile,
      reports: reports.map(mapReportRow),
      questions,
      answers,
    };
  }

  async deleteAuthorContent(authorKey: string): Promise<void> {
    await this.sql.begin(async (tx) => {
      const q = tx as unknown as postgres.Sql;
      await q`DELETE FROM reports WHERE author_key = ${authorKey}`;
      await q`DELETE FROM questions WHERE author_key = ${authorKey}`;
      await q`DELETE FROM answers WHERE author_key = ${authorKey}`;
      await q`DELETE FROM authors WHERE author_key = ${authorKey}`;
    });
  }

  async listPublicReports(params: {
    categories?: ReportCategory[] | undefined;
    viewerAuthorKey?: string | undefined;
    now: Date;
  }): Promise<PublicReportDto[]> {
    const cats = params.categories?.length ? params.categories : null;
    const viewer = params.viewerAuthorKey ?? null;

    const rows = await this.sql<DbReportRow[]>`
      SELECT r.*, ST_Y(r.geom::geometry) AS lat, ST_X(r.geom::geometry) AS lng
      FROM reports r
      WHERE r.hidden = false
        AND r.publish_at <= ${params.now}
        AND r.expires_at > ${params.now}
        AND r.status NOT IN ('refutado', 'expirado')
        AND (${cats}::report_category[] IS NULL OR r.category = ANY(${cats}::report_category[]))
        AND (
          ${viewer}::text IS NULL
          OR NOT EXISTS (
            SELECT 1 FROM flags f
            WHERE f.target_type = 'report' AND f.target_id = r.id AND f.author_key = ${viewer}
          )
        )
      ORDER BY r.created_at DESC
      LIMIT 300
    `;
    return rows.map(mapReportRow);
  }

  async listNearReports(params: {
    lat: number;
    lng: number;
    authorKey: string;
    now: Date;
  }): Promise<PublicReportDto[]> {
    const rows = await this.sql<DbReportRow[]>`
      SELECT r.*, ST_Y(r.geom::geometry) AS lat, ST_X(r.geom::geometry) AS lng
      FROM reports r
      WHERE r.hidden = false
        AND r.source = 'comunidade'
        AND r.author_key IS DISTINCT FROM ${params.authorKey}
        AND r.publish_at <= ${params.now}
        AND r.expires_at > ${params.now}
        AND r.status IN ('pendente', 'em_verificacao')
        AND ST_DWithin(
          r.geom,
          ST_SetSRID(ST_MakePoint(${params.lng}, ${params.lat}), 4326)::geography,
          ${VALIDATION_RULES.nearRadiusMeters}
        )
      ORDER BY r.created_at DESC
      LIMIT 50
    `;
    return rows.map(mapReportRow);
  }

  async createReport(
    authorKey: string,
    input: CreateReportInput,
    now: Date,
  ): Promise<PublicReportDto> {
    await this.assertNotRestricted(authorKey, now);
    if (!CATEGORY_SUBTYPES[input.category].includes(input.subtype)) {
      throw new DomainError(400, "SUBTIPO_INVALIDO", "Selecione um tipo válido para a categoria.");
    }

    const oneHourAgo = new Date(now.getTime() - 3600_000);
    const [rate] = await this.sql<Array<{ c: number }>>`
      SELECT count(*)::int AS c FROM reports
      WHERE author_key = ${authorKey} AND created_at >= ${oneHourAgo}
    `;
    if ((rate?.c ?? 0) >= AUTHOR_RATE_LIMITS.reportsPerHour) {
      throw new DomainError(429, "LIMITE_RELATOS", "Limite de 10 relatos por hora atingido.");
    }

    const sevenDaysAgo = new Date(now.getTime() - 7 * 86400_000);
    const [dense] = await this.sql<Array<{ c: number }>>`
      SELECT count(*)::int AS c FROM reports
      WHERE created_at >= ${sevenDaysAgo}
        AND ST_DWithin(
          geom,
          ST_SetSRID(ST_MakePoint(${input.lng}, ${input.lat}), 4326)::geography,
          ${VALIDATION_RULES.nearRadiusMeters}
        )
    `;
    const neededWeight =
      (dense?.c ?? 0) > VALIDATION_RULES.denseAreaThreshold7d
        ? VALIDATION_RULES.denseAreaNeededWeight
        : VALIDATION_RULES.defaultNeededWeight;

    const selectedArrays: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(input.details)) {
      selectedArrays[k] = Array.isArray(v) ? v : [v];
    }
    const severity =
      input.severity ?? suggestReportSeverity(input.category, input.subtype, selectedArrays);
    const publishAt = computePublishAt(now);
    const expiresAt = computeInitialExpiresAt(now, input.category);

    const row = await this.sql.begin(async (tx) => {
      const q = tx as unknown as postgres.Sql;
      await this.ensureAuthor(authorKey, q);

      const [inserted] = await q<DbReportRow[]>`
        INSERT INTO reports (
          author_key, category, subtype, details, severity, status,
          geom, neighborhood, body, source, needed_weight, created_at, publish_at, expires_at
        )
        VALUES (
          ${authorKey}, ${input.category}, ${input.subtype}, ${q.json(input.details)},
          ${severity}, 'pendente',
          ST_SetSRID(ST_MakePoint(${input.lng}, ${input.lat}), 4326)::geography,
          ${input.neighborhood ?? null}, ${input.body}, 'comunidade',
          ${neededWeight}, ${now}, ${publishAt}, ${expiresAt}
        )
        RETURNING *, ST_Y(geom::geometry) AS lat, ST_X(geom::geometry) AS lng
      `;

      if (containsPersonTerm(input.body)) {
        const dueAt = new Date(now.getTime() + MODERATION_SLA_HOURS.urgent * 3600_000);
        await q`
          INSERT INTO moderation_queue (target_type, target_id, reason, origin, due_at, created_at)
          VALUES ('report', ${inserted!.id}, 'deteccao_pessoa', 'deteccao_pessoa', ${dueAt}, ${now})
          ON CONFLICT (target_id) DO NOTHING
        `;
      }

      await this.bumpMetric(q, now, "reports_created", input.category);
      await this.bumpMetric(q, now, "reports_by_source", "comunidade");
      if (input.neighborhood) {
        await this.bumpMetric(q, now, "reports_by_neighborhood", input.neighborhood);
      }
      return inserted!;
    });

    return mapReportRow(row);
  }

  async listAuthorReports(authorKey: string): Promise<PublicReportDto[]> {
    const rows = await this.sql<DbReportRow[]>`
      SELECT *, ST_Y(geom::geometry) AS lat, ST_X(geom::geometry) AS lng
      FROM reports
      WHERE author_key = ${authorKey}
      ORDER BY created_at DESC
      LIMIT 50
    `;
    return rows.map(mapReportRow);
  }

  async deleteOwnReport(reportId: string, authorKey: string): Promise<void> {
    const [existing] = await this.sql<Array<{ author_key: string | null }>>`
      SELECT author_key FROM reports WHERE id = ${reportId}
    `;
    if (!existing) {
      throw new DomainError(404, "RELATO_NAO_ENCONTRADO", "Relato não encontrado.");
    }
    if (existing.author_key !== authorKey) {
      throw new DomainError(403, "SEM_PERMISSAO", "Você só pode excluir os seus próprios relatos.");
    }
    await this.sql`DELETE FROM reports WHERE id = ${reportId} AND author_key = ${authorKey}`;
  }

  async voteReport(
    reportId: string,
    authorKey: string,
    input: VoteReportInput,
    now: Date,
  ): Promise<PublicReportDto> {
    await this.assertNotRestricted(authorKey, now);

    const [report] = await this.sql<DbReportRow[]>`
      SELECT *, ST_Y(geom::geometry) AS lat, ST_X(geom::geometry) AS lng
      FROM reports WHERE id = ${reportId} AND hidden = false
    `;
    if (!report) {
      throw new DomainError(404, "RELATO_NAO_ENCONTRADO", "Relato não encontrado.");
    }
    if (report.source !== "comunidade") {
      throw new DomainError(400, "FONTE_OFICIAL", "Relatos de fontes oficiais não recebem votos.");
    }
    if (report.author_key === authorKey) {
      throw new DomainError(403, "PROPRIO_RELATO", "Você não pode validar o próprio relato.");
    }

    const dist = haversineMeters(
      input.deviceLat,
      input.deviceLng,
      Number(report.lat),
      Number(report.lng),
    );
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

    const updated = await this.sql.begin(async (tx) => {
      const q = tx as unknown as postgres.Sql;
      await this.ensureAuthor(authorKey, q);
      const [voter] = await q<Array<{ trust: number }>>`
        SELECT trust FROM authors WHERE author_key = ${authorKey}
      `;
      const weight = computeVoteWeight(voter?.trust ?? VALIDATION_RULES.initialTrust, wasNear);

      const insertedVote = await q`
        INSERT INTO report_votes (report_id, author_key, kind, weight, was_near, created_at)
        VALUES (${reportId}, ${authorKey}, ${input.kind}, ${weight}, ${wasNear}, ${now})
        ON CONFLICT (report_id, author_key) DO NOTHING
        RETURNING report_id
      `;
      if (insertedVote.length === 0) {
        throw new DomainError(409, "VOTO_DUPLICADO", "Você já votou neste relato.");
      }

      let nextConfirm = Number(report.confirm_weight);
      let nextRefute = Number(report.refute_weight);
      let nextStatus: ReportStatus = report.status;
      let nextExpires = new Date(report.expires_at);

      if (input.kind === "confirm") {
        nextConfirm = Number((nextConfirm + weight).toFixed(4));
        if (nextStatus === "pendente") nextStatus = "em_verificacao";
        nextExpires = computeRenewedExpiresAt(
          new Date(report.created_at),
          nextExpires,
          report.category,
          now,
        );
        if (nextConfirm >= Number(report.needed_weight)) nextStatus = "confirmado";
      } else {
        nextRefute = Number((nextRefute + weight).toFixed(4));
        if (nextRefute >= Number(report.needed_weight)) nextStatus = "refutado";
      }

      const [row] = await q<DbReportRow[]>`
        UPDATE reports
        SET confirm_weight = ${nextConfirm},
            refute_weight = ${nextRefute},
            status = ${nextStatus},
            expires_at = ${nextExpires}
        WHERE id = ${reportId}
        RETURNING *, ST_Y(geom::geometry) AS lat, ST_X(geom::geometry) AS lng
      `;

      if (
        report.status !== nextStatus &&
        (nextStatus === "confirmado" || nextStatus === "refutado")
      ) {
        if (report.author_key) {
          const delta =
            nextStatus === "confirmado"
              ? VALIDATION_RULES.trustGainOnConfirm
              : -VALIDATION_RULES.trustLossOnRefuteOrRemoval;
          await q`
            UPDATE authors
            SET trust = GREATEST(0, LEAST(100, trust + ${delta}))
            WHERE author_key = ${report.author_key}
          `;
        }
        await this.bumpMetric(
          q,
          now,
          nextStatus === "confirmado" ? "reports_confirmed" : "reports_refuted",
          report.category,
        );
      }

      return row!;
    });

    return mapReportRow(updated);
  }

  async createOfficialReport(
    _moderatorKey: string,
    input: OfficialReportInput,
    now: Date,
  ): Promise<PublicReportDto> {
    const expiresAt = computeInitialExpiresAt(now, input.category);
    const row = await this.sql.begin(async (tx) => {
      const q = tx as unknown as postgres.Sql;
      const [inserted] = await q<DbReportRow[]>`
        INSERT INTO reports (
          author_key, category, subtype, severity, status,
          geom, neighborhood, body, source, source_url, needed_weight,
          created_at, publish_at, expires_at
        )
        VALUES (
          NULL, ${input.category}, ${input.subtype}, ${input.severity}, 'confirmado',
          ST_SetSRID(ST_MakePoint(${input.lng}, ${input.lat}), 4326)::geography,
          ${input.neighborhood ?? null}, ${input.body}, ${input.source}, ${input.sourceUrl}, 0,
          ${now}, ${now}, ${expiresAt}
        )
        RETURNING *, ST_Y(geom::geometry) AS lat, ST_X(geom::geometry) AS lng
      `;
      await this.bumpMetric(q, now, "reports_created", input.category);
      await this.bumpMetric(q, now, "reports_by_source", input.source);
      return inserted!;
    });

    return mapReportRow(row);
  }

  async listQuestions(viewerAuthorKey?: string): Promise<PublicQuestionDto[]> {
    const viewer = viewerAuthorKey ?? null;
    const rows = await this.sql<
      Array<{
        id: string;
        place_label: string;
        cep: string | null;
        lat: number | null;
        lng: number | null;
        body: string;
        review: "publicada" | "em_revisao" | "recusada";
        answer_count: number;
        created_at: Date;
      }>
    >`
      SELECT q.id, q.place_label, q.cep,
        ST_Y(q.geom::geometry) AS lat, ST_X(q.geom::geometry) AS lng,
        q.body, q.review, q.created_at,
        (SELECT count(*)::int FROM answers a WHERE a.question_id = q.id AND a.hidden = false) AS answer_count
      FROM questions q
      WHERE q.hidden = false
        AND (q.review = 'publicada' OR (q.review = 'em_revisao' AND q.author_key = ${viewer}))
        AND (${viewer}::text IS NULL OR NOT EXISTS (
          SELECT 1 FROM flags f WHERE f.target_type = 'question' AND f.target_id = q.id AND f.author_key = ${viewer}
        ))
      ORDER BY q.created_at DESC
      LIMIT 100
    `;
    return rows.map((q) => ({
      id: q.id,
      placeLabel: q.place_label,
      cep: q.cep,
      lat: q.lat,
      lng: q.lng,
      body: q.body,
      review: q.review,
      answerCount: q.answer_count,
      createdAtRounded: roundTimeTo5Minutes(new Date(q.created_at)),
    }));
  }

  async getQuestionWithAnswers(questionId: string, viewerAuthorKey?: string) {
    const viewer = viewerAuthorKey ?? null;
    const [q] = await this.sql<
      Array<{
        id: string;
        place_label: string;
        cep: string | null;
        lat: number | null;
        lng: number | null;
        body: string;
        review: "publicada" | "em_revisao" | "recusada";
        author_key: string | null;
        created_at: Date;
      }>
    >`
      SELECT id, place_label, cep, ST_Y(geom::geometry) AS lat, ST_X(geom::geometry) AS lng,
        body, review, author_key, created_at
      FROM questions WHERE id = ${questionId} AND hidden = false
    `;
    if (!q) return null;
    if (q.review !== "publicada" && q.author_key !== viewer) return null;

    const ansRows = await this.sql<
      Array<{ id: string; question_id: string; body: string; up: number; down: number; created_at: Date }>
    >`
      SELECT id, question_id, body, up, down, created_at
      FROM answers
      WHERE question_id = ${questionId} AND hidden = false
      ORDER BY (up - down) DESC, created_at ASC
    `;
    const answers: PublicAnswerDto[] = ansRows.map((a) => ({
      id: a.id,
      questionId: a.question_id,
      body: a.body,
      up: a.up,
      down: a.down,
      credibility: computeCredibilityLabel(a.up, a.down),
      createdAtRounded: roundTimeTo5Minutes(new Date(a.created_at)),
    }));

    return {
      question: {
        id: q.id,
        placeLabel: q.place_label,
        cep: q.cep,
        lat: q.lat,
        lng: q.lng,
        body: q.body,
        review: q.review,
        answerCount: answers.length,
        createdAtRounded: roundTimeTo5Minutes(new Date(q.created_at)),
      },
      answers,
    };
  }

  async createQuestion(
    authorKey: string,
    input: CreateQuestionInput,
    now: Date,
  ): Promise<PublicQuestionDto> {
    await this.assertNotRestricted(authorKey, now);
    const dayAgo = new Date(now.getTime() - 86400_000);
    const [rate] = await this.sql<Array<{ c: number }>>`
      SELECT count(*)::int AS c FROM questions
      WHERE author_key = ${authorKey} AND created_at >= ${dayAgo}
    `;
    if ((rate?.c ?? 0) >= AUTHOR_RATE_LIMITS.questionsPerDay) {
      throw new DomainError(429, "LIMITE_PERGUNTAS", "Limite de 5 perguntas por dia atingido.");
    }

    const review = containsSafetyTerm(input.body) ? "em_revisao" : "publicada";
    const row = await this.sql.begin(async (tx) => {
      const q = tx as unknown as postgres.Sql;
      await this.ensureAuthor(authorKey, q);
      const [inserted] = await q<
        Array<{
          id: string;
          place_label: string;
          cep: string | null;
          body: string;
          review: "publicada" | "em_revisao" | "recusada";
          created_at: Date;
        }>
      >`
        INSERT INTO questions (author_key, place_label, cep, body, review, created_at)
        VALUES (${authorKey}, ${input.placeLabel}, ${input.cep ?? null}, ${input.body}, ${review}, ${now})
        RETURNING id, place_label, cep, body, review, created_at
      `;
      if (review === "em_revisao") {
        const dueAt = new Date(now.getTime() + MODERATION_SLA_HOURS.standard * 3600_000);
        await q`
          INSERT INTO moderation_queue (target_type, target_id, reason, origin, due_at, created_at)
          VALUES ('question', ${inserted!.id}, 'revisao_seguranca', 'revisao_seguranca', ${dueAt}, ${now})
          ON CONFLICT (target_id) DO NOTHING
        `;
      }
      await this.bumpMetric(q, now, "questions_created", "");
      return inserted!;
    });

    return {
      id: row.id,
      placeLabel: row.place_label,
      cep: row.cep,
      lat: input.lat ?? null,
      lng: input.lng ?? null,
      body: row.body,
      review: row.review,
      answerCount: 0,
      createdAtRounded: roundTimeTo5Minutes(new Date(row.created_at)),
    };
  }

  async createAnswer(
    questionId: string,
    authorKey: string,
    input: CreateAnswerInput,
    now: Date,
  ): Promise<PublicAnswerDto> {
    await this.assertNotRestricted(authorKey, now);
    const [question] = await this.sql<Array<{ id: string }>>`
      SELECT id FROM questions WHERE id = ${questionId} AND hidden = false AND review = 'publicada'
    `;
    if (!question) {
      throw new DomainError(404, "PERGUNTA_NAO_ENCONTRADA", "Pergunta não encontrada.");
    }

    const row = await this.sql.begin(async (tx) => {
      const q = tx as unknown as postgres.Sql;
      await this.ensureAuthor(authorKey, q);
      const [inserted] = await q<
        Array<{ id: string; question_id: string; body: string; created_at: Date }>
      >`
        INSERT INTO answers (question_id, author_key, body, created_at)
        VALUES (${questionId}, ${authorKey}, ${input.body}, ${now})
        RETURNING id, question_id, body, created_at
      `;
      if (containsPersonTerm(input.body)) {
        const dueAt = new Date(now.getTime() + MODERATION_SLA_HOURS.urgent * 3600_000);
        await q`
          INSERT INTO moderation_queue (target_type, target_id, reason, origin, due_at, created_at)
          VALUES ('answer', ${inserted!.id}, 'deteccao_pessoa', 'deteccao_pessoa', ${dueAt}, ${now})
          ON CONFLICT (target_id) DO NOTHING
        `;
      }
      await this.bumpMetric(q, now, "questions_answered", "");
      return inserted!;
    });

    return {
      id: row.id,
      questionId: row.question_id,
      body: row.body,
      up: 0,
      down: 0,
      credibility: computeCredibilityLabel(0, 0),
      createdAtRounded: roundTimeTo5Minutes(new Date(row.created_at)),
    };
  }

  async voteAnswer(answerId: string, authorKey: string, dir: "up" | "down") {
    const [ans] = await this.sql<Array<{ author_key: string | null }>>`
      SELECT author_key FROM answers WHERE id = ${answerId} AND hidden = false
    `;
    if (!ans) throw new DomainError(404, "RESPOSTA_NAO_ENCONTRADA", "Resposta não encontrada.");
    if (ans.author_key === authorKey) {
      throw new DomainError(403, "PROPRIA_RESPOSTA", "Você não pode votar na própria resposta.");
    }

    return this.sql.begin(async (tx) => {
      const q = tx as unknown as postgres.Sql;
      const [existing] = await q<Array<{ dir: "up" | "down" }>>`
        SELECT dir FROM answer_votes WHERE answer_id = ${answerId} AND author_key = ${authorKey}
      `;
      if (existing?.dir === dir) {
        await q`DELETE FROM answer_votes WHERE answer_id = ${answerId} AND author_key = ${authorKey}`;
      } else {
        await q`
          INSERT INTO answer_votes (answer_id, author_key, dir)
          VALUES (${answerId}, ${authorKey}, ${dir})
          ON CONFLICT (answer_id, author_key) DO UPDATE SET dir = excluded.dir
        `;
      }
      const [counts] = await q<Array<{ up: number; down: number }>>`
        UPDATE answers
        SET up = (SELECT count(*)::int FROM answer_votes WHERE answer_id = ${answerId} AND dir = 'up'),
            down = (SELECT count(*)::int FROM answer_votes WHERE answer_id = ${answerId} AND dir = 'down')
        WHERE id = ${answerId}
        RETURNING up, down
      `;
      return counts!;
    });
  }

  async createFlag(authorKey: string, input: CreateFlagInput, now: Date) {
    const urgent = input.reason === "dados" || input.reason === "ofensiva";
    const dueAt = new Date(
      now.getTime() +
        (urgent ? MODERATION_SLA_HOURS.urgent : MODERATION_SLA_HOURS.standard) * 3600_000,
    );

    return this.sql.begin(async (tx) => {
      const q = tx as unknown as postgres.Sql;
      const inserted = await q`
        INSERT INTO flags (target_type, target_id, author_key, reason, created_at)
        VALUES (${input.targetType}, ${input.targetId}, ${authorKey}, ${input.reason}, ${now})
        ON CONFLICT (target_type, target_id, author_key) DO NOTHING
        RETURNING id
      `;
      if (inserted.length === 0) {
        throw new DomainError(409, "DENUNCIA_DUPLICADA", "Você já denunciou este conteúdo.");
      }

      await q`
        INSERT INTO moderation_queue (target_type, target_id, reason, origin, due_at, created_at)
        VALUES (${input.targetType}, ${input.targetId}, ${input.reason}, 'denuncia', ${dueAt}, ${now})
        ON CONFLICT (target_id) DO NOTHING
      `;

      const [countRow] = await q<Array<{ c: number }>>`
        SELECT count(*)::int AS c FROM flags
        WHERE target_type = ${input.targetType} AND target_id = ${input.targetId}
      `;
      const hidden = (countRow?.c ?? 0) >= 3;
      if (hidden) {
        if (input.targetType === "report") {
          await q`UPDATE reports SET hidden = true WHERE id = ${input.targetId}`;
        } else if (input.targetType === "question") {
          await q`UPDATE questions SET hidden = true WHERE id = ${input.targetId}`;
        } else {
          await q`UPDATE answers SET hidden = true WHERE id = ${input.targetId}`;
        }
      }
      await this.bumpMetric(q, now, "flags_opened", input.reason);
      return { hidden };
    });
  }

  async getModerationQueue(moderatorKey: string, now: Date): Promise<ModerationQueueItemDto[]> {
    const rows = await this.sql<
      Array<{
        id: string;
        target_type: "report" | "question" | "answer";
        target_id: string;
        reason: string;
        origin: "denuncia" | "revisao_seguranca" | "deteccao_pessoa";
        due_at: Date;
        created_at: Date;
        preview: string;
        flag_count: number;
      }>
    >`
      SELECT mq.id, mq.target_type, mq.target_id, mq.reason, mq.origin, mq.due_at, mq.created_at,
        COALESCE(r.body, q.body, an.body, '') AS preview,
        (SELECT count(*)::int FROM flags f WHERE f.target_type = mq.target_type AND f.target_id = mq.target_id) AS flag_count
      FROM moderation_queue mq
      LEFT JOIN reports r ON mq.target_type = 'report' AND r.id = mq.target_id
      LEFT JOIN questions q ON mq.target_type = 'question' AND q.id = mq.target_id
      LEFT JOIN answers an ON mq.target_type = 'answer' AND an.id = mq.target_id
      WHERE mq.resolved_at IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM flags f
          WHERE f.target_type = mq.target_type AND f.target_id = mq.target_id AND f.author_key = ${moderatorKey}
        )
    `;

    return rows
      .map((item) => {
        const total = Math.max(1, new Date(item.due_at).getTime() - new Date(item.created_at).getTime());
        const elapsed = Math.max(0, now.getTime() - new Date(item.created_at).getTime());
        return {
          id: item.id,
          targetType: item.target_type,
          targetId: item.target_id,
          reason: item.reason,
          origin: item.origin,
          dueAt: new Date(item.due_at).toISOString(),
          createdAt: new Date(item.created_at).toISOString(),
          slaFractionConsumed: Number((elapsed / total).toFixed(3)),
          contentPreview: item.preview,
          flagCount: item.flag_count,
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
    return this.sql.begin(async (tx) => {
      const q = tx as unknown as postgres.Sql;
      const [item] = await q<
        Array<{ id: string; target_type: string; target_id: string; resolved_at: Date | null }>
      >`SELECT id, target_type, target_id, resolved_at FROM moderation_queue WHERE id = ${queueId}`;
      if (!item || item.resolved_at) {
        throw new DomainError(404, "ITEM_NAO_ENCONTRADO", "Item de moderação não encontrado.");
      }

      const [selfFlag] = await q`
        SELECT 1 FROM flags
        WHERE target_type = ${item.target_type} AND target_id = ${item.target_id} AND author_key = ${moderatorKey}
      `;
      if (selfFlag) {
        throw new DomainError(
          403,
          "CONFLITO_INTERESSE",
          "Você não pode moderar um conteúdo que você mesmo denunciou.",
        );
      }

      const [actionRow] = await q<Array<{ id: string }>>`
        INSERT INTO moderation_actions (queue_id, moderator_key, action, note, created_at)
        VALUES (${queueId}, ${moderatorKey}, ${input.action}, ${input.note ?? null}, ${now})
        RETURNING id
      `;
      await q`UPDATE moderation_queue SET resolved_at = ${now} WHERE id = ${queueId}`;
      await this.bumpMetric(q, now, "moderation_resolved", "");
      if (actionRow) {
        // Visibilidade e restrição podem ser aplicadas aqui por target_type
        if (item.target_type === "question") {
          const pub = input.action === "publicar" || input.action === "manter";
          await q`
            UPDATE questions SET review = ${pub ? "publicada" : "recusada"}, hidden = ${!pub}
            WHERE id = ${item.target_id}
          `;
        } else if (item.target_type === "report") {
          const hide = input.action !== "manter";
          await q`UPDATE reports SET hidden = ${hide} WHERE id = ${item.target_id}`;
        } else {
          const hide = input.action !== "manter";
          await q`UPDATE answers SET hidden = ${hide} WHERE id = ${item.target_id}`;
        }
      }
      return { ok: true as const };
    });
  }

  async createAppeal(authorKey: string, input: CreateAppealInput, now: Date) {
    const [existing] = await this.sql<Array<{ queue_id: string }>>`
      SELECT queue_id FROM moderation_actions WHERE id = ${input.actionId}
    `;
    if (!existing) throw new DomainError(404, "DECISAO_NAO_ENCONTRADA", "Decisão não encontrada.");
    const dueAt = new Date(now.getTime() + MODERATION_SLA_HOURS.standard * 3600_000);
    await this.sql`
      UPDATE moderation_queue
      SET resolved_at = NULL, reason = ${`recurso (${authorKey.slice(0, 6)}): ${input.text.slice(0, 60)}`}, due_at = ${dueAt}
      WHERE id = ${existing.queue_id}
    `;
    return { ok: true as const };
  }

  async getPublicMetrics(now: Date): Promise<PublicMetricsDto> {
    const catRows = await this.sql<Array<{ category: ReportCategory; c: number }>>`
      SELECT category, count(*)::int AS c FROM reports WHERE hidden = false GROUP BY category
    `;
    const totalsByCategory: Record<ReportCategory, number> = {
      alagamento: 0,
      transito: 0,
      infraestrutura: 0,
      ruido: 0,
    };
    for (const r of catRows) totalsByCategory[r.category] = r.c;

    const sourceRows = await this.sql<Array<{ source: string; count: number }>>`
      SELECT source, count(*)::int AS count FROM reports WHERE hidden = false GROUP BY source
    `;
    const neighborhoodRows = await this.sql<Array<{ neighborhood: string; count: number }>>`
      SELECT neighborhood, count(*)::int AS count
      FROM reports WHERE hidden = false AND neighborhood IS NOT NULL
      GROUP BY neighborhood HAVING count(*) >= 5
    `;

    return {
      totalsByCategory,
      reportsBySource: sourceRows,
      neighborhoods: neighborhoodRows,
      dailySeries: [
        {
          day: now.toISOString().slice(0, 10),
          reports: totalsByCategory.alagamento + totalsByCategory.transito + totalsByCategory.infraestrutura,
          confirmed: 0,
        },
      ],
    };
  }

  async getTeamMetrics(now: Date): Promise<TeamMetricsDto> {
    const pub = await this.getPublicMetrics(now);
    const [modStats] = await this.sql<
      Array<{ open_count: number; oldest_minutes: number; within_due: number; total_resolved: number }>
    >`
      SELECT
        count(*) FILTER (WHERE resolved_at IS NULL)::int AS open_count,
        COALESCE(EXTRACT(EPOCH FROM (now() - min(created_at) FILTER (WHERE resolved_at IS NULL))) / 60, 0)::int AS oldest_minutes,
        count(*) FILTER (WHERE resolved_at IS NOT NULL AND resolved_at <= due_at)::int AS within_due,
        count(*) FILTER (WHERE resolved_at IS NOT NULL)::int AS total_resolved
      FROM moderation_queue
    `;

    const totalRes = modStats?.total_resolved ?? 0;
    return {
      ...pub,
      moderation: {
        openCount: modStats?.open_count ?? 0,
        oldestMinutes: modStats?.oldest_minutes ?? 0,
        medianResponseMinutes: 0,
        withinDuePercent: totalRes ? Math.round(((modStats?.within_due ?? 0) / totalRes) * 100) : 100,
      },
    };
  }
}
