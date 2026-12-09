import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { q, transaction } from "./db.js";
import { handle, HttpError, httpsUrl, identifier, parse, textField } from "./http.js";
import { generateStructured } from "./ai.js";
import { audit } from "./sources/routes.js";
import { availableData, currentVacancy } from "./vacancies.js";

const question = z.object({
  skill:z.string().regex(/^[a-z][a-z0-9-]{0,47}$/),level:z.enum(["junior","middle","senior"]),
  kind:z.enum(["theory","choice","code","debug","prediction","practical","architecture"]),
  prompt:textField(3000),options:z.array(textField(1400)).min(2).max(6),correct:z.number().int().min(0).max(5),
  explanation:textField(2500),distractors:z.array(textField(1400)).min(2).max(6),
  reference:z.string().max(800).refine(value=>Boolean(httpsUrl(value))).nullish(),
  status:z.enum(["draft","published","archived"]).default("draft"),
}).strict().refine(value=>value.correct<value.options.length && value.distractors.length===value.options.length);

export const careerAdminRoutes=Router();

careerAdminRoutes.get("/settings",handle(async(req,res)=>{
  const {rows}=await q("SELECT passing_score,sync_hours_utc,ai_request_limit,ai_token_limit FROM platform_settings");
  res.json(rows[0]);
}));

careerAdminRoutes.put("/settings",handle(async(req,res)=>{
  const p=parse(z.object({
    passingScore:z.number().int().min(0).max(100).nullable(),
    syncHoursUtc:z.array(z.number().int().min(0).max(23)).min(1).max(6)
      .refine(hours=>new Set(hours).size===hours.length),
  }).strict(),req.body);
  await transaction(async client=>{
    await client.query("UPDATE platform_settings SET passing_score=$1,sync_hours_utc=$2",[p.passingScore,p.syncHoursUtc.toSorted((a,b)=>a-b)]);
    await audit(client,req.user.id,"settings","global","update");
  });
  res.json({ok:true});
}));

careerAdminRoutes.patch("/settings/ai",handle(async(req,res)=>{
  const {requestLimit,tokenLimit}=parse(z.object({
    requestLimit:z.number().int().min(1).max(10000).nullable(),
    tokenLimit:z.number().int().min(1000).max(10000000).nullable(),
  }).strict(),req.body);
  await transaction(async client=>{
    await client.query("UPDATE platform_settings SET ai_request_limit=$1,ai_token_limit=$2",[requestLimit,tokenLimit]);
    await audit(client,req.user.id,"settings","ai","update");
  });
  res.json({ok:true});
}));

careerAdminRoutes.get("/questions",handle(async(req,res)=>{
  const after=req.query.after ? parse(identifier,req.query.after) : null;
  const {rows}=await q(`SELECT t.*,s.slug AS skill FROM test_questions t JOIN skills s ON s.id=t.skill_id
    WHERE ($1::bigint IS NULL OR t.id<$1) ORDER BY t.id DESC LIMIT 51`,[after]);
  res.json({items:rows.slice(0,50),next:rows.length>50 ? rows[49].id : null});
}));

async function saveQuestion(client,data,actor,previousId) {
  let key=randomUUID();
  let version=1;
  if (previousId) {
    const result=await client.query("SELECT stable_key,version FROM test_questions WHERE id=$1 FOR UPDATE",[previousId]);
    if (!result.rows.length) throw new HttpError(404,"Вопрос не найден.");
    ({stable_key:key,version}=result.rows[0]);
    const latest=await client.query("SELECT max(version) AS version FROM test_questions WHERE stable_key=$1",[key]);
    if (version!==latest.rows[0].version) throw new HttpError(409,"Этот вопрос уже обновлён. Откройте свежую версию.");
    if (data.status==="published") await client.query("UPDATE test_questions SET status='archived' WHERE stable_key=$1 AND status='published'",[key]);
    if (data.status==="archived") {
      await client.query("UPDATE test_questions SET status='archived' WHERE id=$1",[previousId]);
      await audit(client,actor,"question",previousId,"archive");
      return previousId;
    }
    version++;
  }
  const result=await client.query(`
    INSERT INTO test_questions(stable_key,version,skill_id,level,kind,prompt,options,correct_index,explanation,distractors,reference_url,status)
    SELECT $1,$2,s.id,$4,$5,$6,$7,$8,$9,$10,$11,$12 FROM skills s WHERE s.slug=$3 RETURNING id
  `,[key,version,data.skill,data.level,data.kind,data.prompt,JSON.stringify(data.options),data.correct,data.explanation,
    JSON.stringify(data.distractors),data.reference,data.status]);
  if (!result.rows.length) throw new HttpError(400,"Навык не найден.");
  const id=result.rows[0].id;
  await audit(client,actor,"question",id,data.status);
  return id;
}

