import { randomInt } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { q, transaction } from "./db.js";
import { handle, HttpError, identifier, parse } from "./http.js";
import { assertCurrentVacancy } from "./vacancies.js";
import { writeApplication } from "./applications.js";
import { scoreAttempt } from "./scoring.js";
import { gradeCode } from "./grade-code.js";

const levels = ["junior","middle","senior"];
const fallback = {
  frontend:["html","css","javascript","typescript","react","web-accessibility","testing"],
  backend:["javascript","nodejs","http","sql","postgresql","express","web-security"],
  fullstack:["html","javascript","react","nextjs","http","sql","nodejs","system-design"],
};
const juniorSkills = {
  frontend:["git",...fallback.frontend,"nextjs","http","rest","web-performance"],
  backend:["git",...fallback.backend,"typescript","rest","testing","docker"],
  fullstack:["git","css","typescript",...fallback.fullstack,"rest","postgresql","web-security","testing","docker"],
};

function randomOrder(length) {
  const order = Array.from({length},(_,i)=>i);
  for (let i=order.length-1;i>0;i--) {
    const j=randomInt(i+1);
    [order[i],order[j]]=[order[j],order[i]];
  }
  return order;
}

function publishedQuestions(client, questionLevels, slugs, limit=null) {
  return client.query(`
    SELECT q.id,q.prompt,q.kind,q.options,q.correct_index,q.explanation,q.distractors,q.grader,k.slug,k.name,q.level
    FROM test_questions q JOIN skills k ON k.id=q.skill_id
    WHERE q.status='published' AND q.level=ANY($1) AND k.slug=ANY($2)
    ORDER BY array_position($1::text[],q.level),(q.grader IS NOT NULL) DESC,random()
    LIMIT $3
  `,[questionLevels,slugs,limit]);
}

function snapshotQuestions(selected) {
  if (!selected.length) throw new HttpError(409,"Подходящих проверенных вопросов пока нет.");
  return selected.map(item => {
    const order=randomOrder(item.options.length);
    return { id:item.id,prompt:item.prompt,kind:item.kind,skill:item.slug,skillName:item.name,
      options:order.map(i=>item.options[i]), correct:order.indexOf(item.correct_index),
      explanation:item.explanation, distractors:order.map(i=>item.distractors[i]), grader:item.grader };
  });
}

async function buildSnapshot(client, vacancy) {
  const level = vacancy.seniority || "junior";
  const { rows: requirements } = await client.query(`
    SELECT k.slug,k.name,vs.required FROM vacancy_skills vs JOIN skills k ON k.id=vs.skill_id
    WHERE vs.vacancy_id=$1 ORDER BY vs.required DESC,k.slug
  `,[vacancy.id]);
  const levelIndex=levels.indexOf(level);
  const maxQuestions=[8,12,16][levelIndex];
  const questionLevels = levels.slice(0,levelIndex+1).reverse();
  const query = slugs => publishedQuestions(client,questionLevels,slugs);
  const target = requirements.map(skill=>skill.slug);
  let {rows:candidates} = await query(target);
  const diagnostic = !candidates.length;
  if (diagnostic) candidates = (await query(fallback[vacancy.direction] || fallback.fullstack)).rows;
  const skillOrder = diagnostic ? [...new Set(candidates.map(question=>question.slug))] : target;
  const selected = [];
  for (let round=0;round<3 && selected.length<maxQuestions;round++) {
    for (const skill of skillOrder) {
      const option = candidates.filter(question=>question.slug===skill)[round];
      if (option) selected.push(option);
      if (selected.length >= maxQuestions) break;
    }
  }
  return { requirements, questions:snapshotQuestions(selected), diagnostic, level };
}

async function loadAttempt(client,user,id,lock = false) {
  const {rows} = await client.query(`
    SELECT a.id,a.vacancy_id,a.practice_skill_id,k.slug AS practice_skill,k.name AS practice_name,
      a.started_at,a.completed_at,a.score,a.report,t.snapshot
    FROM test_attempts a JOIN vacancy_tests t ON t.id=a.test_id
    LEFT JOIN skills k ON k.id=a.practice_skill_id
    WHERE a.id=$1 AND a.user_id=$2
    ${lock ? "FOR UPDATE OF a" : ""}
  `,[id,user]);
  if (!rows.length) throw new HttpError(404,"Попытка не найдена.");
  return rows[0];
}

