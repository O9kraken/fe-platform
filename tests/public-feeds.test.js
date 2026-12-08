import assert from "node:assert/strict";
import test from "node:test";
import { jobicyAdapter, normalizeJobicy } from "../server/sources/jobicy.js";
import { normalizeRemoteOk } from "../server/sources/remoteok.js";
import { normalizeTrudvsem } from "../server/sources/trudvsem.js";
import { parseFeed } from "../server/sources/normalize.js";

test("Jobicy сохраняет ссылку, настоящую дату, период и валидную зарплату, исключая просроченные вакансии",()=>{
  const now=new Date("2026-12-08T12:00:00Z");
  const listing={id:1001,url:"https://jobicy.com/jobs/1001-example",jobTitle:"Backend Engineer",
    companyName:"Example",jobGeo:"Europe",jobLevelSlugs:["midweight"],pubDate:"2026-12-07T17:00:00+02:00",
    expiryDate:"2027-01-03T00:00:00Z",salaryMin:60_000,salaryMax:75_000,salaryCurrency:"EUR",salaryPeriod:"yearly"};
  const {items}=parseFeed(normalizeJobicy({success:true,jobs:[listing,{...listing,id:1002,expiryDate:"2026-12-08T11:00:00Z"}]},now));
  assert.equal(items.length,1);
  assert.equal(items[0].id,"1001");
  assert.equal(items[0].vacancy.applyUrl,listing.url);
  assert.equal(items[0].vacancy.publishedAt,"2026-12-07T15:00:00.000Z");
  assert.equal(items[0].vacancy.seniority,"middle");
  assert.equal(items[0].vacancy.salaryPeriod,"annual");
  assert.equal(items[0].vacancy.salaryMax,75_000);
  assert.throws(()=>normalizeJobicy({success:false,jobs:[]},now),/jobicy_response/);
});

test("Jobicy различает действующие, закрытые и неподтверждённые вакансии",async()=>{
  const adapter=jobicyAdapter(async url=>{
    assert.equal(url.origin,"https://jobicy.com");
    assert.equal(url.pathname,"/api/jobs/status");
    assert.equal(url.searchParams.get("ids"),"10,11,12");
    return {success:true,jobs:[{id:10,status:"active"},{id:11,status:"closed"},{id:12,status:"unknown"}]};
  });
  assert.deepEqual(await adapter.checkMissing(["10","11","12"]),{active:["10"],closed:["11"]});
});

test("Remote OK сохраняет атрибуцию и пропускает нерелевантные позиции и посторонние ссылки",()=>{
  const listing={id:"1202",url:"https://remoteOK.com/remote-jobs/remote-example-1202",position:"Senior Front End Developer",
    company:"Example",tags:["senior"],date:"2026-12-05T12:00:00Z",salary_max:80_000};
  const {items}=parseFeed(normalizeRemoteOk([{legal:"Remote OK"},listing,{...listing,id:"1203",url:"https://example.com/remote-jobs/1203"},
    {...listing,id:"1204",position:"Support agent"}],new Date("2026-12-08T12:00:00Z")));
  assert.equal(items.length,1);
  assert.equal(items[0].vacancy.direction,"frontend");
  assert.equal(items[0].vacancy.seniority,"senior");
  assert.equal(items[0].vacancy.originalUrl,"https://remoteok.com/remote-jobs/remote-example-1202");
  assert.equal(items[0].vacancy.applyUrl,items[0].vacancy.originalUrl);
  assert.equal(items[0].vacancy.salaryMax,undefined);
});

test("Работа России сохраняет регион, опыт и сумму без контактных данных и выдуманного периода оплаты",()=>{
  const id="ea336d98-02fe-4fdc-b988-1f457585332a";
  const vacancy={id,source:"Вакансия работодателя","job-name":"Фронтенд-разработчик",region:{name:"Город Москва"},
    company:{name:"Example"},"creation-date":"2026-10-10",date_modify:"2026-12-01T10:00:00+0300",
    vac_url:`https://trudvsem.ru/vacancy/card/12345/${id}`,currency:"«руб.»",salary_min:"150000",salary_max:0,
    requirement:{experience:2},workPlaceType:{workPlaceQuota:true},schedule:"Полный рабочий день",contact_person:"Личный контакт"};
  const {items}=parseFeed(normalizeTrudvsem([{status:200,results:{vacancies:[{vacancy},
    {vacancy:{...vacancy,date_modify:"2026-10-12T10:00:00+0300"}},{vacancy:{...vacancy,"job-name":"Fullstack-аналитик"}}]}}],
  new Date("2026-12-08T12:00:00Z")));
  assert.equal(items.length,1);
  const data=items[0].vacancy;
  assert.equal(data.market,"ru");
  assert.equal(data.direction,"frontend");
  assert.equal(data.location,"Город Москва");
  assert.equal(data.experienceMonths,24);
  assert.equal(data.salaryMin,150000);
  assert.equal(data.salaryPeriod,null);
  assert.equal(data.currency,"RUB");
  assert.equal(data.workFormat,null);
  assert.equal(data.contact,null);
  assert.equal(data.originalUrl,vacancy.vac_url);
});
