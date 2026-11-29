-- SalvaVia: Banco de Conteúdo (Postgres + PostGIS)
-- Regra inegociável: nenhuma coluna com e-mail, account_id, telefone ou IP.
-- Acesso exclusivo via Worker de conteúdo (sem políticas para anon/authenticated).

CREATE EXTENSION IF NOT EXISTS postgis;

DO $$ BEGIN
  CREATE TYPE report_category AS ENUM ('alagamento', 'transito', 'infraestrutura', 'ruido');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE report_status AS ENUM ('pendente', 'em_verificacao', 'confirmado', 'refutado', 'expirado');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE severity AS ENUM ('baixa', 'media', 'alta');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS authors (
  author_key TEXT PRIMARY KEY,
  trust SMALLINT NOT NULL DEFAULT 50 CHECK (trust BETWEEN 0 AND 100),
  first_seen DATE NOT NULL DEFAULT CURRENT_DATE
);

CREATE TABLE IF NOT EXISTS reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  author_key TEXT REFERENCES authors(author_key) ON DELETE SET NULL,
  category report_category NOT NULL,
  subtype TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}',
  severity severity NOT NULL DEFAULT 'media',
  status report_status NOT NULL DEFAULT 'pendente',
  geom GEOGRAPHY(Point, 4326) NOT NULL,
  neighborhood TEXT,
  body TEXT NOT NULL DEFAULT '' CHECK (char_length(body) <= 280),
  source TEXT NOT NULL DEFAULT 'comunidade',
  source_url TEXT,
  hidden BOOLEAN NOT NULL DEFAULT false,
  photo_key TEXT,
  confirm_weight REAL NOT NULL DEFAULT 0,
  refute_weight REAL NOT NULL DEFAULT 0,
  needed_weight REAL NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  publish_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS reports_geom_idx ON reports USING GIST (geom);
CREATE INDEX IF NOT EXISTS reports_active_idx ON reports (status, expires_at);

CREATE TABLE IF NOT EXISTS report_votes (
  report_id UUID NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  author_key TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('confirm', 'refute')),
  weight REAL NOT NULL,
  was_near BOOLEAN NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (report_id, author_key)
);

CREATE TABLE IF NOT EXISTS questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  author_key TEXT REFERENCES authors(author_key) ON DELETE SET NULL,
  place_label TEXT NOT NULL,
  cep TEXT,
  geom GEOGRAPHY(Point, 4326),
  body TEXT NOT NULL CHECK (char_length(body) <= 500),
  review TEXT NOT NULL DEFAULT 'publicada' CHECK (review IN ('publicada', 'em_revisao', 'recusada')),
  hidden BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS questions_geom_idx ON questions USING GIST (geom);

CREATE TABLE IF NOT EXISTS answers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id UUID NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  author_key TEXT REFERENCES authors(author_key) ON DELETE SET NULL,
  body TEXT NOT NULL CHECK (char_length(body) <= 500),
  up INT NOT NULL DEFAULT 0,
  down INT NOT NULL DEFAULT 0,
  hidden BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS answer_votes (
  answer_id UUID NOT NULL REFERENCES answers(id) ON DELETE CASCADE,
  author_key TEXT NOT NULL,
  dir TEXT NOT NULL CHECK (dir IN ('up', 'down')),
  PRIMARY KEY (answer_id, author_key)
);

CREATE TABLE IF NOT EXISTS flags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  target_type TEXT NOT NULL CHECK (target_type IN ('report', 'question', 'answer')),
  target_id UUID NOT NULL,
  author_key TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('falsa', 'ofensiva', 'dados', 'spam', 'outro')),
  status TEXT NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta', 'mantida', 'removida')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ,
  UNIQUE (target_type, target_id, author_key)
);

CREATE TABLE IF NOT EXISTS moderation_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  target_type TEXT NOT NULL CHECK (target_type IN ('report', 'question', 'answer')),
  target_id UUID NOT NULL UNIQUE,
  reason TEXT NOT NULL,
  origin TEXT NOT NULL CHECK (origin IN ('denuncia', 'revisao_seguranca', 'deteccao_pessoa')),
  due_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS moderation_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  queue_id UUID NOT NULL REFERENCES moderation_queue(id),
  moderator_key TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('manter', 'publicar', 'ocultar', 'remover', 'restringir')),
  note TEXT,
  appeal_of UUID REFERENCES moderation_actions(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS author_restrictions (
  author_key TEXT NOT NULL,
  until TIMESTAMPTZ NOT NULL,
  action_id UUID NOT NULL REFERENCES moderation_actions(id)
);

CREATE TABLE IF NOT EXISTS metrics_daily (
  day DATE NOT NULL,
  metric TEXT NOT NULL,
  dimension TEXT NOT NULL DEFAULT '',
  value BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (day, metric, dimension)
);

-- RLS ativado em todas as tabelas, sem políticas para anon/authenticated
ALTER TABLE authors ENABLE ROW LEVEL SECURITY;
ALTER TABLE reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE answer_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE moderation_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE moderation_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE author_restrictions ENABLE ROW LEVEL SECURITY;
ALTER TABLE metrics_daily ENABLE ROW LEVEL SECURITY;
