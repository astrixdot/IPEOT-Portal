-- D&T institute branding, read by the shared portal frame.
-- Title similarity for scrutiny uses pg_trgm. The extension is required;
-- the index keeps the check on the initiative title from scanning the table.

BEGIN;

INSERT INTO core.institute_config (institute_id, config_key, config_value, description)
SELECT i.institute_id, v.config_key, v.config_value::jsonb, v.description
FROM core.institute i
JOIN (VALUES
  ('branding.logo', '"D&T"', 'Placeholder badge shown beside the ONGC logo'),
  ('branding.short_name', '"D&T"', 'Short name beside the institute badge'),
  ('branding.subtitle', '"D&T - ONGC"', 'Line under the PRAGATI wordmark')
) AS v(config_key, config_value, description) ON true
WHERE i.institute_code = 'DNT'
ON CONFLICT (institute_id, config_key) DO UPDATE
  SET config_value = EXCLUDED.config_value,
      description = EXCLUDED.description
  WHERE core.institute_config.config_value IS DISTINCT FROM EXCLUDED.config_value
     OR core.institute_config.description IS DISTINCT FROM EXCLUDED.description;

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS proposal_version_title_trgm
  ON pragati.proposal_version USING gin (lower(title) gin_trgm_ops);

COMMIT;
