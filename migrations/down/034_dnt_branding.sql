BEGIN;

DROP INDEX IF EXISTS pragati.proposal_version_title_trgm;

DELETE FROM core.institute_config c
USING core.institute i
WHERE c.institute_id = i.institute_id
  AND i.institute_code = 'DNT'
  AND c.config_key IN ('branding.logo', 'branding.short_name', 'branding.subtitle');

DROP EXTENSION IF EXISTS pg_trgm;

COMMIT;
