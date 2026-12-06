import { Router } from "express";
import { z } from "zod";
import { q, transaction } from "./db.js";
import { handle, HttpError, identifier, parse } from "./http.js";
import { assertCurrentVacancy, availableData, currentVacancy } from "./vacancies.js";

export const applicationStatuses = [
  "saved", "interested", "preparing", "test_started", "test_passed", "letter_ready",
  "applied", "answered", "invited", "interviewed", "rejected", "offer",
];
const afterTest = new Set(applicationStatuses.slice(6));

export async function assertTestGate(client,userId,vacancyId) {
  const { rows } = await client.query(`
    SELECT t.id,t.score,t.report,settings.passing_score FROM platform_settings settings
    LEFT JOIN LATERAL (
      SELECT id,score,report FROM test_attempts WHERE user_id=$1 AND vacancy_id=$2 AND completed_at IS NOT NULL
      ORDER BY completed_at DESC,id DESC LIMIT 1
    ) t ON true
  `, [userId,vacancyId]);
  const test = rows[0];
  if (!test?.id) throw new HttpError(409,"Сначала завершите технический тест для этой вакансии.");
  if (test.passing_score != null && (test.score == null || Number(test.score)<test.passing_score)) {
    throw new HttpError(409,`Настроен порог готовности ${test.passing_score}%. Можно подготовиться и повторить тест.`);
  }
  return test;
}

export async function writeApplication(client,userId,vacancyId,status,{ note, automatic = true } = {}) {
  await client.query("SELECT pg_advisory_xact_lock($1::bigint)", [userId]);
  const { rows } = await client.query("SELECT status,note FROM job_applications WHERE user_id=$1 AND vacancy_id=$2",[userId,vacancyId]);
  const previous = rows[0];
  const advances = !previous || !automatic || applicationStatuses.indexOf(status)>applicationStatuses.indexOf(previous.status);
  const next = advances ? status : previous.status;
  const nextNote = note ?? previous?.note ?? "";
  if (previous?.status === next && previous.note === nextNote) return;
  await client.query(`INSERT INTO job_applications(user_id,vacancy_id,status,note) VALUES ($1,$2,$3,$4)
    ON CONFLICT(user_id,vacancy_id) DO UPDATE SET status=excluded.status,note=excluded.note,updated_at=now()`,
    [userId,vacancyId,next,nextNote]);
  if (previous?.status !== next) await client.query("INSERT INTO application_events(user_id,vacancy_id,status) VALUES ($1,$2,$3)", [userId,vacancyId,next]);
}

export const applicationRoutes = Router();
applicationRoutes.get("/", handle(async (req,res) => {
  const after = req.query.after ? parse(identifier,req.query.after) : null;
  const { rows } = await q(`
    SELECT a.*, CASE WHEN ${availableData} THEN v.title ELSE 'Архивная вакансия' END AS title,
      CASE WHEN ${availableData} THEN v.company END AS company,${currentVacancy} AS current,
      (SELECT score FROM test_attempts t WHERE t.user_id=a.user_id AND t.vacancy_id=a.vacancy_id AND t.completed_at IS NOT NULL
       ORDER BY t.completed_at DESC,t.id DESC LIMIT 1) AS score,
      EXISTS (SELECT FROM cover_letters l WHERE l.user_id=a.user_id AND l.vacancy_id=a.vacancy_id) AS has_letter
    FROM job_applications a JOIN vacancies v ON v.id=a.vacancy_id LEFT JOIN source_permissions p ON p.source_id=v.source_id
    WHERE a.user_id=$1 AND ($2::bigint IS NULL OR a.vacancy_id<$2) ORDER BY a.vacancy_id DESC LIMIT 51
  `, [req.user.id,after]);
  res.json({ items: rows.slice(0,50),next: rows.length>50 ? rows[49].vacancy_id : null });
}));

applicationRoutes.put("/:id", handle(async (req,res) => {
  const id = parse(identifier,req.params.id);
  const user = req.user.id;
  const { status,note } = parse(z.object({
    status: z.enum(applicationStatuses),
    note: z.string().max(4000).optional(),
  }).strict(),req.body);
  if (["test_started","test_passed","letter_ready"].includes(status)) throw new HttpError(400,"Этот статус выставляется автоматически.");
  await transaction(async client => {
    await client.query("SELECT pg_advisory_xact_lock($1::bigint)", [user]);
    const existing = await client.query("SELECT status FROM job_applications WHERE user_id=$1 AND vacancy_id=$2",[user,id]);
    if (!existing.rows.length || status === "applied" && !afterTest.has(existing.rows[0].status)) {
      await assertCurrentVacancy(id,client.query.bind(client));
    }
    if (afterTest.has(status) && !afterTest.has(existing.rows[0]?.status)) await assertTestGate(client,user,id);
    if (afterTest.has(status) && status !== "applied" && !afterTest.has(existing.rows[0]?.status)) {
      throw new HttpError(409,"Сначала отметьте отправленный отклик.");
    }
    await writeApplication(client,user,id,status,{note,automatic:false});
  });
  res.json({ ok: true });
}));

applicationRoutes.patch("/:id/note", handle(async (req,res) => {
  const id = parse(identifier,req.params.id);
  const { note } = parse(z.object({ note: z.string().max(4000) }).strict(),req.body);
  const result = await q("UPDATE job_applications SET note=$3,updated_at=now() WHERE user_id=$1 AND vacancy_id=$2",[req.user.id,id,note]);
  if (!result.rowCount) throw new HttpError(404,"Отклик не найден.");
  res.json({ ok:true });
}));

applicationRoutes.get("/:id/events", handle(async (req,res) => {
  const id = parse(identifier,req.params.id);
  const after = req.query.after ? parse(identifier,req.query.after) : null;
  const { rows } = await q(`SELECT id,status,created_at FROM application_events WHERE user_id=$1 AND vacancy_id=$2
    AND ($3::bigint IS NULL OR id<$3) ORDER BY id DESC LIMIT 51`,[req.user.id,id,after]);
  res.json({ items: rows.slice(0,50), next: rows.length>50 ? rows[49].id : null });
}));
