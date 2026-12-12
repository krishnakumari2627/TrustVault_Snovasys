-- =============================================================================
-- Lock down direct client writes in Supabase (server-side writes only)
-- =============================================================================
-- All mutations to profiles, documents, document_shares, and audit_logs are
-- performed exclusively through Next.js API routes using service_role after
-- server-side authentication, ownership verification, validation, and audit
-- logging. Direct Supabase REST writes by anon or authenticated users are
-- revoked and denied by RLS.

-- 1. Revoke all table privileges from anon
REVOKE ALL ON public.profiles, public.documents, public.document_shares, public.audit_logs FROM anon;

-- 2. Revoke write privileges from authenticated (keep SELECT under RLS)
REVOKE INSERT, UPDATE, DELETE ON public.profiles, public.documents, public.document_shares, public.audit_logs FROM authenticated;
GRANT SELECT ON public.profiles, public.documents, public.document_shares, public.audit_logs TO authenticated;

-- 3. Preserve narrow service_role privileges for server routes
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles, public.documents, public.document_shares TO service_role;
GRANT SELECT, INSERT ON public.audit_logs TO service_role;

-- 4. Drop permissive write RLS policies for authenticated users
DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
DROP POLICY IF EXISTS "documents_insert_owner" ON public.documents;
DROP POLICY IF EXISTS "documents_update_owner" ON public.documents;
DROP POLICY IF EXISTS "documents_delete_owner" ON public.documents;
DROP POLICY IF EXISTS "shares_insert_owner" ON public.document_shares;
DROP POLICY IF EXISTS "shares_update_owner" ON public.document_shares;
DROP POLICY IF EXISTS "shares_delete_owner" ON public.document_shares;

-- 5. Explicitly deny direct Storage access to 'trustvault-documents' for anon/authenticated
DO $$
BEGIN
  DROP POLICY IF EXISTS "trustvault_deny_anon_authenticated_storage" ON storage.objects;
  CREATE POLICY "trustvault_deny_anon_authenticated_storage"
    ON storage.objects
    AS RESTRICTIVE
    FOR ALL
    TO anon, authenticated
    USING (bucket_id <> 'trustvault-documents')
    WITH CHECK (bucket_id <> 'trustvault-documents');
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'Skipped storage.objects policy creation due to role privileges; verify in Supabase Storage dashboard that trustvault-documents has zero policies for anon/authenticated.';
END
$$;
