-- DEV and every environment: a locked placeholder for restricted D&T rows.
-- Row level security hides a RESTRICTED review or document from anyone who may
-- not read it. The detail screen still has to say that something restricted
-- exists, without returning its contents. This function returns only the
-- identity and status.

BEGIN;

CREATE OR REPLACE FUNCTION pragati.dnt_restricted_markers(p_proposal_id bigint)
RETURNS TABLE (kind text, review_id bigint, review_type text, phase text, status text, document_id bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT 'review'::text, r.review_id, r.review_type, r.phase, r.status, NULL::bigint
  FROM pragati.initiative_review r
  WHERE r.proposal_id = p_proposal_id
    AND r.confidentiality = 'RESTRICTED'
  UNION ALL
  SELECT 'document'::text, NULL::bigint, NULL::text, NULL::text, NULL::text, d.document_id
  FROM doc.entity_document ed
  JOIN doc.document d ON d.institute_id = ed.institute_id AND d.document_id = ed.document_id
  WHERE ed.entity_type = 'PROPOSAL'
    AND ed.entity_id = p_proposal_id
    AND d.confidentiality = 'RESTRICTED'
    AND d.is_deleted = false;
$$;

REVOKE ALL ON FUNCTION pragati.dnt_restricted_markers(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION pragati.dnt_restricted_markers(bigint) TO pragati_app;

COMMENT ON FUNCTION pragati.dnt_restricted_markers(bigint) IS
  'Lists restricted D&T reviews and documents without their contents, so an unauthorised reader sees a locked row.';

COMMIT;
