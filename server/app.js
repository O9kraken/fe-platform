import express from "express";
import cookieParser from "cookie-parser";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { q } from "./db.js";
import {
  USERNAME_RE, isReserved, hashPassword, checkPassword, publicUser, setSession, clearSession,
  requireUser, requireAdmin, loginLimited, loginFailed, loginOk
} from "./auth.js";
import { aiHandler, aiEnabled, aiStatus } from "./ai.js";
import { randomBytes } from "node:crypto";
import { HttpError } from "./http.js";
import { guardJson, rateLimit } from "./security.js";
import { sourceRoutes } from "./sources/routes.js";
import { adminVacancyRoutes, vacancyRoutes } from "./vacancies.js";
import { profileRoutes } from "./profile.js";
import { applicationRoutes } from "./applications.js";
import { assessmentRoutes } from "./assessment.js";
import { letterRoutes } from "./letters.js";
import { careerAdminRoutes, careerStatsRoutes } from "./career-admin.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REG_OPEN = (process.env.ALLOW_REGISTRATION ?? "true") !== "false";
const DOC_RE = /^[a-z0-9_-]{1,40}$/;

const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(cookieParser());
app.use(express.json({ limit: "2mb" }));

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Content-Security-Policy", "object-src 'none'; base-uri 'self'; frame-ancestors 'none'");
  if (req.path.startsWith("/api/")) res.setHeader("Cache-Control", "no-store");
  next();
});
app.use("/api", guardJson);

const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

app.get("/healthz", wrap(async (req, res) => { await q("SELECT 1"); res.json({ ok: true }); }));

/* ---------- аккаунт ---------- */
app.get("/api/config", (req, res) => res.json({ registration: REG_OPEN, ai: aiEnabled() }));

app.post("/api/auth/register", rateLimit({ windowMs: 900_000, max: 12 }), wrap(async (req, res) => {
  if (!REG_OPEN) return res.status(403).json({ error: "Регистрация закрыта. Попроси доступ у администратора." });
  const username = String(req.body?.username || "").trim();
  const password = String(req.body?.password || "");
  const displayName = String(req.body?.displayName || "").trim().slice(0, 60);
  if (!USERNAME_RE.test(username)) return res.status(400).json({ error: "Логин: 3–32 символа, латинские буквы, цифры, точка, дефис или подчёркивание." });
  if (isReserved(username)) return res.status(400).json({ error: "Этот логин занят." });
  if (password.length < 8 || Buffer.byteLength(password) > 72) return res.status(400).json({ error: "Пароль должен содержать минимум 8 символов и занимать до 72 байт." });
  try {
    const { rows } = await q(
      "INSERT INTO users (username, display_name, password_hash) VALUES ($1, $2, $3) RETURNING *",
      [username, displayName || username, await hashPassword(password)]);
    setSession(res, rows[0]);
    res.status(201).json({ user: publicUser(rows[0]) });
  } catch (e) {
    if (e.code === "23505") return res.status(409).json({ error: "Этот логин занят." });
    throw e;
  }
}));

app.post("/api/auth/login", rateLimit({ windowMs: 900_000, max: 60 }), wrap(async (req, res) => {
  const username = String(req.body?.username || "").trim();
  const password = String(req.body?.password || "");
  const key = req.ip + "|" + username.toLowerCase();
  if (!USERNAME_RE.test(username)) return res.status(401).json({ error: "Неверный логин или пароль." });
  if (loginLimited(key)) return res.status(429).json({ error: "Слишком много попыток. Подожди 15 минут." });
  const { rows } = await q("SELECT * FROM users WHERE lower(username) = lower($1)", [username]);
  const u = rows[0];
  if (!u || !(await checkPassword(password, u.password_hash))) { loginFailed(key); return res.status(401).json({ error: "Неверный логин или пароль." }); }
  if (u.disabled) return res.status(403).json({ error: "Аккаунт заблокирован." });
  loginOk(key);
  setSession(res, u);
  q("UPDATE users SET last_seen_at = now() WHERE id = $1", [u.id]).catch(() => {});
  res.json({ user: publicUser(u) });
}));

app.post("/api/auth/logout", (req, res) => { clearSession(res); res.json({ ok: true }); });

app.get("/api/me", requireUser, (req, res) => res.json({ user: publicUser(req.user), ai: aiEnabled() }));

