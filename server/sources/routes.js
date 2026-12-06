import { Router } from "express";
import { z } from "zod";
import { q, transaction } from "../db.js";
import { handle, HttpError, identifier, parse, textField } from "../http.js";
import { adapters, suggestCategory } from "./adapters.js";
import { syncSource } from "./sync.js";

const category = z.enum(["vacancies", "interviews", "tests", "practice", "education", "news", "mixed"]);
const adapter = z.enum(["telegram", "partner_feed"]);
const settings = z.object({
  name: textField(120).optional(),
  category: category.optional(),
  syncInterval: z.coerce.number().int().min(60).max(10080).optional(),
  enabled: z.boolean().optional(),
  archived: z.boolean().optional(),
}).strict();
const permissions = z.object({
  evidence: textField(2000),
  collect: z.boolean(), store: z.boolean(), publish: z.boolean(), contacts: z.boolean(), ai: z.boolean(),
  retentionDays: z.coerce.number().int().min(1).max(365),
  expiresAt: z.iso.datetime({ offset: true }).nullable(),
}).strict().refine(value =>
  (!value.contacts || value.publish) &&
  (!value.publish && !value.ai || value.collect && value.store),
  { message: "Сначала укажите разрешение на получение и хранение." });
const create = z.object({ adapter, address: textField(1000), name: textField(120).optional(), category: category.optional() }).strict();
const view = `
  SELECT s.*, ss.next_run_at, ss.last_success_at, ss.last_error, ss.publications_count, ss.vacancies_count,
  ss.duplicates_count, p.evidence, p.can_collect, p.can_store, p.can_publish, p.can_publish_contacts, p.can_use_ai,
  p.retention_days, p.expires_at AS permission_expires_at
  FROM vacancy_sources s JOIN source_sync_state ss ON ss.source_id=s.id
  LEFT JOIN source_permissions p ON p.source_id=s.id
`;
export const audit = (client, user, resource, id, action) => client.query(
  "INSERT INTO admin_events(user_id, resource, resource_id, action) VALUES($1,$2,$3,$4)",
  [user, resource, String(id), action],
);
const record = (client, user, id, action) => audit(client, user, "source", id, action);

async function find(id, query = q) {
  const { rows } = await query(`${view} WHERE s.id=$1`, [id]);
  if (!rows.length) throw new HttpError(404, "Источник не найден.");
  return rows[0];
}

function eligible(source) {
  return source.verified_at && source.can_collect && source.can_store &&
    (!source.permission_expires_at || new Date(source.permission_expires_at) > new Date());
}

export const sourceRoutes = Router();

sourceRoutes.get("/", handle(async (req, res) => {
  const after = req.query.after ? parse(identifier, req.query.after) : "0";
  const { rows } = await q(`${view} WHERE s.id>$1 ORDER BY s.id LIMIT 51`, [after]);
  res.json({ items: rows.slice(0, 50), next: rows.length > 50 ? rows[49].id : null });
}));

sourceRoutes.post("/", handle(async (req, res) => {
  const body = parse(create, req.body);
  const identity = adapters[body.adapter].identity(body.address);
  const name = body.name || identity.key.slice(0, 120);
  const id = await transaction(async client => {
    const { rows } = await client.query(`
      INSERT INTO vacancy_sources(adapter, canonical_key, telegram_chat_id, link, name, category, kind)
      VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING RETURNING id
    `, [body.adapter, identity.key, identity.chatId, identity.link, name, body.category || suggestCategory(name),
      body.adapter === "partner_feed" ? "feed" : null]);
    if (!rows.length) throw new HttpError(409, "Источник уже есть в реестре.");
    await client.query("INSERT INTO source_sync_state(source_id) VALUES ($1)", [rows[0].id]);
    await record(client, req.user.id, rows[0].id, "create");
    return rows[0].id;
  });
  res.status(201).json(await find(id));
}));

sourceRoutes.patch("/:id", handle(async (req, res) => {
  const id = parse(identifier, req.params.id);
  const body = parse(settings, req.body);
  await transaction(async client => {
    await client.query("SELECT id FROM vacancy_sources WHERE id=$1 FOR UPDATE", [id]);
    const source = await find(id, client.query.bind(client));
    const archived = body.archived ?? Boolean(source.archived_at);
    const enabled = !archived && (body.enabled ?? source.enabled);
    if (enabled && !eligible(source)) throw new HttpError(409, "Сначала проверьте подключение и сохраните действующее разрешение.");
    const status = enabled ? "active" : archived || body.enabled === false ? "disabled" : source.status;
    await client.query(`
      UPDATE vacancy_sources SET name=$2, category=$3, sync_interval_minutes=$4, enabled=$5, status=$6,
        archived_at=CASE WHEN $7 THEN coalesce(archived_at, now()) END WHERE id=$1
    `, [id, body.name || source.name, body.category || source.category, body.syncInterval || source.sync_interval_minutes, enabled, status, archived]);
    if (enabled && (!source.enabled || body.syncInterval)) await client.query("UPDATE source_sync_state SET next_run_at=now() WHERE source_id=$1", [id]);
    await record(client, req.user.id, id, archived ? "archive" : "update");
  });
  res.json(await find(id));
}));

