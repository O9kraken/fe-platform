ALTER TABLE vacancies ADD COLUMN ai_approved boolean NOT NULL DEFAULT false;

CREATE TABLE candidate_profiles (
  user_id integer PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data jsonb NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE candidate_resumes (
  user_id integer PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  media_type text NOT NULL,
  content bytea NOT NULL CHECK (octet_length(content) <= 1048576),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE user_skills (
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  skill_id bigint NOT NULL REFERENCES skills(id),
  PRIMARY KEY (user_id, skill_id)
);
CREATE TABLE job_applications (
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vacancy_id bigint NOT NULL REFERENCES vacancies(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('saved','interested','preparing','test_started','test_passed','letter_ready','applied','answered','invited','interviewed','rejected','offer')),
  note text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(user_id, vacancy_id)
);
CREATE INDEX job_applications_by_user ON job_applications(user_id,updated_at DESC,vacancy_id DESC);
CREATE TABLE application_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id integer NOT NULL,
  vacancy_id bigint NOT NULL,
  status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(user_id,vacancy_id) REFERENCES job_applications(user_id,vacancy_id) ON DELETE CASCADE
);
CREATE INDEX application_events_by_user ON application_events(user_id,vacancy_id,id DESC);

CREATE TABLE test_questions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  stable_key text NOT NULL,
  version integer NOT NULL DEFAULT 1,
  skill_id bigint NOT NULL REFERENCES skills(id),
  level text NOT NULL CHECK (level IN ('junior','middle','senior')),
  kind text NOT NULL CHECK (kind IN ('theory','choice','code','debug','prediction','practical','architecture')),
  prompt text NOT NULL,
  options jsonb NOT NULL,
  correct_index integer NOT NULL CHECK (correct_index >= 0),
  explanation text NOT NULL,
  distractors jsonb NOT NULL,
  reference_url text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  unique(stable_key,version)
);
CREATE INDEX test_questions_selection ON test_questions(skill_id,level,id) WHERE status='published';
CREATE TABLE vacancy_tests (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  vacancy_id bigint NOT NULL REFERENCES vacancies(id) ON DELETE CASCADE,
  level text NOT NULL CHECK (level IN ('junior','middle','senior')),
  snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE test_attempts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vacancy_id bigint NOT NULL REFERENCES vacancies(id) ON DELETE CASCADE,
  test_id bigint NOT NULL REFERENCES vacancy_tests(id),
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  score numeric(5,2) CHECK (score>=0 AND score<=100),
  report jsonb
);
CREATE UNIQUE INDEX test_attempt_one_open ON test_attempts(user_id,vacancy_id) WHERE completed_at IS NULL;
CREATE INDEX test_attempt_history ON test_attempts(user_id,vacancy_id,id DESC);
CREATE TABLE test_answers (
  attempt_id bigint NOT NULL REFERENCES test_attempts(id) ON DELETE CASCADE,
  question_id bigint NOT NULL REFERENCES test_questions(id),
  option_index integer NOT NULL CHECK (option_index>=0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(attempt_id,question_id)
);
CREATE TABLE cover_letters (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vacancy_id bigint NOT NULL REFERENCES vacancies(id) ON DELETE CASCADE,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id,vacancy_id)
);
CREATE TABLE cover_letter_versions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  letter_id bigint NOT NULL REFERENCES cover_letters(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 12000),
  settings jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX cover_letter_versions_history ON cover_letter_versions(letter_id,id DESC);
CREATE TABLE platform_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  passing_score integer CHECK (passing_score BETWEEN 0 AND 100),
  sync_hours_utc integer[] NOT NULL DEFAULT ARRAY[6,18] CHECK (
    cardinality(sync_hours_utc) BETWEEN 1 AND 6
    AND sync_hours_utc <@ ARRAY[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23]
  )
);
INSERT INTO platform_settings DEFAULT VALUES;

INSERT INTO skills(slug,name) VALUES
  ('html','HTML'),('css','CSS'),('javascript','JavaScript'),('typescript','TypeScript'),('react','React'),
  ('nextjs','Next.js'),('web-accessibility','Доступность'),('testing','Тестирование'),('web-performance','Веб-производительность'),
  ('http','HTTP'),('nodejs','Node.js'),('express','Express'),('sql','SQL'),('postgresql','PostgreSQL'),
  ('git','Git'),('docker','Docker'),('web-security','Веб-безопасность'),('system-design','Проектирование систем'),
  ('redis','Redis'),('vue','Vue'),('angular','Angular'),('playwright','Playwright'),('rest','REST'),('graphql','GraphQL');

INSERT INTO lesson_skills(skill_id,lesson_id,position)
SELECT id, lesson, position
FROM skills JOIN (VALUES
  ('html','html1',1),('html','html2',2),('html','html3',3),('css','css1',1),('css','css3',2),('css','css4',3),
  ('javascript','js1',1),('javascript','js4',2),('javascript','js6',3),('javascript','js7',4),
  ('typescript','ts',1),('react','react1',1),('react','react3',2),('react','react5',3),('nextjs','next1',1),('nextjs','next2',2),
  ('web-accessibility','html3',1),('testing','testing',1),('testing','be-test',2),('web-performance','perf',1),
  ('http','http',1),('nodejs','node1',1),('express','express1',1),('express','express2',2),
  ('sql','sql1',1),('sql','sql2',2),('sql','sql3',3),('postgresql','pg-node',1),
  ('git','tools',1),('docker','docker',1),('web-security','security',1),('web-security','auth',2),
  ('system-design','arch',1),('system-design','cache',2),('redis','cache',1),('rest','http',1)
) AS map(skill, lesson, position) ON map.skill=skills.slug;
