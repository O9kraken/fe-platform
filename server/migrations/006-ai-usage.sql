CREATE TABLE ai_task_usage (
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day date NOT NULL DEFAULT current_date,
  task text NOT NULL,
  requests integer NOT NULL DEFAULT 0,
  token_budget bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id,day,task)
);
CREATE INDEX ai_task_usage_day ON ai_task_usage(day,task);
CREATE TABLE ai_provider_usage (
  day date NOT NULL DEFAULT current_date,
  provider text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  PRIMARY KEY(day,provider)
);
CREATE TABLE ai_drafts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  lesson_id text,
  skill_id bigint REFERENCES skills(id),
  kind text NOT NULL CHECK (kind IN ('questions','practice','analysis','material','plan')),
  data jsonb NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','reviewed','archived')),
  created_by integer REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
