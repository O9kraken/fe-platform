import { randomUUID } from "node:crypto";
import { q, transaction } from "../db.js";
import { adapters } from "./adapters.js";
import { parseFeed } from "./normalize.js";

const retention = `least(now() + p.retention_days * interval '1 day', coalesce(p.expires_at, 'infinity'))`;

export async function redactExpiredSources() {
  await transaction(async client => {
    await client.query(`
      DELETE FROM source_publications sp USING source_permissions p
      WHERE sp.source_id=p.source_id AND (NOT p.can_store OR p.expires_at <= now() OR sp.seen_at + p.retention_days * interval '1 day' <= now())
    `);
    await client.query(`
      UPDATE vacancies v SET status='archived', title='Архивная вакансия', company=NULL, direction=NULL, seniority=NULL,
        salary_min=NULL, salary_max=NULL, currency=NULL, salary_period=NULL, market=NULL, experience_months=NULL, experience_text=NULL, work_format=NULL,
        location=NULL, original_url=NULL, employer_url=NULL, description=NULL, responsibilities=NULL, contact=NULL, apply_url=NULL,
        published_at=NULL, expires_at=NULL, updated_at=now()
      FROM source_permissions p WHERE v.source_id=p.source_id AND v.title <> 'Архивная вакансия'
        AND (NOT p.can_store OR p.expires_at <= now() OR v.retention_until <= now()
          OR v.updated_at + p.retention_days * interval '1 day' <= now())
    `);
    await client.query(`
      DELETE FROM vacancy_skills vs USING vacancies v WHERE vs.vacancy_id=v.id AND v.title='Архивная вакансия'
    `);
    await client.query(`UPDATE vacancies SET status='archived',updated_at=now() WHERE status='active'
      AND coalesce(expires_at,coalesce(published_at,created_at)+interval '30 days')<=now()`);
    await client.query("DELETE FROM sync_runs WHERE created_at<now()-interval '90 days' AND status<>'queued'");
  });
}

export async function upsertPublication(client, sourceId, id, revision, raw) {
  const result = await client.query(`
    INSERT INTO source_publications(source_id,external_id,revision,raw)
    VALUES ($1,$2,$3,$4)
    ON CONFLICT(source_id,external_id) DO UPDATE SET revision=excluded.revision,raw=excluded.raw,seen_at=now()
      WHERE source_publications.revision < excluded.revision
    RETURNING (xmax=0) AS created
  `, [sourceId, id, revision, raw]);
  return result.rows[0] || null;
}

async function acquire(id, diagnostic, slot) {
  return transaction(async client => {
    const lease = randomUUID();
    const { rows } = await client.query(`
      UPDATE source_sync_state ss SET lease_id=$2,lease_until=now()+interval '2 minutes'
      FROM vacancy_sources s JOIN source_permissions p ON p.source_id=s.id
      WHERE s.id=ss.source_id AND s.id=$1 AND s.archived_at IS NULL AND s.adapter<>'telegram'
        AND (ss.lease_until IS NULL OR ss.lease_until<now()) AND s.verified_at IS NOT NULL
        AND p.can_collect AND p.can_store AND (p.expires_at IS NULL OR p.expires_at>now())
        AND ($3 OR (s.enabled AND ss.next_run_at <= $4::timestamptz + interval '10 minutes'))
        AND (s.adapter<>'jobicy' OR NOT EXISTS (
          SELECT FROM sync_runs r WHERE r.source_id=s.id AND r.created_at>now()-interval '1 hour' AND r.status IN ('running','ok','error')))
      RETURNING s.*, p.can_publish, p.can_publish_contacts, ss.cursor, ss.failures
    `, [id, lease, diagnostic, slot]);
    if (!rows.length) return null;
    await client.query(`
      UPDATE sync_runs SET status='error',error_code='execution_interrupted',finished_at=now()
      WHERE source_id=$1 AND status='running'
    `, [id]);
    const run = await client.query(`
      INSERT INTO sync_runs(source_id,mode,status) VALUES ($1,$2,'running') RETURNING id
    `, [id, diagnostic ? "diagnostic" : "schedule"]);
    return { ...rows[0], lease, runId: run.rows[0].id };
  });
}

