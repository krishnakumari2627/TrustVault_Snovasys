-- =============================================================================
-- TrustVault Initial Schema, Row Level Security (RLS), Storage & Audit Integrity
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. Helper Functions
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 2. User Profiles
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  full_name text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles (lower(email));

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (
    NEW.id,
    lower(NEW.email),
    coalesce(nullif(trim(NEW.raw_user_meta_data ->> 'full_name'), ''), split_part(NEW.email, '@', 1))
  )
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        full_name = CASE
          WHEN EXCLUDED.full_name <> '' THEN EXCLUDED.full_name
          ELSE public.profiles.full_name
        END;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- -----------------------------------------------------------------------------
-- 3. Documents
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 200),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 2000),
  original_filename text NOT NULL CHECK (char_length(trim(original_filename)) BETWEEN 1 AND 255),
  storage_path text NOT NULL UNIQUE,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 4194304),
  sha256_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_documents_owner_id ON public.documents (owner_id);
CREATE INDEX IF NOT EXISTS idx_documents_created_at ON public.documents (created_at DESC);

DROP TRIGGER IF EXISTS trg_documents_updated_at ON public.documents;
CREATE TRIGGER trg_documents_updated_at
  BEFORE UPDATE ON public.documents
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 4. Document Shares & Permissions
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.document_shares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  shared_with_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  can_view boolean NOT NULL DEFAULT true,
  can_download boolean NOT NULL DEFAULT false,
  revoked_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_document_shares_doc_recipient UNIQUE (document_id, shared_with_user_id),
  CONSTRAINT chk_document_shares_no_self_share CHECK (owner_id <> shared_with_user_id),
  CONSTRAINT chk_document_shares_valid_state CHECK (can_view OR can_download OR revoked_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_document_shares_document_id ON public.document_shares (document_id);
CREATE INDEX IF NOT EXISTS idx_document_shares_recipient ON public.document_shares (shared_with_user_id);
CREATE INDEX IF NOT EXISTS idx_document_shares_active ON public.document_shares (document_id, shared_with_user_id)
  WHERE revoked_at IS NULL;

DROP TRIGGER IF EXISTS trg_document_shares_updated_at ON public.document_shares;
CREATE TRIGGER trg_document_shares_updated_at
  BEFORE UPDATE ON public.document_shares
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.enforce_share_owner()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_doc_owner uuid;
BEGIN
  SELECT owner_id INTO v_doc_owner FROM public.documents WHERE id = NEW.document_id;
  IF v_doc_owner IS NULL THEN
    RAISE EXCEPTION 'Referenced document does not exist';
  END IF;
  IF NEW.owner_id <> v_doc_owner THEN
    RAISE EXCEPTION 'Share owner_id must match the document owner';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_share_owner ON public.document_shares;
CREATE TRIGGER trg_enforce_share_owner
  BEFORE INSERT OR UPDATE ON public.document_shares
  FOR EACH ROW EXECUTE FUNCTION public.enforce_share_owner();

-- -----------------------------------------------------------------------------
-- 5. Immutable Security Audit Logs
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_email text NOT NULL DEFAULT 'system',
  action text NOT NULL CHECK (
    action IN (
      'auth_register',
      'auth_login',
      'auth_logout',
      'document_upload',
      'document_share',
      'permission_update',
      'access_revoke',
      'document_view',
      'document_download',
      'document_delete',
      'access_denied'
    )
  ),
  document_id uuid NULL REFERENCES public.documents(id) ON DELETE SET NULL,
  document_title text NULL,
  document_owner_id uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  target_user_id uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  target_user_email text NULL,
  ip_address text NULL,
  user_agent text NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_id ON public.audit_logs (actor_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_document_id ON public.audit_logs (document_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_document_owner_id ON public.audit_logs (document_owner_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_target_user_id ON public.audit_logs (target_user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON public.audit_logs (action);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs (created_at DESC);

CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Audit logs are immutable and cannot be modified or deleted';
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_mutation();

REVOKE INSERT, UPDATE, DELETE ON public.audit_logs FROM anon, authenticated;

-- -----------------------------------------------------------------------------
-- 6. Row Level Security (RLS) Policies
-- -----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_shares ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Profiles: users can view their own profile or profiles linked through a share
DROP POLICY IF EXISTS "profiles_select_authorized" ON public.profiles;
CREATE POLICY "profiles_select_authorized"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (
    id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.document_shares s
      WHERE (s.owner_id = auth.uid() AND s.shared_with_user_id = profiles.id)
         OR (s.shared_with_user_id = auth.uid() AND s.owner_id = profiles.id AND s.revoked_at IS NULL)
    )
  );

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- Documents: owner or active share recipient can read; only owner can insert/update/delete
DROP POLICY IF EXISTS "documents_select_authorized" ON public.documents;
CREATE POLICY "documents_select_authorized"
  ON public.documents FOR SELECT
  TO authenticated
  USING (
    owner_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.document_shares s
      WHERE s.document_id = documents.id
        AND s.shared_with_user_id = auth.uid()
        AND s.revoked_at IS NULL
        AND (s.can_view OR s.can_download)
    )
  );

DROP POLICY IF EXISTS "documents_insert_owner" ON public.documents;
CREATE POLICY "documents_insert_owner"
  ON public.documents FOR INSERT
  TO authenticated
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS "documents_update_owner" ON public.documents;
CREATE POLICY "documents_update_owner"
  ON public.documents FOR UPDATE
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS "documents_delete_owner" ON public.documents;
CREATE POLICY "documents_delete_owner"
  ON public.documents FOR DELETE
  TO authenticated
  USING (owner_id = auth.uid());

-- Document Shares: owner or recipient can read; only owner can create/update/delete
DROP POLICY IF EXISTS "shares_select_authorized" ON public.document_shares;
CREATE POLICY "shares_select_authorized"
  ON public.document_shares FOR SELECT
  TO authenticated
  USING (
    owner_id = auth.uid()
    OR shared_with_user_id = auth.uid()
  );

DROP POLICY IF EXISTS "shares_insert_owner" ON public.document_shares;
CREATE POLICY "shares_insert_owner"
  ON public.document_shares FOR INSERT
  TO authenticated
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS "shares_update_owner" ON public.document_shares;
CREATE POLICY "shares_update_owner"
  ON public.document_shares FOR UPDATE
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS "shares_delete_owner" ON public.document_shares;
CREATE POLICY "shares_delete_owner"
  ON public.document_shares FOR DELETE
  TO authenticated
  USING (owner_id = auth.uid());

-- Audit Logs: read-only for involved actor, target user, or document owner
-- No INSERT, UPDATE, or DELETE policies exist for anon/authenticated.
DROP POLICY IF EXISTS "audit_logs_select_authorized" ON public.audit_logs;
CREATE POLICY "audit_logs_select_authorized"
  ON public.audit_logs FOR SELECT
  TO authenticated
  USING (
    actor_id = auth.uid()
    OR target_user_id = auth.uid()
    OR document_owner_id = auth.uid()
  );

-- -----------------------------------------------------------------------------
-- 7. Private Storage Bucket (Server-Side Only Access)
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'trustvault-documents',
  'trustvault-documents',
  false,
  4194304,
  ARRAY[
    'application/pdf',
    'image/png',
    'image/jpeg',
    'text/plain',
    'text/csv',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ]
)
ON CONFLICT (id) DO UPDATE
  SET public = false,
      file_size_limit = 4194304,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Intentionally NO storage.objects policies for anon or authenticated on
-- 'trustvault-documents'. All uploads, views, downloads, and deletions must
-- go through TrustVault server-side API routes using service_role after
-- strict authorization checks and audit logging.
