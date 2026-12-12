-- =============================================================================
-- Tighten document_shares SELECT RLS so recipients cannot read revoked shares
-- =============================================================================
-- Owners continue to see all share records (active and revoked) for Access
-- Management, while recipients only see active, non-revoked shares.

DROP POLICY IF EXISTS "shares_select_authorized" ON public.document_shares;
CREATE POLICY "shares_select_authorized"
  ON public.document_shares FOR SELECT
  TO authenticated
  USING (
    owner_id = auth.uid()
    OR (shared_with_user_id = auth.uid() AND revoked_at IS NULL)
  );
