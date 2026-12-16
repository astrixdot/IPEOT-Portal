-- Portal admin can see every institute, including workflows added later.
-- Row security on core.institute only shows the caller's own institute, so this
-- function runs as the owner and checks the caller really holds SYS_ADMIN or ADMIN.

BEGIN;

CREATE OR REPLACE FUNCTION core.admin_institutes()
RETURNS TABLE (
  institute_id bigint,
  institute_code text,
  institute_name text,
  members bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM core.user_role_assignment a
    JOIN core.role r ON r.role_id = a.role_id
    WHERE a.user_id = NULLIF(current_setting('app.user_id', true), '')::bigint
      AND a.is_active
      AND a.revoked_at IS NULL
      AND (a.valid_to IS NULL OR a.valid_to >= CURRENT_DATE)
      AND r.role_code IN ('SYS_ADMIN', 'ADMIN')
      AND r.is_active
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT i.institute_id, i.institute_code, i.institute_name,
         (SELECT count(*)::bigint
          FROM core.user_institute_membership m
          WHERE m.institute_id = i.institute_id AND m.status = 'ACTIVE')
  FROM core.institute i
  ORDER BY i.institute_code;
END;
$$;

REVOKE ALL ON FUNCTION core.admin_institutes() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.admin_institutes() TO pragati_app, digi_user;

COMMIT;
