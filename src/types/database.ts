export type AuditAction =
  | "auth_register"
  | "auth_login"
  | "auth_logout"
  | "document_upload"
  | "document_share"
  | "permission_update"
  | "access_revoke"
  | "document_view"
  | "document_download"
  | "document_delete"
  | "access_denied";

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  created_at: string;
  updated_at: string;
}

export interface DocumentRecord {
  id: string;
  owner_id: string;
  title: string;
  description: string;
  original_filename: string;
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  sha256_hash: string;
  created_at: string;
  updated_at: string;
}

export interface DocumentShare {
  id: string;
  document_id: string;
  owner_id: string;
  shared_with_user_id: string;
  can_view: boolean;
  can_download: boolean;
  revoked_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuditLog {
  id: string;
  actor_id: string | null;
  actor_email: string;
  action: AuditAction;
  document_id: string | null;
  document_title: string | null;
  document_owner_id: string | null;
  target_user_id: string | null;
  target_user_email: string | null;
  ip_address: string | null;
  user_agent: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export type SharePermission = "view" | "view_download";

export interface OwnedShareItem {
  id: string;
  document_id: string;
  document_title: string;
  document_filename: string;
  document_mime_type: string;
  document_size_bytes: number;
  shared_with_user_id: string;
  recipient_email: string;
  recipient_full_name: string;
  can_view: boolean;
  can_download: boolean;
  revoked_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SharedWithMeItem {
  share_id: string;
  document_id: string;
  title: string;
  description: string;
  original_filename: string;
  mime_type: string;
  size_bytes: number;
  sha256_hash: string;
  document_created_at: string;
  owner_id: string;
  owner_email: string;
  owner_full_name: string;
  can_view: boolean;
  can_download: boolean;
  shared_at: string;
}