careerAdminRoutes.post("/questions",handle(async(req,res)=>{
  const data=parse(question,req.body);
  const id=await transaction(client=>saveQuestion(client,data,req.user.id));
  res.status(201).json({id});
}));

careerAdminRoutes.put("/questions/:id",handle(async(req,res)=>{
  const previous=parse(identifier,req.params.id);
  const data=parse(question,req.body);
  const id=await transaction(client=>saveQuestion(client,data,req.user.id,previous));
  res.json({id});
}));

const draft=z.object({
  skill:z.string().regex(/^[a-z][a-z0-9-]{0,47}$/),level:z.enum(["junior","middle","senior"]),
  kind:z.enum(["questions","practice","analysis","material","plan"]),
}).strict();
const draftLimits=z.object({title:textField(160),body:textField(9000),reviewChecks:z.array(textField(300)).max(8)}).strict();

careerAdminRoutes.post("/drafts",handle(async(req,res)=>{
  const input=parse(draft,req.body);
  const {rows}=await q("SELECT id,name FROM skills WHERE slug=$1",[input.skill]);
  if (!rows.length) throw new HttpError(404,"Навык не найден.");
  const skill=rows[0];
  const cached=await q(`SELECT d.id,d.data FROM ai_drafts d WHERE d.skill_id=$1 AND d.kind=$2
    AND d.data->>'level'=$3 AND d.status='draft' AND d.created_at>now()-interval '7 days' ORDER BY id DESC LIMIT 1`,
  [skill.id,input.kind,input.level]);
  if (cached.rows.length) return res.json(cached.rows[0]);
  const data=await generateStructured({
    user:req.user,task:input.kind,schema:draftLimits,
    instructions:"Составь оригинальный учебный черновик по указанному навыку. Не имитируй сторонние материалы, не публикуй персональные сведения. Верни объект с title, body и массивом reviewChecks. Отметь места, где редактору нужно проверить техническую точность.",
    data:{skill:skill.name,kind:input.kind,level:input.level},
  });
  const result=await transaction(async client=>{
    const out=await client.query("INSERT INTO ai_drafts(skill_id,kind,data,created_by) VALUES($1,$2,$3,$4) RETURNING id,data",
      [skill.id,input.kind,{...data,level:input.level},req.user.id]);
    await audit(client,req.user.id,"ai_draft",out.rows[0].id,"create");
    return out.rows[0];
  });
  res.status(201).json(result);
}));

careerAdminRoutes.get("/drafts",handle(async(req,res)=>{
  const {rows}=await q(`SELECT d.id,d.kind,d.status,d.data,d.created_at,s.slug AS skill FROM ai_drafts d
    LEFT JOIN skills s ON s.id=d.skill_id ORDER BY id DESC LIMIT 50`);
  res.json(rows);
}));

careerAdminRoutes.patch("/drafts/:id",handle(async(req,res)=>{
  const id=parse(identifier,req.params.id);
  const {status}=parse(z.object({status:z.enum(["draft","reviewed","archived"])}).strict(),req.body);
  await transaction(async client=>{
    const result=await client.query("UPDATE ai_drafts SET status=$2 WHERE id=$1",[id,status]);
    if (!result.rowCount) throw new HttpError(404,"Черновик не найден.");
    await audit(client,req.user.id,"ai_draft",id,status);
  });
  res.json({ok:true});
}));

careerAdminRoutes.get("/learning-requests",handle(async(req,res)=>{
  const {rows}=await q(`SELECT k.slug,k.name,count(*)::int AS requests FROM learning_requests r JOIN skills k ON k.id=r.skill_id
    GROUP BY k.id ORDER BY requests DESC,k.name LIMIT 50`);
  res.json(rows);
}));