async function attemptResponse(client, attempt) {
  const {rows:answers} = await client.query("SELECT question_id,option_index,code FROM test_answers WHERE attempt_id=$1",[attempt.id]);
  const {snapshot,practice_skill_id,...data}=attempt;
  const questions=snapshot.questions.map(({id,prompt,kind,skill,skillName,options,grader})=>({id,prompt,kind,skill,skillName,options,
    starter:grader?.starter||null}));
  return {...data,questions,answers,diagnostic:snapshot.diagnostic,level:snapshot.level};
}

async function insertAttempt(client,user,snapshot,{vacancyId=null,practiceSkillId=null}) {
  const { rows:[definition] } = await client.query(`INSERT INTO vacancy_tests(vacancy_id,practice_skill_id,level,snapshot)
    VALUES($1,$2,$3,$4) RETURNING id`,[vacancyId,practiceSkillId,snapshot.level,snapshot]);
  const { rows:[attempt] } = await client.query(`INSERT INTO test_attempts(user_id,vacancy_id,practice_skill_id,test_id)
    VALUES($1,$2,$3,$4) RETURNING id`,[user,vacancyId,practiceSkillId,definition.id]);
  return attempt.id;
}

async function recommendations(client,report) {
  const gaps=[...report.skills,...report.diagnostic].filter(skill=>skill.percent === null || skill.percent<75)
    .sort((a,b)=>Number(Boolean(b.required))-Number(Boolean(a.required)) || (a.percent??0)-(b.percent??0));
  const {rows}=await client.query(`SELECT k.slug,ls.lesson_id,ls.exercise_id FROM lesson_skills ls
    JOIN skills k ON k.id=ls.skill_id WHERE k.slug=ANY($1) ORDER BY ls.position,ls.lesson_id,ls.exercise_id`,
  [[...new Set(gaps.map(skill=>skill.slug))]]);
  return gaps.map(({slug,name,percent})=>({slug,name,percent,materials:rows.filter(row=>row.slug===slug).slice(0,4)
    .map(row=>({lessonId:row.lesson_id,exerciseId:row.exercise_id||null}))}));
}

export const assessmentRoutes=Router();

const skillSlug=z.string().regex(/^[a-z][a-z0-9-]{0,47}$/);
assessmentRoutes.get("/competencies",handle(async(req,res)=>{
  const direction = parse(z.enum(["frontend","backend","fullstack"]),req.query.direction);
  const [catalog,results,pending] = await Promise.all([
    q(`SELECT k.slug,k.name,ls.lesson_id,ls.exercise_id,
      ARRAY(SELECT DISTINCT t.level FROM test_questions t WHERE t.skill_id=k.id AND t.status='published') AS practice_levels
      FROM skills k LEFT JOIN lesson_skills ls ON ls.skill_id=k.id
      ORDER BY k.name,ls.position,ls.lesson_id,ls.exercise_id`),
    q(`SELECT DISTINCT ON (skill->>'slug') skill, a.id, a.completed_at, t.level, a.practice_skill_id IS NOT NULL AS practice
      FROM test_attempts a JOIN vacancy_tests t ON t.id=a.test_id
      CROSS JOIN LATERAL jsonb_array_elements(COALESCE(a.report->'skills','[]'::jsonb) || COALESCE(a.report->'diagnostic','[]'::jsonb)) AS skill
      WHERE a.user_id=$1 AND a.completed_at IS NOT NULL AND skill->>'percent' IS NOT NULL
      ORDER BY skill->>'slug',a.completed_at DESC,a.id DESC`,[req.user.id]),
    q(`SELECT k.slug,a.id,t.level FROM test_attempts a JOIN vacancy_tests t ON t.id=a.test_id
      JOIN skills k ON k.id=a.practice_skill_id
      WHERE a.user_id=$1 AND a.completed_at IS NULL`,[req.user.id]),
  ]);
  const graded = new Map(results.rows.map(row=>[row.skill.slug,{
    attemptId:row.id, percent:row.skill.percent, attempted:row.skill.attempted ?? null,
    completedAt:row.completed_at, level:row.level, practice:row.practice,
  }]));
  const incomplete = new Map(pending.rows.map(({slug,id,level})=>[slug,{id,level}]));
  const skills = new Map();
  for(const row of catalog.rows){
    if(!skills.has(row.slug)) skills.set(row.slug,{
      slug:row.slug, name:row.name, hasQuestions:Boolean(row.practice_levels.length),
      practiceLevels:levels.filter(level=>row.practice_levels.includes(level)), pendingPractice:incomplete.get(row.slug) || null,
      result:graded.get(row.slug) || null, materials:[],
    });
    if(row.lesson_id) skills.get(row.slug).materials.push({lessonId:row.lesson_id,exerciseId:row.exercise_id || null});
  }
  res.json({core:juniorSkills[direction],skills:[...skills.values()]});
}));

