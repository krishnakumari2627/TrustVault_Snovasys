-- =============================================================================
-- Preserve immutable audit_logs when a document is deleted
-- =============================================================================
-- audit_logs.document_id previously had ON DELETE SET NULL referencing
-- public.documents(id). Deleting a document caused PostgreSQL to issue an
-- internal UPDATE on public.audit_logs, which was rejected by
-- trg_audit_logs_immutable. Dropping the foreign key keeps audit rows
-- immutable (retaining historical document_id and document_title) while
-- allowing owners to delete documents.

ALTER TABLE public.audit_logs
  DROP CONSTRAINT IF EXISTS audit_logs_document_id_fkey;
