import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { q, transaction } from "./db.js";
import { handle, HttpError, httpsUrl, identifier, optionalText, parse, textField } from "./http.js";
import { generateStructured } from "./ai.js";
import { rateLimit } from "./security.js";
import { vacancyFields } from "./sources/normalize.js";
import { audit } from "./sources/routes.js";

export const availableData = `(v.source_id IS NULL OR (p.can_publish AND p.can_store
  AND (p.expires_at IS NULL OR p.expires_at>now()) AND v.retention_until>now()
  AND v.updated_at + p.retention_days * interval '1 day'>now()))`;
export const expiry = `coalesce(v.expires_at,coalesce(v.published_at,v.created_at)+interval '30 days')`;
export const currentVacancy = `(v.status='active' AND ${expiry}>now() AND ${availableData})`;
const taxonomy = z.enum(["frontend","backend","fullstack"]);
const levels = z.enum(["junior","middle","senior"]);
const formats = z.enum(["remote","office","hybrid"]);
const number = max => z.coerce.number().int().min(0).max(max);
const filters = z.object({
  q: z.string().trim().max(120).optional(), direction: taxonomy.optional(), seniority: levels.optional(),
  workFormat: formats.optional(), location: z.string().trim().max(120).optional(),
  days: number(365).optional(), experience: number(720).optional(), minSalary: number(10 ** 12).optional(),
  currency: z.string().regex(/^[A-Z]{3}$/).optional(), source: identifier.optional(),
  skills: z.string().regex(/^[a-z0-9,-]{1,200}$/).optional(),
  sort: z.enum(["newest","oldest","salary","matches"]).default("newest"),
  offset: number(10_000).default(0),
}).refine(value => value.minSalary === undefined || Boolean(value.currency), { path: ["currency"] });

const dates = {
  newest: "coalesce(v.published_at,v.created_at) DESC,v.id DESC",
  oldest: "coalesce(v.published_at,v.created_at),v.id",
  salary: "CASE WHEN v.currency=$2 THEN coalesce(v.salary_max,v.salary_min) END DESC NULLS LAST,v.id DESC",
  matches: "matched_skills DESC,coalesce(v.published_at,v.created_at) DESC,v.id DESC",
};
const details = `
  SELECT v.*,CASE WHEN v.source_id IS NULL OR p.can_publish_contacts THEN v.contact END AS contact,
    s.name AS source,${currentVacancy} AS current,
    EXISTS(SELECT FROM saved_vacancies sv WHERE sv.user_id=$1 AND sv.vacancy_id=v.id) AS saved,
    coalesce((SELECT jsonb_agg(jsonb_build_object('slug',k.slug,'name',k.name,'required',vs.required) ORDER BY vs.required DESC,k.name)
      FROM vacancy_skills vs JOIN skills k ON k.id=vs.skill_id WHERE vs.vacancy_id=v.id),'[]') AS skills,
    (SELECT count(*)::int FROM vacancy_skills vs JOIN user_skills us ON us.skill_id=vs.skill_id
      WHERE vs.vacancy_id=v.id AND us.user_id=$1) AS matched_skills,
    (SELECT a.score FROM test_attempts a WHERE a.vacancy_id=v.id AND a.user_id=$1 AND a.completed_at IS NOT NULL
      ORDER BY a.completed_at DESC,a.id DESC LIMIT 1) AS readiness
  FROM vacancies v LEFT JOIN vacancy_sources s ON s.id=v.source_id LEFT JOIN source_permissions p ON p.source_id=v.source_id
`;

export async function assertCurrentVacancy(id, query = q) {
  const { rows } = await query(`SELECT v.id,v.title,v.company,v.direction,v.seniority,v.source_id
    FROM vacancies v LEFT JOIN source_permissions p ON p.source_id=v.source_id WHERE v.id=$1 AND ${currentVacancy}`, [id]);
  if (!rows.length) throw new HttpError(404, "Актуальная вакансия не найдена.");
  return rows[0];
}

export const vacancyRoutes = Router();
vacancyRoutes.get("/options", handle(async (req, res) => {
  const [skills, sources, sync] = await Promise.all([
    q("SELECT slug,name FROM skills ORDER BY name"),
    q(`SELECT s.id,s.name FROM vacancy_sources s WHERE EXISTS (
      SELECT FROM vacancies v LEFT JOIN source_permissions p ON p.source_id=v.source_id WHERE v.source_id=s.id AND ${currentVacancy}
    ) ORDER BY s.name`),
    q(`SELECT max(ss.last_success_at) AS last_sync_at FROM source_sync_state ss JOIN vacancy_sources s ON s.id=ss.source_id
      JOIN source_permissions p ON p.source_id=s.id WHERE s.enabled AND s.archived_at IS NULL AND p.can_publish`),
  ]);
  res.json({ skills: skills.rows, sources: sources.rows, lastSyncAt:sync.rows[0].last_sync_at });
}));

