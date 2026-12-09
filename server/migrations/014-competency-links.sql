INSERT INTO lesson_skills(skill_id, lesson_id, exercise_id, position)
SELECT id, lesson_id, exercise_id, position FROM skills JOIN (VALUES
  ('typescript','ts','ts-catalog-price',2),
  ('react','react2','',2),
  ('react','react2','react-estimate-state',3),
  ('rest','express2','',2),
  ('playwright','testing','',1),
  ('javascript','js6','js-quote-fetch',4),
  ('css','css3','css-service-grid',2)
) AS map(skill, lesson_id, exercise_id, position) ON map.skill=skills.slug
ON CONFLICT DO NOTHING;