app.patch("/api/me", requireUser, wrap(async (req, res) => {
  const displayName = String(req.body?.displayName || "").trim().slice(0, 60);
  if (!displayName) return res.status(400).json({ error: "Имя не может быть пустым." });
  const { rows } = await q("UPDATE users SET display_name = $1 WHERE id = $2 RETURNING *", [displayName, req.user.id]);
  res.json({ user: publicUser(rows[0]) });
}));

app.post("/api/me/password", requireUser, wrap(async (req, res) => {
  const { oldPassword = "", newPassword = "" } = req.body || {};
  if (!(await checkPassword(String(oldPassword), req.user.password_hash))) return res.status(400).json({ error: "Текущий пароль неверный." });
  if (String(newPassword).length < 8 || Buffer.byteLength(String(newPassword)) > 72) return res.status(400).json({ error: "Новый пароль должен содержать минимум 8 символов и занимать до 72 байт." });
  const { rows } = await q("UPDATE users SET password_hash = $1, token_version = token_version + 1 WHERE id = $2 RETURNING *",
    [await hashPassword(String(newPassword)), req.user.id]);
  setSession(res, rows[0]); // остальные устройства выйдут, это — останется в системе
  res.json({ ok: true });
}));

/* ---------- прогресс: документы пользователя ---------- */
app.get("/api/docs", requireUser, wrap(async (req, res) => {
  const { rows } = await q("SELECT name, data FROM docs WHERE user_id = $1", [req.user.id]);
  res.json(Object.fromEntries(rows.map(r => [r.name, r.data])));
}));

app.get("/api/docs/:name", requireUser, wrap(async (req, res) => {
  if (!DOC_RE.test(req.params.name)) return res.status(400).json({ error: "Неверное имя" });
  const { rows } = await q("SELECT data FROM docs WHERE user_id = $1 AND name = $2", [req.user.id, req.params.name]);
  if (!rows[0]) return res.status(404).json({ error: "Нет данных" });
  res.json(rows[0].data);
}));