vacancyRoutes.get("/", handle(async (req, res) => {
  const f = parse(filters, req.query);
  const params = [req.user.id];
  const conditions = [currentVacancy];
  const add = (value, condition) => {
    if (value === undefined || value === "") return;
    params.push(value);
    conditions.push(condition(`$${params.length}`));
  };
  if (f.sort === "salary" && !f.currency) throw new HttpError(400, "Для сортировки по зарплате выберите валюту.");
  add(f.currency, p => `v.currency=${p}`);
  add(f.q, p => `strpos(lower(concat_ws(' ',v.title,v.company,v.description)),lower(${p}))>0`);
  add(f.direction, p => `v.direction=${p}`);
  add(f.seniority, p => `v.seniority=${p}`);
  add(f.workFormat, p => `v.work_format=${p}`);
  add(f.location, p => `strpos(lower(v.location),lower(${p}))>0`);
  add(f.days, p => `v.published_at>=now()-${p}::int*interval '1 day'`);
  add(f.experience, p => `v.experience_months<=${p}`);
  add(f.minSalary, p => `coalesce(v.salary_max,v.salary_min)>=${p}`);
  add(f.source, p => `v.source_id=${p}`);
  add(f.skills?.split(","), p => `NOT EXISTS (
    SELECT FROM unnest(${p}::text[]) AS requested(slug) WHERE NOT EXISTS(
      SELECT FROM vacancy_skills vs JOIN skills k ON k.id=vs.skill_id WHERE vs.vacancy_id=v.id AND k.slug=requested.slug)
  )`);
  params.push(f.offset);
  const { rows } = await q(`${details} WHERE ${conditions.join(" AND ")}
    ORDER BY ${dates[f.sort]} LIMIT 21 OFFSET $${params.length}`, params);
  res.json({ items: rows.slice(0,20), next: rows.length>20 && f.offset<10_000 ? f.offset+20 : null });
}));

vacancyRoutes.get("/saved", handle(async (req, res) => {
  const after = req.query.after ? parse(identifier, req.query.after) : null;
  const { rows } = await q(`
    SELECT v.id, CASE WHEN ${availableData} THEN v.title ELSE 'Архивная вакансия' END AS title,
      CASE WHEN ${availableData} THEN v.company END AS company, ${currentVacancy} AS current
    FROM saved_vacancies sv JOIN vacancies v ON v.id=sv.vacancy_id
      LEFT JOIN source_permissions p ON p.source_id=v.source_id
    WHERE sv.user_id=$1 AND ($2::bigint IS NULL OR v.id<$2) ORDER BY v.id DESC LIMIT 51
  `, [req.user.id, after]);
  res.json({ items: rows.slice(0,50), next: rows.length>50 ? rows[49].id : null });
}));

vacancyRoutes.get("/:id", handle(async (req, res) => {
  const id = parse(identifier, req.params.id);
  const { rows } = await q(`${details} WHERE v.id=$2 AND ${currentVacancy}`, [req.user.id,id]);
  if (!rows.length) throw new HttpError(404, "Актуальная вакансия не найдена.");
  res.json(rows[0]);
}));

vacancyRoutes.put("/:id/saved", handle(async (req, res) => {
  const id = parse(identifier, req.params.id);
  const { saved } = parse(z.object({ saved: z.boolean() }).strict(), req.body);
  if (saved) {
    await assertCurrentVacancy(id);
    await q("INSERT INTO saved_vacancies VALUES ($1,$2) ON CONFLICT DO NOTHING", [req.user.id,id]);
  } else await q("DELETE FROM saved_vacancies WHERE user_id=$1 AND vacancy_id=$2", [req.user.id,id]);
  res.json({ saved });
}));

export const adminVacancyRoutes = Router();
const importText = z.object({ text: textField(6000), originalUrl: textField(1200), approved: z.literal(true) }).strict();
const importResult = z.object({
  title: optionalText(240), company: optionalText(160), location: optionalText(160), experience_text: optionalText(160),
  description: optionalText(2500), responsibilities: optionalText(1500),
}).strict();
const telegramDomain = /(?:^|\.)(?:t\.me|telegram\.me|telegram\.dog|telegram\.org|telegra\.ph|graph\.org)$/i;
const telegramLink = /(?:^|[^\p{L}\p{N}-])(?:t\.me|telegram\.(?:me|dog|org)|telegra\.ph|graph\.org)\//iu;

