CREATE TABLE vacancy_sources (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  adapter text NOT NULL CHECK (adapter IN ('telegram', 'partner_feed')),
  canonical_key text NOT NULL,
  telegram_chat_id bigint,
  kind text CHECK (kind IN ('channel', 'group', 'bot', 'feed')),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  link text,
  category text NOT NULL CHECK (category IN ('vacancies', 'interviews', 'tests', 'practice', 'education', 'news', 'mixed')),
  enabled boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('active', 'disabled', 'pending', 'permission_required', 'unavailable', 'sync_error')),
  sync_interval_minutes integer NOT NULL DEFAULT 720 CHECK (sync_interval_minutes BETWEEN 60 AND 10080),
  verified_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (adapter, canonical_key),
  UNIQUE (telegram_chat_id)
);

CREATE TABLE source_permissions (
  source_id bigint PRIMARY KEY REFERENCES vacancy_sources(id) ON DELETE CASCADE,
  evidence text NOT NULL CHECK (length(evidence) BETWEEN 1 AND 2000),
  can_collect boolean NOT NULL,
  can_store boolean NOT NULL,
  can_publish boolean NOT NULL,
  can_publish_contacts boolean NOT NULL,
  can_use_ai boolean NOT NULL,
  retention_days integer NOT NULL CHECK (retention_days BETWEEN 1 AND 365),
  expires_at timestamptz,
  approved_by integer REFERENCES users(id) ON DELETE SET NULL,
  approved_at timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT can_publish_contacts OR can_publish),
  CHECK (NOT can_publish OR (can_collect AND can_store)),
  CHECK (NOT can_use_ai OR (can_collect AND can_store))
);

CREATE TABLE source_sync_state (
  source_id bigint PRIMARY KEY REFERENCES vacancy_sources(id) ON DELETE CASCADE,
  cursor text,
  next_run_at timestamptz NOT NULL DEFAULT now(),
  last_success_at timestamptz,
  last_error text,
  failures integer NOT NULL DEFAULT 0,
  publications_count bigint NOT NULL DEFAULT 0,
  vacancies_count bigint NOT NULL DEFAULT 0,
  duplicates_count bigint NOT NULL DEFAULT 0,
  lease_id uuid,
  lease_until timestamptz
);
CREATE INDEX source_sync_due ON source_sync_state(next_run_at, source_id);

CREATE TABLE source_publications (
  source_id bigint NOT NULL REFERENCES vacancy_sources(id) ON DELETE CASCADE,
  external_id text NOT NULL,
  revision bigint NOT NULL,
  raw jsonb NOT NULL,
  seen_at timestamptz NOT NULL DEFAULT now(),
  processed_revision bigint,
  PRIMARY KEY (source_id, external_id)
);
CREATE INDEX source_publications_pending ON source_publications(source_id, seen_at)
  WHERE processed_revision IS NULL OR processed_revision < revision;

CREATE TABLE sync_runs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source_id bigint REFERENCES vacancy_sources(id) ON DELETE SET NULL,
  mode text NOT NULL CHECK (mode IN ('schedule', 'diagnostic')),
  status text NOT NULL CHECK (status IN ('queued', 'running', 'ok', 'error', 'skipped')),
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  metrics jsonb NOT NULL DEFAULT '{}',
  error_code text
);
CREATE INDEX sync_runs_source_created ON sync_runs(source_id, id DESC);
CREATE UNIQUE INDEX sync_diagnostic_pending ON sync_runs(source_id)
  WHERE mode = 'diagnostic' AND status = 'queued';

CREATE TABLE admin_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id integer REFERENCES users(id) ON DELETE SET NULL,
  resource text NOT NULL,
  resource_id text NOT NULL,
  action text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_events_created ON admin_events(id DESC);

INSERT INTO vacancy_sources(adapter, canonical_key, kind, name, link, category, status) VALUES
  ('telegram', 'frontendnoteschannel_ru', 'channel', 'Frontender''s notes [ru]', 'https://t.me/frontendnoteschannel_ru', 'education', 'permission_required'),
  ('telegram', 'jscript_jobs', 'channel', 'JavaScript Job', 'https://t.me/JScript_jobs', 'vacancies', 'permission_required'),
  ('telegram', 'easy_frontend_tests', 'channel', 'Frontend | Тесты', 'https://t.me/easy_frontend_tests', 'tests', 'permission_required'),
  ('telegram', 'easy_javascript_ru', 'channel', 'Frontend | Вопросы собесов', 'https://t.me/easy_javascript_ru', 'interviews', 'permission_required'),
  ('telegram', 'jsdevjob', 'channel', 'Javascript jobs', 'https://t.me/jsdevjob', 'vacancies', 'permission_required'),
  ('telegram', 'job_webdev', 'channel', 'Работа — вёрстка и фронтенд', 'https://t.me/job_webdev', 'vacancies', 'permission_required'),
  ('telegram', 'runello_rus_frontend', 'channel', 'Frontend Job Offers', 'https://t.me/runello_rus_frontend', 'vacancies', 'permission_required'),
  ('telegram', 'forfrontend', 'channel', 'Job for Frontend Developers', 'https://t.me/forfrontend', 'vacancies', 'permission_required'),
  ('telegram', 'g_jobbot', 'bot', 'getmatch', 'https://t.me/g_jobbot', 'vacancies', 'permission_required'),
  ('telegram', 'frontend_jobs_vakansii', 'channel', 'Frontend Jobs | Вакансии', 'https://t.me/frontend_jobs_vakansii', 'vacancies', 'permission_required'),
  ('telegram', 'fordev', 'group', 'Вакансии Backend/Frontend', 'https://t.me/fordev', 'vacancies', 'permission_required');
INSERT INTO source_sync_state(source_id) SELECT id FROM vacancy_sources;