async function saveVacancy(client, source, item, data) {
  const status = data.status === "active" && (!source.can_publish || !data.originalUrl && !data.employerUrl) ? "review" : data.status;
  const { rows } = await client.query(`
    INSERT INTO vacancies (source_id,external_id,title,company,direction,seniority,salary_min,salary_max,currency,
      experience_months,experience_text,work_format,location,description,responsibilities,contact,original_url,
      employer_url,apply_url,published_at,expires_at,status,retention_until,salary_period,market)
    SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,${retention},$24,$25
      FROM source_permissions p WHERE p.source_id=$1
      AND ($18::text IS NULL OR NOT EXISTS (
        SELECT FROM vacancies WHERE employer_url=$18 AND (source_id,external_id) IS DISTINCT FROM ($1::bigint,$2::text)))
    ON CONFLICT (source_id,external_id) DO UPDATE SET
      title=excluded.title, company=excluded.company, direction=excluded.direction, seniority=excluded.seniority,market=excluded.market,
      salary_min=excluded.salary_min, salary_max=excluded.salary_max, currency=excluded.currency,salary_period=excluded.salary_period,
      experience_months=excluded.experience_months,experience_text=excluded.experience_text,work_format=excluded.work_format,
      location=excluded.location,description=excluded.description,responsibilities=excluded.responsibilities,contact=excluded.contact,
      original_url=excluded.original_url,employer_url=excluded.employer_url,apply_url=excluded.apply_url,
      published_at=excluded.published_at,expires_at=excluded.expires_at,
      status=CASE WHEN vacancies.status='active' AND excluded.status='review' THEN vacancies.status
        WHEN $23 AND vacancies.status='closed' THEN 'closed' ELSE excluded.status END,
      retention_until=excluded.retention_until,updated_at=now()
    RETURNING id,(xmax=0) AS created
  `, [source.id, item.external_id, data.title, data.company, data.direction, data.seniority, data.salaryMin, data.salaryMax,
    data.currency, data.experienceMonths, data.experienceText, data.workFormat, data.location, data.description, data.responsibilities,
    source.can_publish_contacts ? data.contact : null, data.originalUrl, data.employerUrl, data.applyUrl, data.publishedAt, data.expiresAt, status,
    Boolean(adapters[source.adapter].snapshot), data.salaryPeriod, data.market]);
  if (!rows.length) return { duplicates: 1, vacancies: 0 };
  if (source.adapter === "partner_feed") {
    await client.query("DELETE FROM vacancy_skills WHERE vacancy_id=$1", [rows[0].id]);
    for (const skill of data.skills) {
      await client.query(`
        INSERT INTO vacancy_skills(vacancy_id,skill_id,required) SELECT $1,id,$3 FROM skills WHERE slug=$2
        ON CONFLICT(vacancy_id,skill_id) DO UPDATE SET required=vacancy_skills.required OR excluded.required
      `, [rows[0].id, skill.slug, skill.required]);
    }
  }
  return { duplicates: 0, vacancies: Number(rows[0].created) };
}

async function processSource(source, slot, diagnostic) {
  const adapter = adapters[source.adapter];
  const feed = parseFeed(await adapter.pull(source));
  const activeIds = feed.items.map(item=>item.id);
  let closedIds = [];
  if (adapter.checkMissing) {
    const { rows } = await q(`SELECT external_id FROM vacancies WHERE source_id=$1 AND status='active'
      AND coalesce(expires_at,coalesce(published_at,created_at)+interval '30 days')>now()
      AND NOT (external_id=ANY($2::text[])) ORDER BY coalesce(published_at,created_at) DESC,id DESC LIMIT 75`,[source.id,activeIds]);
    const checked = await adapter.checkMissing(rows.map(item=>item.external_id));
    activeIds.push(...checked.active);
    closedIds = checked.closed;
  }
  return transaction(async client => {
    // Permission edits and final publication are serialized for each source.
    const current = await client.query(`
      SELECT s.enabled,p.can_publish,p.can_publish_contacts FROM vacancy_sources s
      JOIN source_permissions p ON p.source_id=s.id JOIN source_sync_state ss ON ss.source_id=s.id
      WHERE s.id=$1 AND s.archived_at IS NULL AND (s.enabled OR $3) AND s.verified_at IS NOT NULL
        AND p.can_collect AND p.can_store AND (p.expires_at IS NULL OR p.expires_at>now())
        AND ss.lease_id=$2 AND ss.lease_until>now()
      FOR UPDATE OF s,ss
    `, [source.id, source.lease, diagnostic]);
    if (!current.rows.length) throw new Error("source_changed");
    const permissions = { ...source, ...current.rows[0] };
    const totals = { publications: 0, vacancies: 0, duplicates: 0 };
    for (const item of feed.items) {
      const saved = await upsertPublication(client, source.id, item.id, item.revision, item.vacancy);
      if (saved?.created) totals.publications++;
      if (!saved) totals.duplicates++;
    }
    await client.query("SELECT pg_advisory_xact_lock(981036241)");
    const pending = await client.query(`
      SELECT external_id,revision,raw FROM source_publications WHERE source_id=$1
      AND (processed_revision IS NULL OR processed_revision < revision) ORDER BY seen_at,external_id LIMIT 100
    `, [source.id]);
    for (const item of pending.rows) {
      if (["vacancies", "mixed"].includes(source.category)) {
        const result = await saveVacancy(client, permissions, item, item.raw);
        totals.vacancies += result.vacancies;
        totals.duplicates += result.duplicates;
      }
      await client.query("UPDATE source_publications SET processed_revision=$3 WHERE source_id=$1 AND external_id=$2",
        [source.id, item.external_id, item.revision]);
    }
    if (adapter.snapshot) {
      // Reconcile only after the configured pages and availability checks succeeded.
      await client.query(`UPDATE vacancies SET status=CASE WHEN external_id=ANY($3::text[]) THEN 'closed' ELSE 'archived' END,updated_at=now()
        WHERE source_id=$1 AND status='active' AND (expires_at<=now() OR NOT (external_id=ANY($2::text[])))`,
      [source.id,activeIds,closedIds]);
    }
    await client.query(`
      UPDATE source_sync_state SET cursor=coalesce($2,cursor),last_success_at=now(),last_error=NULL,failures=0,
        publications_count=publications_count+$3,vacancies_count=vacancies_count+$4,duplicates_count=duplicates_count+$5,
        next_run_at=CASE WHEN $9 THEN next_run_at ELSE $6::timestamptz + $7::integer * interval '1 minute' END,
        lease_id=NULL,lease_until=NULL
      WHERE source_id=$1 AND lease_id=$8
    `, [source.id, feed.nextCursor, totals.publications, totals.vacancies, totals.duplicates, slot, source.sync_interval_minutes, source.lease, diagnostic]);
    await client.query("UPDATE vacancy_sources SET status='active' WHERE id=$1 AND enabled", [source.id]);
    await client.query("UPDATE sync_runs SET status='ok',finished_at=now(),metrics=$2 WHERE id=$1", [source.runId, totals]);
    return totals;
  });
}

