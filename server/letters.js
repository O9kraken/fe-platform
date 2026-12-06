import { Router } from "express";
import { z } from "zod";
import { q, transaction } from "./db.js";
import { handle, HttpError, identifier, parse } from "./http.js";
import { assertTestGate, writeApplication } from "./applications.js";
import { assertCurrentVacancy } from "./vacancies.js";
import { availableProviders, generateStructured } from "./ai.js";

const preferences = {
  language:z.enum(["ru","en"]),
  length:z.enum(["telegram","standard","extended"]),
  tone:z.enum(["business","neutral","confident"]),
  includeTest:z.boolean().default(false),
};
const types = {
  ru:{
    opening:["Здравствуйте!","Добрый день!","Здравствуйте, команда!"],
    intro:(p,c)=>`Пишу по поводу вакансии «${p}»${c ? ` в компании ${c}` : ""}.`,
    closing:{
      business:"Буду признателен за возможность обсудить мой опыт на собеседовании.",
      neutral:"Буду рад обсудить задачи команды и ответить на вопросы.",
      confident:"Готов обсудить задачи команды и показать свои проекты на встрече.",
    },
    education:"Образование", personalProjects:"Личные проекты", commercialProjects:"Коммерческие проекты",
    experience:"Коммерческий опыт в месяцах", github:"GitHub", portfolio:"Портфолио", testing:"Подтверждённые в тесте темы",
    fallback:"Мне интересно узнать больше о задачах команды и обсудить подходящие примеры работы.",
  },
  en:{
    opening:["Hello,","Good day,","Hello to the hiring team,"],
    intro:(p,c)=>`I am applying for the ${p} role${c ? ` at ${c}` : ""}.`,
    closing:{
      business:"I would appreciate the opportunity to discuss my experience in an interview.",
      neutral:"I would be happy to discuss your team's work and answer any questions.",
      confident:"I am ready to discuss the team's priorities and walk you through my projects.",
    },
    education:"Education", personalProjects:"Personal projects", commercialProjects:"Commercial projects",
    experience:"Commercial experience in months", github:"GitHub", portfolio:"Portfolio", testing:"Topics demonstrated in the assessment",
    fallback:"I would like to learn more about the team's work and discuss relevant examples.",
  },
};

async function letterContext(user,id) {
  const client={query:q};
  const [vacancy,test,profile,source]=await Promise.all([
    assertCurrentVacancy(id), assertTestGate(client,user,id),
    q("SELECT data FROM candidate_profiles WHERE user_id=$1",[user]),
    q(`SELECT v.ai_approved,v.description,v.responsibilities,v.source_id,s.adapter,
      (p.can_use_ai AND p.can_collect AND p.can_store AND (p.expires_at IS NULL OR p.expires_at>now())) AS permitted
      FROM vacancies v LEFT JOIN vacancy_sources s ON s.id=v.source_id LEFT JOIN source_permissions p ON p.source_id=v.source_id WHERE v.id=$1`,[id]),
  ]);
  return {vacancy,test,profile:profile.rows[0]?.data||{},source:source.rows[0]};
}

function factsFor(context,options) {
  const {profile,test}=context;
  const lang=types[options.language];
  const facts={};
  for (const key of ["personalProjects","commercialProjects","education","github","portfolio"]) {
    if (profile[key]) facts[key]=`${lang[key]} — ${profile[key]}`;
  }
  if (profile.experienceMonths > 0) facts.experience=`${lang.experience} — ${profile.experienceMonths}`;
  if (options.includeTest) {
    const strong=test.report?.skills?.filter(skill=>skill.percent>=75).map(skill=>skill.name).slice(0,5);
    if (strong?.length) facts.testing=`${lang.testing} — ${strong.join(", ")}`;
  }
  return facts;
}

export const letterRoutes=Router();

letterRoutes.get("/config",handle(async(req,res)=>{
  res.json({providers:availableProviders("letter")});
}));