app.put("/api/docs/:name", requireUser, wrap(async (req, res) => {
  if (!DOC_RE.test(req.params.name)) return res.status(400).json({ error: "Неверное имя" });
  if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) return res.status(400).json({ error: "Ожидается объект" });
  await q(`INSERT INTO docs (user_id, name, data, updated_at) VALUES ($1, $2, $3, now())
           ON CONFLICT (user_id, name) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
    [req.user.id, req.params.name, req.body]);
  res.json({ ok: true });
}));

/* ---------- наставник ---------- */
app.post("/api/ai", requireUser, wrap(aiHandler));
app.get("/api/ai/status", requireUser, requireAdmin, wrap(aiStatus));
app.post("/api/ai/status", requireUser, requireAdmin, wrap(aiStatus));
app.use("/api/admin/sources", requireUser, requireAdmin, rateLimit({ windowMs: 60_000, max: 60, key: req => req.user.id }), sourceRoutes);
app.use("/api/vacancies", requireUser, vacancyRoutes);
app.use("/api/candidate", requireUser, rateLimit({ windowMs: 60_000, max: 60, key: req => req.user.id }), profileRoutes);
app.use("/api/applications", requireUser, applicationRoutes);
app.use("/api/assessment", requireUser, rateLimit({ windowMs: 60_000, max: 100, key: req => req.user.id }), assessmentRoutes);
app.use("/api/letters", requireUser, rateLimit({ windowMs: 60_000, max: 60, key: req => req.user.id }), letterRoutes);
app.use("/api/admin/vacancies", requireUser, requireAdmin, adminVacancyRoutes);
app.use("/api/admin/career", requireUser, requireAdmin, rateLimit({ windowMs:60_000,max:50,key:req=>req.user.id }), careerAdminRoutes);
app.use("/api/career-stats", requireUser, careerStatsRoutes);

/* ---------- админка ---------- */
app.get("/api/admin/users", requireUser, requireAdmin, wrap(async (req, res) => {
  const { rows } = await q(`
    SELECT u.id, u.username, u.display_name, u.role, u.disabled, u.created_at, u.last_seen_at,
           c.data AS course, c.updated_at AS progress_at,
           COALESCE((SELECT sum(count) FROM ai_usage a WHERE a.user_id = u.id AND a.day > CURRENT_DATE - 7), 0)::int AS ai_week
    FROM users u LEFT JOIN docs c ON c.user_id = u.id AND c.name = 'course'
    ORDER BY (u.role = 'admin') DESC, u.last_seen_at DESC NULLS LAST, u.id`);
  res.json(rows.map(r => ({
    id: r.id, username: r.username, displayName: r.display_name, role: r.role, disabled: r.disabled,
    createdAt: r.created_at, lastSeenAt: r.last_seen_at, progressAt: r.progress_at, aiWeek: r.ai_week,
    course: r.course ? { c: r.course.c || {}, q: r.course.q || {}, ex: r.course.ex || {}, days: r.course.days || {}, j: r.course.j || {}, track: r.course.track || null, v: r.course.v || 1 } : null
  })));
}));

app.patch("/api/admin/users/:id", requireUser, requireAdmin, wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id && (req.body.role === "student" || req.body.disabled === true))
    return res.status(400).json({ error: "Нельзя снять права или заблокировать самого себя." });
  const sets = [], vals = [];
  if (req.body.role === "admin" || req.body.role === "student") { vals.push(req.body.role); sets.push(`role = $${vals.length}`); }
  if (typeof req.body.disabled === "boolean") { vals.push(req.body.disabled); sets.push(`disabled = $${vals.length}`); sets.push("token_version = token_version + 1"); }
  let tempPassword = null;
  if (req.body.resetPassword) {
    tempPassword = randomBytes(15).toString("base64url");
    vals.push(await hashPassword(tempPassword)); sets.push(`password_hash = $${vals.length}`);
    if (typeof req.body.disabled !== "boolean") sets.push("token_version = token_version + 1");
  }
  if (!sets.length) return res.status(400).json({ error: "Нечего менять" });
  vals.push(id);
  const { rows } = await q(`UPDATE users SET ${sets.join(", ")} WHERE id = $${vals.length} RETURNING *`, vals);
  if (!rows[0]) return res.status(404).json({ error: "Пользователь не найден" });
  res.json({ user: publicUser(rows[0]), disabled: rows[0].disabled, tempPassword });
}));

app.delete("/api/admin/users/:id", requireUser, requireAdmin, wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id) return res.status(400).json({ error: "Нельзя удалить самого себя." });
  await q("DELETE FROM users WHERE id = $1", [id]);
  res.json({ ok: true });
}));

app.get("/api/admin/users/:id/docs/:name", requireUser, requireAdmin, wrap(async (req, res) => {
  if (!DOC_RE.test(req.params.name)) return res.status(400).json({ error: "Неверное имя" });
  const { rows } = await q("SELECT data FROM docs WHERE user_id = $1 AND name = $2", [Number(req.params.id), req.params.name]);
  res.json(rows[0]?.data || {});
}));

/* ---------- статика ---------- */
const vendor = (url, dir) => app.use(url, express.static(path.join(ROOT, "node_modules", dir), { maxAge: "30d", immutable: true }));
for (const name of ["react", "react-dom"]) {
  app.get(`/vendor/${name}/LICENSE`, (req, res) => res.sendFile(path.join(ROOT, "node_modules", name, "LICENSE")));
}
vendor("/vendor/codemirror", "codemirror");
vendor("/vendor/babel", "@babel/standalone");
vendor("/vendor/react", "react/umd");
vendor("/vendor/react-dom", "react-dom/umd");
vendor("/vendor/sqljs", "sql.js/dist");
vendor("/vendor/fflate", "fflate/esm");
app.use(express.static(path.join(ROOT, "public"), {
  extensions: ["html"],
  maxAge: "5m",
  setHeaders(res, filename) {
    if (path.extname(filename) === ".html") res.setHeader("Cache-Control", "no-cache");
    if (path.extname(filename) === ".ts") res.setHeader("Content-Type", "text/plain; charset=utf-8");
  },
}));

app.use("/api", (req, res) => res.status(404).json({ error: "Нет такого адреса" }));
app.use((req, res) => {
  if (req.method === "GET" && req.accepts("html")) return res.status(404).sendFile(path.join(ROOT, "public", "404.html"));
  res.status(404).json({ error: "Нет такого адреса" });
});
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err.type === "entity.too.large") return res.status(413).json({ error: "Слишком большой объём данных" });
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Некорректный JSON." });
  console.error("Ошибка обработки запроса", req.method, err.code || "internal_error");
  res.status(500).json({ error: "Ошибка сервера. Попробуй ещё раз." });
});

export default app;
