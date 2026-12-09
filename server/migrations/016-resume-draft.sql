ALTER TABLE candidate_profiles ADD COLUMN resume_draft jsonb NOT NULL DEFAULT '{}'::jsonb;
