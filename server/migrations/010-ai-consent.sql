CREATE TABLE ai_consents (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vacancy_id bigint NOT NULL REFERENCES vacancies(id) ON DELETE CASCADE,
  task text NOT NULL CHECK (task='letter'),
  providers text[] NOT NULL,
  include_test boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_consents_by_user ON ai_consents(user_id,created_at DESC);