export async function syncSource(id, { slot = new Date(), diagnostic = false } = {}) {
  const source = await acquire(id, diagnostic, slot);
  if (!source) return { status: "skipped" };
  try {
    return { status: "ok", ...await processSource(source, slot, diagnostic) };
  } catch {
    await transaction(async client => {
      const released = await client.query(`
        UPDATE source_sync_state SET failures=failures+1, last_error='processing_failed',
          lease_id=NULL,lease_until=NULL,next_run_at=now()+least(60,5*power(2,least(failures,4))) * interval '1 minute'
        WHERE source_id=$1 AND lease_id=$2 RETURNING source_id
      `, [id, source.lease]);
      if (released.rows.length) await client.query("UPDATE vacancy_sources SET status='sync_error' WHERE id=$1 AND enabled", [id]);
      await client.query("UPDATE sync_runs SET status='error',finished_at=now(),error_code='processing_failed' WHERE id=$1", [source.runId]);
    });
    return { status: "error", error: "processing_failed" };
  }
}

export async function syncSources({ slot = new Date(), retry = false } = {}) {
  if (!retry) await redactExpiredSources();
  const { rows } = await q(`
    SELECT s.id FROM vacancy_sources s JOIN source_sync_state ss ON ss.source_id=s.id
    JOIN source_permissions p ON p.source_id=s.id
    WHERE s.enabled AND s.archived_at IS NULL AND s.verified_at IS NOT NULL AND s.adapter<>'telegram'
      AND p.can_collect AND p.can_store AND (p.expires_at IS NULL OR p.expires_at>now())
      AND ss.next_run_at <= $1::timestamptz + interval '10 minutes' AND (NOT $2 OR ss.failures>0)
    ORDER BY ss.next_run_at,s.id LIMIT 40
  `, [slot, retry]);
  const results = [];
  for (const { id } of rows) {
    try { results.push({ id, ...await syncSource(id, { slot }) }); }
    catch { results.push({ id, status: "error", error: "source_state_unavailable" }); }
  }
  return results;
}

export async function scheduledSync({ slot, retry=false }) {
  if (!retry) {
    const { rows }=await q("SELECT sync_hours_utc FROM platform_settings");
    if (!(rows[0]?.sync_hours_utc || []).includes(slot.getUTCHours())) return [];
  }
  return syncSources({slot,retry});
}

export async function initializePublicVacancies() {
  const snapshots = Object.keys(adapters).filter(key=>adapters[key].snapshot);
  const { rows } = await q(`SELECT s.id FROM vacancy_sources s JOIN source_sync_state ss ON ss.source_id=s.id
    WHERE s.adapter=ANY($1::text[]) AND s.enabled AND ss.last_success_at IS NULL AND ss.next_run_at<=now()`,[snapshots]);
  for (const { id } of rows) await syncSource(id,{diagnostic:true});
}