sourceRoutes.put("/:id/permission", handle(async (req, res) => {
  const id = parse(identifier, req.params.id);
  const p = parse(permissions, req.body);
  await transaction(async client => {
    await client.query("SELECT id FROM vacancy_sources WHERE id=$1 FOR UPDATE", [id]);
    const source = await find(id, client.query.bind(client));
    if (p.ai && source.adapter === "telegram") throw new HttpError(400, "Для ИИ требуется отдельно лицензированный источник вне Telegram.");
    await client.query(`
      INSERT INTO source_permissions(source_id,evidence,can_collect,can_store,can_publish,can_publish_contacts,can_use_ai,retention_days,expires_at,approved_by)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      ON CONFLICT(source_id) DO UPDATE SET evidence=excluded.evidence, can_collect=excluded.can_collect,
        can_store=excluded.can_store, can_publish=excluded.can_publish, can_publish_contacts=excluded.can_publish_contacts,
        can_use_ai=excluded.can_use_ai, retention_days=excluded.retention_days, expires_at=excluded.expires_at,
        approved_by=excluded.approved_by, approved_at=now()
    `, [id, p.evidence, p.collect, p.store, p.publish, p.contacts, p.ai, p.retentionDays, p.expiresAt, req.user.id]);
    const permissionValid = p.collect && p.store && (!p.expiresAt || new Date(p.expiresAt) > new Date());
    const activate = permissionValid && source.verified_at && !source.archived_at && source.status !== "disabled";
    await client.query("UPDATE vacancy_sources SET enabled=$2, status=$3 WHERE id=$1",
      [id, Boolean(activate), activate ? "active" : source.archived_at || source.status === "disabled" ? "disabled" : "permission_required"]);
    await record(client, req.user.id, id, "permission");
  });
  res.json(await find(id));
}));

sourceRoutes.post("/:id/verify", handle(async (req, res) => {
  const id = parse(identifier, req.params.id);
  const before = await find(id);
  let result;
  try { result = await adapters[before.adapter].verify(before); }
  catch (error) {
    await transaction(async client => {
      await client.query("UPDATE vacancy_sources SET status='unavailable', verified_at=NULL, enabled=false WHERE id=$1 AND archived_at IS NULL", [id]);
      await client.query("UPDATE source_sync_state SET last_error='connection_unavailable' WHERE source_id=$1", [id]);
      await record(client, req.user.id, id, "verify_failed");
    });
    throw error instanceof HttpError ? error : new HttpError(409, "Источник недоступен.");
  }
  try {
    await transaction(async client => {
      await client.query("SELECT id FROM vacancy_sources WHERE id=$1 FOR UPDATE", [id]);
      const current = await find(id, client.query.bind(client));
      const approved = current.can_collect && current.can_store &&
        (!current.permission_expires_at || new Date(current.permission_expires_at) > new Date());
      const enable = approved && !current.archived_at && current.status !== "disabled";
      await client.query(`
        UPDATE vacancy_sources SET kind=$2, telegram_chat_id=$3, name=$4, verified_at=now(), enabled=$5,
          status=CASE WHEN archived_at IS NOT NULL OR status='disabled' THEN 'disabled' WHEN $5 THEN 'active' ELSE 'permission_required' END
        WHERE id=$1
      `, [id, result.kind, result.chatId, result.name.slice(0, 120), Boolean(enable)]);
      await client.query("UPDATE source_sync_state SET last_error=NULL, next_run_at=now() WHERE source_id=$1", [id]);
      await record(client, req.user.id, id, "verify");
    });
  } catch (error) {
    if (error.code === "23505") throw new HttpError(409, "Этот Telegram-чат уже подключён под другим именем.");
    throw error;
  }
  res.json(await find(id));
}));

sourceRoutes.post("/:id/diagnostic", handle(async (req, res) => {
  const id = parse(identifier, req.params.id);
  const source = await find(id);
  if (!eligible(source) || source.archived_at) throw new HttpError(409, "Для диагностики нужны проверка и действующее разрешение.");
  await record({ query: q }, req.user.id, id, "run_diagnostic");
  res.json(await syncSource(id, { diagnostic: true }));
}));

sourceRoutes.get("/:id/runs", handle(async (req, res) => {
  const id = parse(identifier, req.params.id);
  const { rows } = await q("SELECT * FROM sync_runs WHERE source_id=$1 ORDER BY id DESC LIMIT 50", [id]);
  res.json(rows);
}));
