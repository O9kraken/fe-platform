ALTER TABLE test_questions ADD COLUMN grader jsonb;
ALTER TABLE test_answers ALTER COLUMN option_index DROP NOT NULL;
ALTER TABLE test_answers ADD COLUMN code text CHECK (length(code) BETWEEN 1 AND 6000);
ALTER TABLE test_answers ADD CONSTRAINT test_answers_one_type CHECK (
  (option_index IS NULL AND code IS NOT NULL) OR (option_index IS NOT NULL AND code IS NULL)
);

INSERT INTO test_questions(stable_key,skill_id,level,kind,prompt,options,correct_index,explanation,distractors,grader,status)
SELECT 'zs-js-unique-practice',id,'junior','practical',
  'Напиши функцию solution(items), которая возвращает новый массив без повторяющихся строк. Порядок первых появлений должен сохраниться.',
  '[]',0,'Set сохраняет порядок вставки. Можно создать Set из исходного массива и вернуть новый массив из его значений.','[]',
  '{"starter":"function solution(items) {\n  return [];\n}","cases":[{"args":[["x","x","y"]],"expected":["x","y"]},{"args":[[]],"expected":[]},{"args":[["foo","bar","foo","FOO","bar"]],"expected":["foo","bar","FOO"]}]}','published'
FROM skills WHERE slug='javascript';

INSERT INTO test_questions(stable_key,skill_id,level,kind,prompt,options,correct_index,explanation,distractors,grader,status)
SELECT 'zs-js-events-practice',id,'middle','practical',
  'Напиши функцию solution(events), которая возвращает максимальную ревизию для каждого ID. Результат — объект, ключи которого являются ID, а значения — числа.',
  '[]',0,'Обойди события по порядку. Для каждого ID сохраняй первое значение либо значение большей ревизии. Объект без прототипа или Map упрощает работу с произвольными ключами.','[]',
  '{"starter":"function solution(events) {\n  return {};\n}","cases":[{"args":[[{"id":"a","revision":4},{"id":"a","revision":2},{"id":"b","revision":3}]],"expected":{"a":4,"b":3}},{"args":[[]],"expected":{}},{"args":[[{"id":"a","revision":0},{"id":"a","revision":3}]],"expected":{"a":3}}]}','published'
FROM skills WHERE slug='javascript';
