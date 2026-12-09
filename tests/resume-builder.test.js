import assert from "node:assert/strict";
import test from "node:test";
import { formatResume } from "../public/js/resume-builder.js";

test("конструктор использует только введённые данные и выбранные учебные проекты",()=>{
  const profile={name:"Анна",position:"Frontend-разработчик",level:"junior",workFormat:"remote",
    experienceMonths:0,education:"Курс веб-разработки",personalProjects:"Калькулятор",
    salary:100000,currency:"RUB",github:"https://github.com/example",portfolio:"https://user:pass@example.org",
    resumeText:"Сохранённый отдельно текст",skills:["javascript"],results:{average:98}};
  const result=formatResume(profile,{contact:"anna@example.test",skills:["JavaScript","JavaScript","  "],projects:[
    {title:"Учебная визитка",stack:"HTML",url:"https://example.test/first-site"},
    {title:"Неверная ссылка",url:"javascript:alert(1)"},
  ]});
  assert.match(result,/Анна\nFrontend-разработчик\nJunior/);
  assert.match(result,/anna@example\.test/);
  assert.match(result,/Навыки\nJavaScript\n\n/);
  assert.match(result,/Учебные проекты\nУчебная визитка · HTML\nhttps:\/\/example\.test\/first-site/);
  assert.doesNotMatch(result,/Зарплатные|Коммерческий опыт|Сохранённый отдельно текст|Портфолио:|Неверная ссылка|98%/);
});

test("зарплата включается явно при указанной валюте, пустой профиль остаётся пустым",()=>{
  assert.match(formatResume({salary:105000,currency:"RUB"},{includeSalary:true}),/Зарплатные ожидания: 105\s000 RUB/);
  assert.equal(formatResume({salary:105000},{includeSalary:true}),"");
  assert.equal(formatResume({}),"");
});