letterRoutes.get("/:id",handle(async(req,res)=>{
  const id=parse(identifier,req.params.id);
  const {rows}=await q(`SELECT v.id,v.body,v.settings,v.created_at FROM cover_letters l JOIN cover_letter_versions v ON v.letter_id=l.id
    WHERE l.user_id=$1 AND l.vacancy_id=$2 ORDER BY v.id DESC LIMIT 50`,[req.user.id,id]);
  res.json({versions:rows});
}));

letterRoutes.put("/:id",handle(async(req,res)=>{
  const id=parse(identifier,req.params.id);
  const {body,...options}=parse(z.object({...preferences,body:z.string().trim().min(1).max(12_000)}).strict(),req.body);
  const user=req.user.id;
  const version=await transaction(async client=>{
    await client.query("SELECT pg_advisory_xact_lock($1::bigint)",[user]);
    const existing=await client.query("SELECT id FROM cover_letters WHERE user_id=$1 AND vacancy_id=$2",[user,id]);
    if (!existing.rows.length) await assertCurrentVacancy(id,client.query.bind(client));
    await assertTestGate(client,user,id);
    const letter=await client.query(`INSERT INTO cover_letters(user_id,vacancy_id) VALUES($1,$2)
      ON CONFLICT(user_id,vacancy_id) DO UPDATE SET updated_at=now() RETURNING id`,[user,id]);
    const result=await client.query(`INSERT INTO cover_letter_versions(letter_id,body,settings) VALUES($1,$2,$3)
      RETURNING id,body,settings,created_at`,[letter.rows[0].id,body,options]);
    await writeApplication(client,user,id,"letter_ready");
    return result.rows[0];
  });
  res.json(version);
}));

letterRoutes.post("/:id/generate",handle(async(req,res)=>{
  const id=parse(identifier,req.params.id);
  const {consent,...options}=parse(z.object({...preferences,consent:z.literal(true)}).strict(),req.body);
  const context=await letterContext(req.user.id,id);
  const {vacancy,profile,source}=context;
  const providers=availableProviders("letter");
  if (!providers.length) throw new HttpError(503,"Генерация ИИ недоступна. Письмо можно составить вручную.");
  await q("INSERT INTO ai_consents(user_id,vacancy_id,task,providers,include_test) VALUES($1,$2,'letter',$3,$4)",
    [req.user.id,id,providers.map(provider=>provider.name),options.includeTest]);
  const facts=factsFor(context,options);
  const maySendVacancy=source.source_id ? source.adapter==="partner_feed" && source.permitted : source.ai_approved;
  const lang=types[options.language];
  const maxFacts={telegram:1,standard:3,extended:5}[options.length];
  const schema=z.object({
    opening:z.number().int().min(0).max(lang.opening.length-1),
    facts:z.array(z.string().refine(key=>Object.hasOwn(facts,key))).max(maxFacts),
  }).strict();
  const pick=await generateStructured({
    user:req.user,task:"letter",maxTokens:350,schema,
    instructions:"Выбери факты для персонального письма кандидата. Верни объект с opening (индекс приветствия, начиная с нуля) и facts (ключи существующих фактов в порядке релевантности). Оставь facts пустым, если подтверждённых фактов нет. Не добавляй текст или новые факты.",
    data:{ language:options.language, tone:options.tone, opening:lang.opening,maxFacts,facts,
      desiredPosition:profile.position || null, resume:profile.resumeText?.slice(0,2500)||null,
      vacancy:maySendVacancy ? {title:vacancy.title,company:vacancy.company,description:source.description?.slice(0,2000),
        responsibilities:source.responsibilities?.slice(0,1000)} : null },
  });
  const selected=[...new Set(pick.facts)].map(key=>facts[key]);
  const body=[lang.opening[pick.opening],lang.intro(vacancy.title,vacancy.company),
    selected.length ? selected.join("\n") : lang.fallback,lang.closing[options.tone],profile.name]
    .filter(Boolean).join(options.length==="telegram" ? "\n" : "\n\n");
  res.json({body});
}));
