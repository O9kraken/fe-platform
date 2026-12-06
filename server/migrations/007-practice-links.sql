INSERT INTO lesson_skills(skill_id,lesson_id,exercise_id,position)
SELECT id,lesson_id,exercise_id,position FROM skills JOIN (VALUES
  ('javascript','js7','interview-latest-response',0),
  ('testing','be-test','interview-dedupe-events',0),
  ('system-design','fs-integration','interview-form-versions',0),
  ('http','fs-integration','interview-form-versions',0),
  ('web-accessibility','html3','',1)
) AS map(skill,lesson_id,exercise_id,position) ON map.skill=skills.slug
ON CONFLICT DO NOTHING;