assessmentRoutes.post("/practice/:skill",handle(async(req,res)=>{
  const slug=parse(skillSlug,req.params.skill);
  const {level}=parse(z.object({level:z.enum(levels).default("junior")}).strict(),req.body);
  const user=req.user.id;
  const result=await transaction(async client=>{
    await client.query("SELECT pg_advisory_xact_lock($1::bigint)",[user]);
    const {rows:[skill]}=await client.query("SELECT id,slug,name FROM skills WHERE slug=$1",[slug]);
    if(!skill) throw new HttpError(404,"Навык не найден.");
    const {rows:[existing]}=await client.query(`SELECT id FROM test_attempts
      WHERE user_id=$1 AND practice_skill_id=$2 AND completed_at IS NULL`,[user,skill.id]);
    if(existing) return attemptResponse(client,await loadAttempt(client,user,existing.id));
    const {rows}=await publishedQuestions(client,[level],[slug],6);
    const snapshot={level,diagnostic:false,requirements:[{slug,name:skill.name,required:true}],questions:snapshotQuestions(rows)};
    const attemptId=await insertAttempt(client,user,snapshot,{practiceSkillId:skill.id});
    return attemptResponse(client,await loadAttempt(client,user,attemptId));
  });
  res.json(result);
}));

assessmentRoutes.get("/materials/:skill",handle(async(req,res)=>{
  const skill=parse(skillSlug,req.params.skill);
  const {rows}=await q(`SELECT m.id,m.title,m.body,m.published_at FROM learning_materials m JOIN skills k ON k.id=m.skill_id
    WHERE k.slug=$1 AND m.archived_at IS NULL ORDER BY m.id DESC LIMIT 10`,[skill]);
  res.json(rows);
}));

assessmentRoutes.post("/materials/:skill/request",handle(async(req,res)=>{
  const skill=parse(skillSlug,req.params.skill);
  await q(`INSERT INTO learning_requests(user_id,skill_id) SELECT $1,id FROM skills WHERE slug=$2 ON CONFLICT DO NOTHING`,[req.user.id,skill]);
  res.status(202).json({queued:true});
}));

assessmentRoutes.post("/vacancies/:id",handle(async (req,res)=>{
  const id=parse(identifier,req.params.id);
  const user=req.user.id;
  const result=await transaction(async client=>{
    await client.query("SELECT pg_advisory_xact_lock($1::bigint)",[user]);
    const existing=await client.query("SELECT id FROM test_attempts WHERE user_id=$1 AND vacancy_id=$2 AND completed_at IS NULL",[user,id]);
    if (existing.rows.length) return attemptResponse(client,await loadAttempt(client,user,existing.rows[0].id));
    const vacancy=await assertCurrentVacancy(id,client.query.bind(client));
    const snapshot=await buildSnapshot(client,vacancy);
    const attemptId=await insertAttempt(client,user,snapshot,{vacancyId:id});
    await writeApplication(client,user,id,"test_started");
    return attemptResponse(client,await loadAttempt(client,user,attemptId));
  });
  res.json(result);
}));