careerAdminRoutes.put("/drafts/:id/material",handle(async(req,res)=>{
  const id=parse(identifier,req.params.id);
  const {title,body}=parse(z.object({title:textField(160),body:textField(9000)}).strict(),req.body);
  const result=await transaction(async client=>{
    const saved=await client.query(`
      INSERT INTO learning_materials(draft_id,skill_id,title,body,editor_id)
      SELECT id,skill_id,$2,$3,$4 FROM ai_drafts WHERE id=$1 AND status='reviewed'
      AND kind IN ('material','practice','plan') AND skill_id IS NOT NULL
      ON CONFLICT(draft_id) DO UPDATE SET title=excluded.title,body=excluded.body,editor_id=excluded.editor_id,
        published_at=now(),archived_at=NULL
      RETURNING id
    `,[id,title,body,req.user.id]);
    if (!saved.rows.length) throw new HttpError(409,"Сначала отметьте учебный черновик проверенным.");
    await audit(client,req.user.id,"learning_material",saved.rows[0].id,"publish");
    return saved.rows[0];
  });
  res.json(result);
}));

careerAdminRoutes.get("/runs",handle(async(req,res)=>{
  const after=req.query.after ? parse(identifier,req.query.after) : null;
  const {rows}=await q(`SELECT r.*,s.name AS source FROM sync_runs r LEFT JOIN vacancy_sources s ON s.id=r.source_id
    WHERE ($1::bigint IS NULL OR r.id<$1) ORDER BY r.id DESC LIMIT 51`,[after]);
  res.json({items:rows.slice(0,50),next:rows.length>50 ? rows[49].id : null});
}));

careerAdminRoutes.get("/audit",handle(async(req,res)=>{
  const after=req.query.after ? parse(identifier,req.query.after) : null;
  const {rows}=await q(`SELECT e.*,u.username FROM admin_events e LEFT JOIN users u ON u.id=e.user_id
    WHERE ($1::bigint IS NULL OR e.id<$1) ORDER BY e.id DESC LIMIT 51`,[after]);
  res.json({items:rows.slice(0,50),next:rows.length>50 ? rows[49].id : null});
}));

export const careerStatsRoutes=Router();

careerStatsRoutes.get("/",handle(async(req,res)=>{
  const id=req.user.id;
  const [counts,history,skills,demand]=await Promise.all([
    q(`SELECT
      (SELECT count(*)::int FROM test_attempts WHERE user_id=$1 AND completed_at IS NOT NULL) AS tests,
      (SELECT round(avg(score),2) FROM test_attempts WHERE user_id=$1 AND completed_at IS NOT NULL) AS average,
      (SELECT count(*)::int FROM saved_vacancies WHERE user_id=$1) AS saved,
      (SELECT count(*)::int FROM cover_letters WHERE user_id=$1) AS letters,
      (SELECT count(DISTINCT vacancy_id)::int FROM application_events WHERE user_id=$1 AND status='applied') AS applications,
      (SELECT count(DISTINCT vacancy_id)::int FROM application_events WHERE user_id=$1 AND status='invited') AS interviews`,[id]),
    q(`SELECT a.id,a.vacancy_id,a.score,a.completed_at,
      CASE WHEN a.practice_skill_id IS NOT NULL THEN 'Тренировка · ' || k.name
        WHEN ${availableData} THEN v.title ELSE 'Архивная вакансия' END AS title
      FROM test_attempts a LEFT JOIN vacancies v ON v.id=a.vacancy_id LEFT JOIN source_permissions p ON p.source_id=v.source_id
      LEFT JOIN skills k ON k.id=a.practice_skill_id
      WHERE a.user_id=$1 AND a.completed_at IS NOT NULL ORDER BY a.completed_at DESC,a.id DESC LIMIT 30`,[id]),
    q(`SELECT DISTINCT ON (skill->>'slug') skill,completed_at FROM test_attempts,
      LATERAL jsonb_array_elements(report->'skills') AS skill
      WHERE user_id=$1 AND completed_at IS NOT NULL AND skill->>'percent' IS NOT NULL
      ORDER BY skill->>'slug',completed_at DESC,id DESC`,[id]),
    q(`SELECT k.slug,k.name,count(DISTINCT v.id)::int AS vacancies FROM skills k JOIN vacancy_skills vs ON vs.skill_id=k.id
      JOIN vacancies v ON v.id=vs.vacancy_id LEFT JOIN source_permissions p ON p.source_id=v.source_id
      WHERE ${currentVacancy} GROUP BY k.id ORDER BY vacancies DESC,k.name LIMIT 15`),
  ]);
  res.json({counts:counts.rows[0],history:history.rows,skills:skills.rows,demand:demand.rows});
}));
