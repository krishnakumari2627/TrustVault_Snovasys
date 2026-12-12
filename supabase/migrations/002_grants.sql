-- =============================================================================
-- Record table GRANTs applied in Supabase for TrustVault roles
-- =============================================================================

grant select, insert, update, delete on public.profiles, public.documents, public.document_shares to service_role;
grant select, insert on public.audit_logs to service_role;
grant select, insert, update, delete on public.profiles, public.documents, public.document_shares to authenticated;
grant select on public.audit_logs to authenticated;
