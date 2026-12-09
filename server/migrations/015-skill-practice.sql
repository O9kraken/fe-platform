ALTER TABLE vacancy_tests
  ALTER COLUMN vacancy_id DROP NOT NULL,
  ADD COLUMN practice_skill_id bigint REFERENCES skills(id),
  ADD CONSTRAINT assessment_definition_scope CHECK (num_nonnulls(vacancy_id, practice_skill_id) = 1);

ALTER TABLE test_attempts
  ALTER COLUMN vacancy_id DROP NOT NULL,
  ADD COLUMN practice_skill_id bigint REFERENCES skills(id),
  ADD CONSTRAINT assessment_attempt_scope CHECK (num_nonnulls(vacancy_id, practice_skill_id) = 1);

CREATE UNIQUE INDEX skill_practice_one_open ON test_attempts(user_id, practice_skill_id)
  WHERE completed_at IS NULL AND practice_skill_id IS NOT NULL;

CREATE INDEX skill_practice_history ON test_attempts(user_id, practice_skill_id, completed_at DESC, id DESC)
  WHERE practice_skill_id IS NOT NULL AND completed_at IS NOT NULL;