adminVacancyRoutes.post("/extract", rateLimit({ windowMs:60_000, max:8, key:req=>req.user.id }), handle(async (req,res) => {
  const { text, originalUrl } = parse(importText, req.body);
  const origin = httpsUrl(originalUrl);
  if (!origin) throw new HttpError(400,"Укажите HTTPS-ссылку на оригинальную вакансию работодателя.");
  if (telegramDomain.test(origin.hostname.replace(/\.$/,"")) || telegramLink.test(text)) {
    throw new HttpError(400,"Для разбора используйте исходный текст работодателя вне Telegram.");
  }
  const plain = value => value.replace(/\s+/gu," ").trim().toLowerCase();
  const source = plain(text);
  const draft = await generateStructured({
    user:req.user, task:"vacancy_import", maxTokens:1700, data:{text},
    schema:importResult.refine(result=>Object.values(result).every(value=>!value || source.includes(plain(value)))),
    instructions:"Извлеки данные только одной вакансии. Верни JSON с ключами title, company, location, experience_text, description, responsibilities. Для каждого поля используй непрерывный дословный фрагмент исходного текста. Не добавляй ссылки, контакты, выводы или сведения от себя. Если поле отсутствует или обнаружено несколько вакансий, верни null для соответствующих полей. Для нескольких вакансий и текста без вакансии верни null во всех полях.",
  });
  if (!draft.title) throw new HttpError(422,"Нужен текст одного объявления с указанной должностью.");
  res.setHeader("Cache-Control","no-store");
  res.json({...draft,original_url:origin.href,status:"review"});
}));

adminVacancyRoutes.get("/", handle(async (req,res) => {
  const after = req.query.after ? parse(identifier,req.query.after) : null;
  const { rows } = await q(`${details} WHERE ($2::bigint IS NULL OR v.id<$2) ORDER BY v.id DESC LIMIT 51`, [req.user.id,after]);
  res.json({ items: rows.slice(0,50),next: rows.length>50 ? rows[49].id : null });
}));

adminVacancyRoutes.post("/", handle(async (req,res) => {
  const d = vacancyFields(req.body);
  const id = await transaction(async client => {
    const result = await client.query(`
      INSERT INTO vacancies(external_id,title,company,original_url,status) VALUES ($1,$2,$3,$4,'review') RETURNING id
    `, [randomUUID(),d.title,d.company,d.originalUrl]);
    const id = result.rows[0].id;
    await editVacancy(client,id,d,req.user.id,req.body.aiApproved === true);
    return id;
  });
  res.status(201).json({ id });
}));

adminVacancyRoutes.put("/:id", handle(async (req,res) => {
  const id = parse(identifier,req.params.id);
  const d = vacancyFields(req.body);
  await transaction(client => editVacancy(client,id,d,req.user.id,req.body.aiApproved === true));
  res.json({ id });
}));

async function editVacancy(client,id,d,actor,aiApproved) {
  const existing = await client.query(`SELECT v.source_id,p.can_publish,p.can_publish_contacts FROM vacancies v
    LEFT JOIN source_permissions p ON p.source_id=v.source_id WHERE v.id=$1 FOR UPDATE OF v`, [id]);
  const item = existing.rows[0];
  if (!item) throw new HttpError(404,"Вакансия не найдена.");
  if (d.status === "active" && item.source_id && !item.can_publish) throw new HttpError(409,"Нужно разрешение на публикацию.");
  if (d.status === "active" && !d.originalUrl && !d.employerUrl) throw new HttpError(400,"Укажите первоисточник.");
  await client.query(`
    UPDATE vacancies SET title=$2,company=$3,direction=$4,seniority=$5,salary_min=$6,salary_max=$7,currency=$8,experience_months=$9,
      experience_text=$10,work_format=$11,location=$12,description=$13,responsibilities=$14,contact=$15,original_url=$16,
      employer_url=$17,apply_url=$18,published_at=$19,expires_at=$20,status=$21,ai_approved=$22,updated_at=now() WHERE id=$1
  `, [id,d.title,d.company,d.direction,d.seniority,d.salaryMin,d.salaryMax,d.currency,d.experienceMonths,d.experienceText,d.workFormat,
    d.location,d.description,d.responsibilities,(!item.source_id || item.can_publish_contacts) ? d.contact : null,
    d.originalUrl,d.employerUrl,d.applyUrl,d.publishedAt,d.expiresAt,d.status,aiApproved && !item.source_id]);
  await client.query("DELETE FROM vacancy_skills WHERE vacancy_id=$1",[id]);
  for (const skill of d.skills) {
    const result = await client.query(`INSERT INTO vacancy_skills(vacancy_id,skill_id,required)
      SELECT $1,id,$3 FROM skills WHERE slug=$2 ON CONFLICT(vacancy_id,skill_id) DO UPDATE SET required=excluded.required`,
    [id,skill.slug,skill.required]);
    if (!result.rowCount) throw new HttpError(400,"Навык не найден в справочнике.");
  }
  await audit(client,actor,"vacancy",id,"edit");
}