assessmentRoutes.get("/vacancies/:id",handle(async(req,res)=>{
  const id=parse(identifier,req.params.id);
  const {rows}=await q(`SELECT id,started_at,completed_at,score,report->>'diagnosticScore' AS diagnostic_score
    FROM test_attempts WHERE user_id=$1 AND vacancy_id=$2 ORDER BY id DESC LIMIT 25`,[req.user.id,id]);
  res.json(rows);
}));

assessmentRoutes.get("/attempts/:id",handle(async(req,res)=>{
  const id=parse(identifier,req.params.id);
  const client={query:q};
  res.json(await attemptResponse(client,await loadAttempt(client,req.user.id,id)));
}));

assessmentRoutes.put("/attempts/:id/answers",handle(async(req,res)=>{
  const id=parse(identifier,req.params.id);
  const {questionId,option,code}=parse(z.object({
    questionId:identifier,option:z.number().int().min(0).max(10).optional(),code:z.string().trim().min(1).max(6000).optional(),
  }).strict().refine(value=>(value.option!==undefined)!==(value.code!==undefined)),req.body);
  await transaction(async client=>{
    const attempt=await loadAttempt(client,req.user.id,id,true);
    if (attempt.completed_at) throw new HttpError(409,"Тест уже завершён.");
    const question=attempt.snapshot.questions.find(item=>item.id===questionId);
    if (!question || Boolean(question.grader)!==Boolean(code) ||
      (!question.grader && option>=question.options.length)) throw new HttpError(400,"Неверный вопрос или вариант ответа.");
    await client.query(`INSERT INTO test_answers(attempt_id,question_id,option_index,code) VALUES($1,$2,$3,$4)
      ON CONFLICT(attempt_id,question_id) DO UPDATE SET option_index=excluded.option_index,code=excluded.code,updated_at=now()`,[id,questionId,option,code]);
  });
  res.json({ok:true});
}));

assessmentRoutes.post("/attempts/:id/finish",handle(async(req,res)=>{
  const id=parse(identifier,req.params.id);
  const user=req.user.id;
  const result=await transaction(async client=>{
    await client.query("SELECT pg_advisory_xact_lock($1::bigint)",[user]);
    const attempt=await loadAttempt(client,user,id,true);
    if (attempt.completed_at) return attempt.report;
    const {rows:answers}=await client.query("SELECT question_id,option_index,code FROM test_answers WHERE attempt_id=$1",[id]);
    if (answers.length!==attempt.snapshot.questions.length) throw new HttpError(409,"Ответьте на оставшиеся вопросы перед завершением.");
    for (const question of attempt.snapshot.questions.filter(item=>item.grader)) {
      const answer=answers.find(item=>item.question_id===question.id);
      answer.graded=await gradeCode(answer.code,question.grader.cases);
    }
    const report=scoreAttempt(attempt.snapshot,answers);
    report.recommendations=await recommendations(client,report);
    const practice=attempt.practice_skill_id !== null;
    const scope=practice ? "a.practice_skill_id=$2 AND t.level=$3" : "a.vacancy_id=$2";
    const history=practice ? [user,attempt.practice_skill_id,attempt.snapshot.level] : [user,attempt.vacancy_id];
    const prior=await client.query(`SELECT a.report,t.level FROM test_attempts a JOIN vacancy_tests t ON t.id=a.test_id
      WHERE a.user_id=$1 AND ${scope} AND a.completed_at IS NOT NULL ORDER BY a.completed_at DESC,a.id DESC LIMIT 1`,history);
    if (prior.rows[0]?.level===attempt.snapshot.level) {
      const previous=new Map((prior.rows[0].report?.skills||[]).map(skill=>[skill.slug,skill.percent]));
      report.comparison=report.skills.filter(skill=>skill.percent!=null && previous.get(skill.slug)!=null)
        .map(skill=>({name:skill.name,before:previous.get(skill.slug),after:skill.percent}));
    }
    await client.query("UPDATE test_attempts SET completed_at=now(),score=$2,report=$3 WHERE id=$1",[id,report.score,report]);
    if(!practice) await writeApplication(client,user,attempt.vacancy_id,"test_passed");
    return report;
  });
  res.json(result);
}));
