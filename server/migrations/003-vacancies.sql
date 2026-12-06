CREATE TABLE vacancies (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source_id bigint REFERENCES vacancy_sources(id) ON DELETE SET NULL,
  external_id text NOT NULL,
  original_url text,
  employer_url text,
  title text NOT NULL,
  company text,
  direction text CHECK (direction IN ('frontend', 'backend', 'fullstack')),
  seniority text CHECK (seniority IN ('junior', 'middle', 'senior')),
  salary_min numeric(15,2) CHECK (salary_min >= 0),
  salary_max numeric(15,2) CHECK (salary_max >= 0),
  currency char(3),
  experience_months integer CHECK (experience_months >= 0),
  experience_text text,
  work_format text CHECK (work_format IN ('remote', 'office', 'hybrid')),
  location text,
  description text,
  responsibilities text,
  contact text,
  apply_url text,
  status text NOT NULL DEFAULT 'review' CHECK (status IN ('review', 'active', 'closed', 'archived')),
  published_at timestamptz,
  expires_at timestamptz,
  retention_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(source_id, external_id),
  CHECK (salary_min <= salary_max)
);
CREATE UNIQUE INDEX vacancies_unique_employer_url ON vacancies(employer_url) WHERE employer_url IS NOT NULL;
CREATE INDEX vacancies_public_date ON vacancies((coalesce(published_at, created_at)) DESC, id DESC) WHERE status = 'active';
CREATE INDEX vacancies_source_status ON vacancies(source_id, status);

CREATE TABLE skills (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  name text NOT NULL UNIQUE
);
CREATE TABLE vacancy_skills (
  vacancy_id bigint NOT NULL REFERENCES vacancies(id) ON DELETE CASCADE,
  skill_id bigint NOT NULL REFERENCES skills(id),
  required boolean NOT NULL,
  PRIMARY KEY (vacancy_id, skill_id)
);
CREATE INDEX vacancy_skills_filter ON vacancy_skills(skill_id, vacancy_id);
CREATE TABLE lesson_skills (
  skill_id bigint NOT NULL REFERENCES skills(id),
  lesson_id text NOT NULL,
  exercise_id text NOT NULL DEFAULT '',
  position integer NOT NULL DEFAULT 0,
  PRIMARY KEY (skill_id, lesson_id, exercise_id)
);
CREATE TABLE saved_vacancies (
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vacancy_id bigint NOT NULL REFERENCES vacancies(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, vacancy_id)
);
CREATE INDEX saved_vacancies_by_user ON saved_vacancies(user_id, created_at DESC, vacancy_id DESC);
