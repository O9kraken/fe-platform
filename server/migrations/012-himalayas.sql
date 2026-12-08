ALTER TABLE vacancy_sources DROP CONSTRAINT vacancy_sources_adapter_check;
ALTER TABLE vacancy_sources ADD CONSTRAINT vacancy_sources_adapter_check
  CHECK (adapter IN ('telegram', 'partner_feed', 'himalayas'));

WITH source AS (
  INSERT INTO vacancy_sources(adapter, canonical_key, kind, name, link, category, enabled, status, verified_at)
  VALUES('himalayas', 'himalayas', 'feed', 'Himalayas', 'https://himalayas.app/jobs', 'vacancies', true, 'active', now())
  RETURNING id
), permission AS (
  INSERT INTO source_permissions(source_id, evidence, can_collect, can_store, can_publish, can_publish_contacts, can_use_ai, retention_days)
  SELECT id, 'Публичный API и право показывать вакансии с атрибуцией: https://himalayas.app/api и https://himalayas.app/terms',
    true, true, true, false, false, 30 FROM source
  RETURNING source_id
)
INSERT INTO source_sync_state(source_id) SELECT source_id FROM permission;
