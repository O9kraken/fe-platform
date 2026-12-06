import assert from "node:assert/strict";
import test from "node:test";
import { scoreAttempt } from "../server/scoring.js";
import { gradeCode } from "../server/grade-code.js";
import { telegramIdentity } from "../server/sources/adapters.js";
import { parseTelegramVacancy } from "../server/sources/normalize.js";

test("оценка навыков применяет вес требований и показывает пропуски",()=>{
  const requirements=[{slug:"js",name:"JS",required:true},{slug:"css",name:"CSS",required:false},{slug:"sql",name:"SQL",required:true}];
  const questions=requirements.slice(0,2).map((skill,i)=>({id:String(i),skill:skill.slug,skillName:skill.name,correct:1,
    options:["нет","да"],explanation:"пояснение",distractors:["ошибка","верно"]}));
  const result=scoreAttempt({requirements,questions},[{question_id:"0",option_index:1},{question_id:"1",option_index:0}]);
  assert.equal(result.score,66.67);
  assert.equal(result.checked,2);
  assert.equal(result.skills[2].percent,null);
});

test("серверная практика проверяет результат изолированного JS",async()=>{
  const cases=[{args:[2],expected:4},{args:[5],expected:10}];
  assert.deepEqual(await gradeCode("function solution(n) { return n*2; }",cases),{passed:2,total:2});
  assert.deepEqual(await gradeCode("function solution(){ return typeof process; }",[{args:[],expected:"undefined"}]),{passed:1,total:1});
  assert.deepEqual(await gradeCode("function solution(){ return false; }",cases),{passed:0,total:2});
});

test("Telegram принимает канонические имена и сохраняет только найденные поля",()=>{
  assert.equal(telegramIdentity("@JScript_jobs").key,telegramIdentity("https://t.me/jscript_jobs").key);
  assert.equal(telegramIdentity("-1000012345").chatId,"-1000012345");
  assert.throws(()=>telegramIdentity("https://example.test/other"));
  const vacancy=parseTelegramVacancy({category:"vacancies"},{text:"Вакансия: Frontend Developer\nКомпания: Example\nФормат: офис",
    date:"2026-01-03T10:00:00Z",permalink:"https://t.me/example/1"});
  assert.equal(vacancy.status,"active");
  assert.equal(vacancy.workFormat,"office");
  assert.equal(vacancy.salaryMin,null);
  const salary=parseTelegramVacancy({category:"vacancies"},{text:"Вакансия: Middle Frontend Developer\nЗарплата: 150–200 тыс ₽",
    date:"2026-01-03T10:00:00Z",permalink:"https://t.me/example/1"});
  assert.equal(salary.salaryMin,150000);
  assert.equal(salary.salaryMax,200000);
  assert.equal(salary.seniority,"middle");
});
