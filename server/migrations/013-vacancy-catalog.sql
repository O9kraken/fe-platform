ALTER TABLE vacancy_sources DROP CONSTRAINT vacancy_sources_adapter_check;
ALTER TABLE vacancy_sources ADD CONSTRAINT vacancy_sources_adapter_check
  CHECK (adapter IN ('telegram', 'partner_feed', 'himalayas', 'jobicy', 'remoteok', 'trudvsem'));

UPDATE vacancy_sources SET enabled=false,status='disabled',verified_at=NULL,archived_at=coalesce(archived_at,now())
WHERE adapter='telegram';
UPDATE source_permissions p SET can_use_ai=false FROM vacancy_sources s WHERE s.id=p.source_id AND s.adapter='telegram';
UPDATE vacancies v SET status='archived' FROM vacancy_sources s
WHERE v.source_id=s.id AND s.adapter='telegram' AND v.status='active';

ALTER TABLE vacancies ADD COLUMN salary_period text CHECK (salary_period IN ('hourly','weekly','fortnightly','monthly','annual'));
ALTER TABLE vacancies ADD COLUMN market text CHECK (market IN ('ru','international'));
UPDATE vacancies v SET salary_period='monthly' FROM vacancy_sources s
WHERE v.source_id=s.id AND s.adapter='himalayas' AND (v.salary_min IS NOT NULL OR v.salary_max IS NOT NULL);
UPDATE vacancies v SET market='international' FROM vacancy_sources s WHERE v.source_id=s.id AND s.adapter='himalayas';

WITH sources AS (
  INSERT INTO vacancy_sources(adapter, canonical_key, kind, name, link, category, enabled, status, verified_at)
  VALUES
    ('trudvsem', 'trudvsem', 'feed', 'Работа России', 'https://trudvsem.ru/opendata', 'vacancies', true, 'active', now()),
    ('jobicy', 'jobicy', 'feed', 'Jobicy', 'https://jobicy.com/jobs', 'vacancies', true, 'active', now()),
    ('remoteok', 'remoteok', 'feed', 'Remote OK', 'https://remoteok.com', 'vacancies', true, 'active', now())
  RETURNING id, adapter
), permissions AS (
  INSERT INTO source_permissions(source_id, evidence, can_collect, can_store, can_publish, can_publish_contacts, can_use_ai, retention_days)
  SELECT id, CASE adapter WHEN 'trudvsem' THEN 'Открытые данные Роструда, предусмотрена публикация вакансий на своих сайтах с указанием источника: https://trudvsem.ru/opendata/api'
    WHEN 'jobicy' THEN 'Публичный API и Fair Use: https://jobicy.com/jobs-rss-feed'
    ELSE 'Условия переиспользования в официальном API: https://remoteok.com/api' END,
    true, true, true, false, false, 30 FROM sources
  RETURNING source_id
)
INSERT INTO source_sync_state(source_id) SELECT source_id FROM permissions;
