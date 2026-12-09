import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { q, transaction } from "./db.js";
import { handle, HttpError, httpsUrl, optionalText, parse, textField } from "./http.js";

const link = z.string().trim().max(800).refine(value => !value || Boolean(httpsUrl(value)));
const profileSchema = z.object({
  name: optionalText(100), position: optionalText(160),
  level: z.enum(["junior", "middle", "senior"]).nullish(),
  experienceMonths: z.number().int().min(0).max(900).nullish(),
  education: optionalText(2000), personalProjects: optionalText(4000), commercialProjects: optionalText(4000),
  github: link.nullish(), portfolio: link.nullish(), resumeText: optionalText(16_000), languages: optionalText(500),
  salary: z.number().min(0).max(10 ** 12).nullish(), currency: z.string().regex(/^[A-Z]{3}$/).nullish(),
  workFormat: z.enum(["remote", "office", "hybrid"]).nullish(),
  skills: z.array(z.string().regex(/^[a-z][a-z0-9-]{0,47}$/)).max(35).default([]),
}).strict();
const resumeDraftSchema = z.object({
  text:z.string().max(16000),
  contact:z.string().max(180),
  includeSalary:z.boolean(),
  projects:z.array(z.string().regex(/^[a-z0-9-]{1,48}$/)).max(25),
  checks:z.array(z.string().regex(/^[a-z0-9-]{1,48}$/)).max(20),
}).strict();

function resumeKey() {
  const raw = process.env.RESUME_ENCRYPTION_KEY || "";
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) throw new HttpError(503, "Хранилище файлов резюме пока не настроено. Можно заполнить резюме текстом.");
  return key;
}

function readResume(contents, name) {
  const data = Buffer.from(contents, "base64");
  if (!data.length || data.length > 1_000_000) throw new HttpError(400, "Размер резюме — до 1 МБ.");
  const extension = name.split(".").at(-1).toLowerCase();
  if (extension === "pdf" && data.subarray(0,5).toString() === "%PDF-" && data.subarray(-2048).includes(Buffer.from("%%EOF"))) return { data, extension };
  if (extension === "docx" && data.subarray(0,4).equals(Buffer.from([0x50,0x4b,0x03,0x04])) &&
    data.includes(Buffer.from("[Content_Types].xml")) && data.includes(Buffer.from("word/document.xml")) &&
    !data.includes(Buffer.from("vbaProject.bin"))) return { data, extension };
  if (extension === "txt" && !data.includes(0)) {
    try { new TextDecoder("utf-8", { fatal: true }).decode(data); return { data, extension }; }
    catch { throw new HttpError(400, "Текстовый файл должен быть в UTF-8."); }
  }
  throw new HttpError(400, "Ожидается корректный PDF, DOCX или TXT.");
}

export const profileRoutes = Router();
profileRoutes.get("/", handle(async (req,res) => {
  const id = req.user.id;
  const [profile, resume, achievements, skills] = await Promise.all([
    q("SELECT data,updated_at FROM candidate_profiles WHERE user_id=$1", [id]),
    q("SELECT name,updated_at FROM candidate_resumes WHERE user_id=$1", [id]),
    q(`SELECT count(*)::int AS tests, round(avg(score),2) AS average FROM test_attempts
      WHERE user_id=$1 AND completed_at IS NOT NULL`, [id]),
    q(`SELECT slug,name FROM skills ORDER BY name`),
  ]);
  res.json({ profile: profile.rows[0]?.data || { name: req.user.display_name }, resume: resume.rows[0] || null,
    results: achievements.rows[0], skills: skills.rows });
}));

profileRoutes.put("/", handle(async (req,res) => {
  const data = parse(profileSchema, req.body);
  const id = req.user.id;
  await transaction(async client => {
    await client.query(`INSERT INTO candidate_profiles(user_id,data) VALUES ($1,$2)
      ON CONFLICT(user_id) DO UPDATE SET data=excluded.data,updated_at=now()`, [id,data]);
    await client.query("DELETE FROM user_skills WHERE user_id=$1", [id]);
    const result = await client.query(`INSERT INTO user_skills(user_id,skill_id) SELECT $1,id FROM skills WHERE slug=ANY($2)`,
      [id,[...new Set(data.skills)]]);
    if (result.rowCount !== new Set(data.skills).size) throw new HttpError(400,"Неизвестный навык.");
  });
  res.json({ profile: data });
}));

profileRoutes.get("/resume-draft",handle(async(req,res)=>{
  const {rows}=await q("SELECT resume_draft FROM candidate_profiles WHERE user_id=$1",[req.user.id]);
  res.json(rows[0]?.resume_draft || {});
}));

profileRoutes.put("/resume-draft",handle(async(req,res)=>{
  const draft=parse(resumeDraftSchema,req.body);
  await q(`INSERT INTO candidate_profiles(user_id,data,resume_draft) VALUES($1,$2,$3)
    ON CONFLICT(user_id) DO UPDATE SET resume_draft=excluded.resume_draft`,
  [req.user.id,{name:req.user.display_name},draft]);
  res.json({ok:true});
}));

profileRoutes.put("/resume", handle(async (req,res) => {
  const { name, contents } = parse(z.object({
    name: textField(120).regex(/^[\p{L}\p{N} _.-]+\.(pdf|docx|txt)$/iu),
    contents: z.string().min(1).max(1_333_336).regex(/^[A-Za-z0-9+/]+={0,2}$/),
  }).strict(),req.body);
  const { data, extension } = readResume(contents,name);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm",resumeKey(),iv);
  cipher.setAAD(Buffer.from(String(req.user.id)));
  const encrypted = Buffer.concat([iv,cipher.update(data),cipher.final(),cipher.getAuthTag()]);
  await transaction(async client=>{
    await client.query("SELECT pg_advisory_xact_lock(981036243)");
    const {rows}=await client.query("SELECT coalesce(sum(octet_length(content)),0) AS bytes FROM candidate_resumes WHERE user_id<>$1",
      [req.user.id]);
    if (Number(rows[0].bytes)+encrypted.length>64*1024*1024) throw new HttpError(507,"Хранилище резюме заполнено. Используйте текст резюме в профиле.");
    await client.query(`INSERT INTO candidate_resumes(user_id,name,media_type,content) VALUES ($1,$2,$3,$4)
      ON CONFLICT(user_id) DO UPDATE SET name=excluded.name,media_type=excluded.media_type,content=excluded.content,updated_at=now()`,
    [req.user.id,name,extension,encrypted]);
  });
  res.json({ name });
}));

profileRoutes.get("/resume", handle(async (req,res) => {
  const { rows } = await q("SELECT name,content FROM candidate_resumes WHERE user_id=$1", [req.user.id]);
  const file = rows[0];
  if (!file) throw new HttpError(404,"Файл резюме не найден.");
  const cipher = createDecipheriv("aes-256-gcm",resumeKey(),file.content.subarray(0,12));
  cipher.setAAD(Buffer.from(String(req.user.id)));
  cipher.setAuthTag(file.content.subarray(-16));
  res.attachment(file.name).type("application/octet-stream")
    .send(Buffer.concat([cipher.update(file.content.subarray(12,-16)),cipher.final()]));
}));

profileRoutes.delete("/resume", handle(async (req,res) => {
  await q("DELETE FROM candidate_resumes WHERE user_id=$1",[req.user.id]);
  res.json({ ok: true });
}));
