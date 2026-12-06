CREATE TABLE learning_materials (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  draft_id bigint UNIQUE REFERENCES ai_drafts(id) ON DELETE SET NULL,
  skill_id bigint NOT NULL REFERENCES skills(id),
  title text NOT NULL,
  body text NOT NULL,
  editor_id integer REFERENCES users(id) ON DELETE SET NULL,
  published_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz
);
CREATE INDEX learning_materials_by_skill ON learning_materials(skill_id,id DESC) WHERE archived_at IS NULL;

CREATE TABLE learning_requests (
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  skill_id bigint NOT NULL REFERENCES skills(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(user_id,skill_id)
);
