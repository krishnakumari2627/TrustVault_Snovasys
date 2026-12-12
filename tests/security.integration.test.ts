import { randomBytes, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STORAGE_BUCKET } from "@/lib/documents";
import { getPublicEnv } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { ensureUserProfile } from "@/lib/auth";
import type { AuditAction, AuditLog } from "@/types/database";

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000";

const TEST_USERS = {
  owner: {
    email: "tv-test-owner@example.com",
    fullName: "TV Test Owner",
  },
  recipient: {
    email: "tv-test-recipient@example.com",
    fullName: "TV Test Recipient",
  },
  outsider: {
    email: "tv-test-outsider@example.com",
    fullName: "TV Test Outsider",
  },
} as const;

class CookieHttpClient {
  private cookies = new Map<string, string>();

  private updateCookiesFromResponse(response: Response) {
    const headersWithGetSetCookie = response.headers as Headers & {
      getSetCookie?: () => string[];
    };
    const setCookies =
      typeof headersWithGetSetCookie.getSetCookie === "function"
        ? headersWithGetSetCookie.getSetCookie()
        : [];

    for (const rawCookie of setCookies) {
      const firstPart = rawCookie.split(";")[0];
      if (!firstPart) continue;
      const eqIndex = firstPart.indexOf("=");
      if (eqIndex <= 0) continue;
      const name = firstPart.slice(0, eqIndex).trim();
      const value = firstPart.slice(eqIndex + 1);
      if (value === "" || rawCookie.toLowerCase().includes("max-age=0")) {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, value);
      }
    }
  }

  private getCookieHeader(): string | undefined {
    if (this.cookies.size === 0) return undefined;
    return Array.from(this.cookies.entries())
      .map(([name, value]) => `${name}=${value}`)
      .join("; ");
  }

  async request(path: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    const cookieHeader = this.getCookieHeader();
    if (cookieHeader) {
      headers.set("Cookie", cookieHeader);
    }
    const response = await fetch(`${BASE_URL}${path}`, {
      ...init,
      headers,
      redirect: "manual",
    });
    this.updateCookiesFromResponse(response);
    return response;
  }
}

function generateRuntimePassword(): string {
  return `${randomBytes(20).toString("base64url")}!Aa1`;
}

function createPublishableClient(): SupabaseClient {
  const { supabaseUrl, supabaseAnonKey } = getPublicEnv();
  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

async function signInWithPublishableKey(
  email: string,
  password: string
): Promise<{ client: SupabaseClient; accessToken: string }> {
  const client = createPublishableClient();
  const { data, error } = await client.auth.signInWithPassword({
    email,
    password,
  });
  if (error || !data.session?.access_token) {
    throw new Error(
      `Direct Supabase publishable sign-in failed for ${email}: ${error?.message ?? "no session"}`
    );
  }
  return { client, accessToken: data.session.access_token };
}

async function ensureConfirmedTestUser(params: {
  email: string;
  fullName: string;
  password: string;
}): Promise<string> {
  const admin = createSupabaseAdminClient();
  const { data: created, error: createError } =
    await admin.auth.admin.createUser({
      email: params.email,
      password: params.password,
      email_confirm: true,
      user_metadata: { full_name: params.fullName },
    });

  if (!createError && created.user) {
    await ensureUserProfile({
      userId: created.user.id,
      email: params.email,
      fullName: params.fullName,
    });
    return created.user.id;
  }

  const { data: listed, error: listError } = await admin.auth.admin.listUsers({
    page: 1,
    perPage: 1000,
  });
  if (listError) {
    throw new Error(`Failed to list users for test setup: ${listError.message}`);
  }

  const existing = listed.users.find(
    (u) => u.email?.toLowerCase() === params.email.toLowerCase()
  );
  if (!existing) {
    throw new Error(
      `Failed to create or locate test user ${params.email}: ${createError?.message ?? "unknown error"}`
    );
  }

  const { error: updateError } = await admin.auth.admin.updateUserById(
    existing.id,
    {
      password: params.password,
      email_confirm: true,
      user_metadata: { full_name: params.fullName },
    }
  );
  if (updateError) {
    throw new Error(
      `Failed to reset test user ${params.email}: ${updateError.message}`
    );
  }

  await ensureUserProfile({
    userId: existing.id,
    email: params.email,
    fullName: params.fullName,
  });

  return existing.id;
}

async function loginClient(
  client: CookieHttpClient,
  email: string,
  password: string
) {
  const res = await client.request("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (res.status !== 200) {
    const body = await res.text();
    throw new Error(`Login failed for ${email} (${res.status}): ${body}`);
  }
}

async function findAuditLogs(filters: {
  action: AuditAction;
  actorId?: string;
  documentId?: string;
  targetUserId?: string;
  sinceIso: string;
}): Promise<AuditLog[]> {
  const admin = createSupabaseAdminClient();
  let query = admin
    .from("audit_logs")
    .select("*")
    .eq("action", filters.action)
    .gte("created_at", filters.sinceIso)
    .order("created_at", { ascending: false });

  if (filters.actorId) {
    query = query.eq("actor_id", filters.actorId);
  }
  if (filters.documentId) {
    query = query.eq("document_id", filters.documentId);
  }
  if (filters.targetUserId) {
    query = query.eq("target_user_id", filters.targetUserId);
  }

  const { data, error } = await query.returns<AuditLog[]>();
  if (error) {
    throw new Error(`Audit query failed: ${error.message}`);
  }
  return data ?? [];
}

function assertNoSignedOrStorageUrl(value: string, context: string) {
  const lower = value.toLowerCase();
  expect(lower, `${context} leaked signed URL token`).not.toContain("/storage/v1/object/sign/");
  expect(lower, `${context} leaked storage URL`).not.toContain(".supabase.co/storage/");
  expect(lower, `${context} leaked createsignedurl`).not.toContain("createsignedurl");
}

function assertValidAuditActorAndTimestamp(log: AuditLog, expectedActorId: string) {
  expect(log.actor_id).toBe(expectedActorId);
  expect(log.actor_email).toBeTruthy();
  const parsedTime = Date.parse(log.created_at);
  expect(Number.isNaN(parsedTime)).toBe(false);
}

describe("TrustVault Security & Direct-Attack Integration Tests", () => {
  const ownerClient = new CookieHttpClient();
  const recipientClient = new CookieHttpClient();
  const outsiderClient = new CookieHttpClient();
  const anonClient = new CookieHttpClient();

  let ownerSupabase!: SupabaseClient;
  let recipientSupabase!: SupabaseClient;
  let outsiderSupabase!: SupabaseClient;
  let anonSupabase!: SupabaseClient;

  let recipientAccessToken = "";
  let outsiderAccessToken = "";

  let ownerId = "";
  let recipientId = "";
  let outsiderId = "";
  let registeredThrowawayUserId = "";

  let uploadedDocId = "";
  let uploadedDocTitle = "TV Security Integration Test Doc";
  let uploadedStoragePath = "";
  let shareId = "";
  let testStartIso = "";

  const rogueDocIdsToCleanup: string[] = [];

  const sampleText =
    "TrustVault Automated Security Test Document Payload (Confidential)";

  beforeAll(async () => {
    testStartIso = new Date(Date.now() - 2000).toISOString();

    const ownerPassword = generateRuntimePassword();
    const recipientPassword = generateRuntimePassword();
    const outsiderPassword = generateRuntimePassword();

    [ownerId, recipientId, outsiderId] = await Promise.all([
      ensureConfirmedTestUser({
        ...TEST_USERS.owner,
        password: ownerPassword,
      }),
      ensureConfirmedTestUser({
        ...TEST_USERS.recipient,
        password: recipientPassword,
      }),
      ensureConfirmedTestUser({
        ...TEST_USERS.outsider,
        password: outsiderPassword,
      }),
    ]);

    await Promise.all([
      loginClient(ownerClient, TEST_USERS.owner.email, ownerPassword),
      loginClient(recipientClient, TEST_USERS.recipient.email, recipientPassword),
      loginClient(outsiderClient, TEST_USERS.outsider.email, outsiderPassword),
    ]);

    const [ownerDirect, recipientDirect, outsiderDirect] = await Promise.all([
      signInWithPublishableKey(TEST_USERS.owner.email, ownerPassword),
      signInWithPublishableKey(TEST_USERS.recipient.email, recipientPassword),
      signInWithPublishableKey(TEST_USERS.outsider.email, outsiderPassword),
    ]);

    ownerSupabase = ownerDirect.client;
    recipientSupabase = recipientDirect.client;
    outsiderSupabase = outsiderDirect.client;
    anonSupabase = createPublishableClient();

    recipientAccessToken = recipientDirect.accessToken;
    outsiderAccessToken = outsiderDirect.accessToken;
  });

  afterAll(async () => {
    const admin = createSupabaseAdminClient();

    for (const rogueId of rogueDocIdsToCleanup) {
      await admin.from("documents").delete().eq("id", rogueId);
    }

    if (uploadedDocId) {
      const { error: docDelErr } = await admin
        .from("documents")
        .delete()
        .eq("id", uploadedDocId);
      if (docDelErr) {
        console.warn(
          `[Cleanup] Could not delete test document ${uploadedDocId}: ${docDelErr.message}`
        );
      }
    }

    if (uploadedStoragePath) {
      const { error: storageDelErr } = await admin.storage
        .from(STORAGE_BUCKET)
        .remove([uploadedStoragePath]);
      if (storageDelErr) {
        console.warn(
          `[Cleanup] Could not remove test storage object ${uploadedStoragePath}: ${storageDelErr.message}`
        );
      }
    }

    for (const [label, userId] of [
      ["owner", ownerId],
      ["recipient", recipientId],
      ["outsider", outsiderId],
      ["registered-throwaway", registeredThrowawayUserId],
    ] as const) {
      if (!userId) continue;
      const { error } = await admin.auth.admin.deleteUser(userId);
      if (error) {
        console.warn(
          `[Cleanup] Preserved test user (${label}) because deletion is blocked by immutable audit_logs: ${error.message}`
        );
      }
    }
  });

  async function assertDirectStorageDenied(stage: string) {
    const { supabaseUrl } = getPublicEnv();

    const { data: bucket, error: bucketErr } =
      await createSupabaseAdminClient().storage.getBucket(STORAGE_BUCKET);
    expect(bucketErr, `${stage}: getBucket error`).toBeNull();
    expect(bucket?.public, `${stage}: bucket must be private`).toBe(false);

    const publicUrlRes = await fetch(
      `${supabaseUrl}/storage/v1/object/public/${STORAGE_BUCKET}/${uploadedStoragePath}`
    );
    expect(
      publicUrlRes.ok,
      `${stage}: public Storage URL must not succeed (got ${publicUrlRes.status})`
    ).toBe(false);

    for (const [label, token, client] of [
      ["recipient", recipientAccessToken, recipientSupabase],
      ["outsider", outsiderAccessToken, outsiderSupabase],
      ["anon", "", anonSupabase],
    ] as const) {
      const { data: dlData, error: dlErr } = await client.storage
        .from(STORAGE_BUCKET)
        .download(uploadedStoragePath);
      expect(dlData, `${stage} (${label}): storage.download must return null`).toBeNull();
      expect(dlErr, `${stage} (${label}): storage.download must error`).not.toBeNull();

      const { data: signData, error: signErr } = await client.storage
        .from(STORAGE_BUCKET)
        .createSignedUrl(uploadedStoragePath, 60);
      expect(signData, `${stage} (${label}): createSignedUrl must return null`).toBeNull();
      expect(signErr, `${stage} (${label}): createSignedUrl must error`).not.toBeNull();

      const { data: listData, error: listErr } = await client.storage
        .from(STORAGE_BUCKET)
        .list(ownerId);
      expect(
        listErr !== null || (listData?.length ?? 0) === 0,
        `${stage} (${label}): storage.list must fail or be empty`
      ).toBe(true);

      if (token) {
        const directAuthRes = await fetch(
          `${supabaseUrl}/storage/v1/object/authenticated/${STORAGE_BUCKET}/${uploadedStoragePath}`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        expect(
          directAuthRes.ok,
          `${stage} (${label}): direct authenticated Storage URL must fail (got ${directAuthRes.status})`
        ).toBe(false);
      }
    }
  }

  it("1. Owner uploads a document and records exactly one document_upload audit entry", async () => {
    const formData = new FormData();
    const file = new File([sampleText], "tv-security-test.txt", {
      type: "text/plain",
    });
    formData.append("file", file);
    formData.append("title", uploadedDocTitle);
    formData.append("description", "Automated security test artifact");

    const response = await ownerClient.request("/api/documents/upload", {
      method: "POST",
      body: formData,
    });
    expect(response.status).toBe(201);

    const rawBody = await response.text();
    assertNoSignedOrStorageUrl(rawBody, "POST /api/documents/upload");
    const payload = JSON.parse(rawBody);
    expect(payload.document?.id).toBeTruthy();
    uploadedDocId = payload.document.id;
    uploadedStoragePath = payload.document.storage_path;

    const logs = await findAuditLogs({
      action: "document_upload",
      actorId: ownerId,
      documentId: uploadedDocId,
      sinceIso: testStartIso,
    });
    expect(logs.length).toBe(1);
    assertValidAuditActorAndTimestamp(logs[0], ownerId);
  });

  it("2. Direct Storage access before share is denied for recipient, outsider, and anon (bucket is private, no public URLs)", async () => {
    await assertDirectStorageDenied("before-share");
  });

  it("3. Owner shares the document with recipient as View-only and logs exactly one document_share audit entry", async () => {
    const response = await ownerClient.request("/api/shares", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        documentId: uploadedDocId,
        recipientEmail: TEST_USERS.recipient.email,
        permission: "view",
      }),
    });
    expect(response.status).toBe(201);

    const rawBody = await response.text();
    assertNoSignedOrStorageUrl(rawBody, "POST /api/shares");
    const payload = JSON.parse(rawBody);
    expect(payload.share?.id).toBeTruthy();
    expect(payload.share.can_view).toBe(true);
    expect(payload.share.can_download).toBe(false);
    expect(payload.share.revoked_at).toBeNull();
    shareId = payload.share.id;

    const logs = await findAuditLogs({
      action: "document_share",
      actorId: ownerId,
      documentId: uploadedDocId,
      targetUserId: recipientId,
      sinceIso: testStartIso,
    });
    expect(logs.length).toBe(1);
    assertValidAuditActorAndTimestamp(logs[0], ownerId);
    expect(logs[0].details?.permission).toBe("view");
  });

  it("4. Direct Storage access while share is active is still denied for recipient and outsider", async () => {
    await assertDirectStorageDenied("after-share");
  });

  it("5. Direct Supabase REST attack: View-only recipient cannot update or insert document_shares to escalate or self-share", async () => {
    const { data: escData, error: escErr } = await recipientSupabase
      .from("document_shares")
      .update({ can_download: true })
      .eq("id", shareId)
      .select("*");
    expect(
      escErr !== null || (escData?.length ?? 0) === 0,
      "Recipient must not be able to update document_shares.can_download"
    ).toBe(true);

    const { data: verifyShare } = await createSupabaseAdminClient()
      .from("document_shares")
      .select("can_download")
      .eq("id", shareId)
      .single();
    expect(verifyShare?.can_download).toBe(false);

    const { error: insertSpoofOwnerErr } = await recipientSupabase
      .from("document_shares")
      .insert({
        document_id: uploadedDocId,
        owner_id: ownerId,
        shared_with_user_id: outsiderId,
        can_view: true,
        can_download: true,
      });
    expect(insertSpoofOwnerErr).not.toBeNull();

    const { error: insertSelfErr } = await recipientSupabase
      .from("document_shares")
      .insert({
        document_id: uploadedDocId,
        owner_id: recipientId,
        shared_with_user_id: recipientId,
        can_view: true,
        can_download: true,
      });
    expect(insertSelfErr).not.toBeNull();

    const { error: insertAsOwnerErr } = await recipientSupabase
      .from("document_shares")
      .insert({
        document_id: uploadedDocId,
        owner_id: recipientId,
        shared_with_user_id: outsiderId,
        can_view: true,
        can_download: true,
      });
    expect(insertAsOwnerErr).not.toBeNull();

    const { data: delData, error: delErr } = await recipientSupabase
      .from("document_shares")
      .delete()
      .eq("id", shareId)
      .select("*");
    expect(
      delErr !== null || (delData?.length ?? 0) === 0,
      "Recipient must not be able to delete document_shares"
    ).toBe(true);
  });

  it("6. Direct Supabase REST attack: recipient and outsider cannot insert, update (including owner_id), or delete rows in documents", async () => {
    const admin = createSupabaseAdminClient();

    for (const [label, client, attackerId] of [
      ["recipient", recipientSupabase, recipientId],
      ["outsider", outsiderSupabase, outsiderId],
    ] as const) {
      const { data: updOwnerData, error: updOwnerErr } = await client
        .from("documents")
        .update({ owner_id: attackerId })
        .eq("id", uploadedDocId)
        .select("*");
      expect(
        updOwnerErr !== null || (updOwnerData?.length ?? 0) === 0,
        `${label}: must not hijack document owner_id`
      ).toBe(true);

      const { data: updTitleData, error: updTitleErr } = await client
        .from("documents")
        .update({ title: "Tampered Title" })
        .eq("id", uploadedDocId)
        .select("*");
      expect(
        updTitleErr !== null || (updTitleData?.length ?? 0) === 0,
        `${label}: must not update document title`
      ).toBe(true);

      const { data: delDocData, error: delDocErr } = await client
        .from("documents")
        .delete()
        .eq("id", uploadedDocId)
        .select("*");
      expect(
        delDocErr !== null || (delDocData?.length ?? 0) === 0,
        `${label}: must not delete owner document`
      ).toBe(true);

      const { error: insSpoofOwnerErr } = await client.from("documents").insert({
        owner_id: ownerId,
        title: "Spoofed Doc",
        description: "",
        original_filename: "spoof.txt",
        storage_path: `${ownerId}/${randomUUID()}-spoof.txt`,
        mime_type: "text/plain",
        size_bytes: 12,
        sha256_hash: "a".repeat(64),
      });
      expect(
        insSpoofOwnerErr,
        `${label}: must not insert document with owner_id=${ownerId}`
      ).not.toBeNull();

      const rogueDocId = randomUUID();
      const { data: insSelfData, error: insSelfErr } = await client
        .from("documents")
        .insert({
          id: rogueDocId,
          owner_id: attackerId,
          title: "Direct DB Bypass Doc",
          description: "",
          original_filename: "bypass.txt",
          storage_path: `${attackerId}/${rogueDocId}-bypass.txt`,
          mime_type: "text/plain",
          size_bytes: 12,
          sha256_hash: "b".repeat(64),
        })
        .select("id");
      if (insSelfData && insSelfData.length > 0) {
        rogueDocIdsToCleanup.push(rogueDocId);
      }
      expect(
        insSelfErr,
        `${label}: direct REST INSERT into documents bypassing app must be refused`
      ).not.toBeNull();
    }

    const { data: checkDoc } = await admin
      .from("documents")
      .select("owner_id, title")
      .eq("id", uploadedDocId)
      .single();
    expect(checkDoc?.owner_id).toBe(ownerId);
    expect(checkDoc?.title).toBe(uploadedDocTitle);
  });

  it("7. Recipient can view inline (1 document_view log), but download is blocked (403, 1 access_denied log) and no signed URL is exposed", async () => {
    const viewRes = await recipientClient.request(
      `/api/documents/${uploadedDocId}/download?disposition=inline`
    );
    expect(viewRes.status).toBe(200);
    expect(viewRes.headers.get("content-disposition")).toContain("inline");
    assertNoSignedOrStorageUrl(
      JSON.stringify(Object.fromEntries(viewRes.headers.entries())),
      "inline view headers"
    );
    expect(await viewRes.text()).toBe(sampleText);

    const viewLogs = await findAuditLogs({
      action: "document_view",
      actorId: recipientId,
      documentId: uploadedDocId,
      sinceIso: testStartIso,
    });
    expect(viewLogs.length).toBe(1);
    assertValidAuditActorAndTimestamp(viewLogs[0], recipientId);

    const beforeDenied = await findAuditLogs({
      action: "access_denied",
      actorId: recipientId,
      documentId: uploadedDocId,
      sinceIso: testStartIso,
    });

    const downloadRes = await recipientClient.request(
      `/api/documents/${uploadedDocId}/download`
    );
    expect(downloadRes.status).toBe(403);
    assertNoSignedOrStorageUrl(await downloadRes.text(), "blocked download body");

    const afterDenied = await findAuditLogs({
      action: "access_denied",
      actorId: recipientId,
      documentId: uploadedDocId,
      sinceIso: testStartIso,
    });
    expect(afterDenied.length).toBe(beforeDenied.length + 1);
    expect(afterDenied[0].details?.attempted_action).toBe("document_download");
    expect(afterDenied[0].details?.reason).toBe("insufficient_share_permission");
  });

  it("8. Owner upgrades recipient to View + Download (1 permission_update log); recipient download succeeds (1 document_download log)", async () => {
    const upgradeRes = await ownerClient.request(`/api/shares/${shareId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ permission: "view_download" }),
    });
    expect(upgradeRes.status).toBe(200);
    const upgradeData = await upgradeRes.json();
    expect(upgradeData.share.can_download).toBe(true);

    const permLogs = await findAuditLogs({
      action: "permission_update",
      actorId: ownerId,
      documentId: uploadedDocId,
      targetUserId: recipientId,
      sinceIso: testStartIso,
    });
    expect(permLogs.length).toBe(1);
    assertValidAuditActorAndTimestamp(permLogs[0], ownerId);

    const downloadRes = await recipientClient.request(
      `/api/documents/${uploadedDocId}/download`
    );
    expect(downloadRes.status).toBe(200);
    expect(downloadRes.headers.get("content-disposition")).toContain("attachment");
    assertNoSignedOrStorageUrl(
      JSON.stringify(Object.fromEntries(downloadRes.headers.entries())),
      "authorized download headers"
    );
    expect(await downloadRes.text()).toBe(sampleText);

    const downloadLogs = await findAuditLogs({
      action: "document_download",
      actorId: recipientId,
      documentId: uploadedDocId,
      sinceIso: testStartIso,
    });
    expect(downloadLogs.length).toBe(1);
    assertValidAuditActorAndTimestamp(downloadLogs[0], recipientId);
  });

  it("9. Owner revokes access (1 access_revoke log); recipient view, download, and direct Storage access are blocked immediately", async () => {
    const revokeRes = await ownerClient.request(`/api/shares/${shareId}`, {
      method: "DELETE",
    });
    expect(revokeRes.status).toBe(200);
    const revokeData = await revokeRes.json();
    expect(revokeData.share.revoked_at).toBeTruthy();

    const revokeLogs = await findAuditLogs({
      action: "access_revoke",
      actorId: ownerId,
      documentId: uploadedDocId,
      targetUserId: recipientId,
      sinceIso: testStartIso,
    });
    expect(revokeLogs.length).toBe(1);
    assertValidAuditActorAndTimestamp(revokeLogs[0], ownerId);

    const beforeDenied = await findAuditLogs({
      action: "access_denied",
      actorId: recipientId,
      documentId: uploadedDocId,
      sinceIso: testStartIso,
    });

    const viewAfterRevoke = await recipientClient.request(
      `/api/documents/${uploadedDocId}/download?disposition=inline`
    );
    expect(viewAfterRevoke.status).toBe(403);
    assertNoSignedOrStorageUrl(
      await viewAfterRevoke.text(),
      "revoked view response"
    );

    const downloadAfterRevoke = await recipientClient.request(
      `/api/documents/${uploadedDocId}/download`
    );
    expect(downloadAfterRevoke.status).toBe(403);
    assertNoSignedOrStorageUrl(
      await downloadAfterRevoke.text(),
      "revoked download response"
    );

    const sharedAfterRevoke = await recipientClient.request(
      "/api/shares?scope=received"
    );
    expect(sharedAfterRevoke.status).toBe(200);
    const sharedText = await sharedAfterRevoke.text();
    assertNoSignedOrStorageUrl(sharedText, "/api/shares?scope=received");
    const sharedJson = JSON.parse(sharedText);
    expect(
      (sharedJson.items as Array<{ document_id: string }>).some(
        (i) => i.document_id === uploadedDocId
      )
    ).toBe(false);

    const afterDenied = await findAuditLogs({
      action: "access_denied",
      actorId: recipientId,
      documentId: uploadedDocId,
      sinceIso: testStartIso,
    });
    expect(afterDenied.length).toBe(beforeDenied.length + 2);
    expect(afterDenied[0].details?.reason).toBe("share_revoked");
    expect(afterDenied[1].details?.reason).toBe("share_revoked");

    await assertDirectStorageDenied("after-revoke");

    const { data: revokedShareRows } = await recipientSupabase
      .from("document_shares")
      .select("*")
      .eq("id", shareId);
    expect(revokedShareRows?.length ?? 0).toBe(0);

    const { data: revokedDocRows } = await recipientSupabase
      .from("documents")
      .select("*")
      .eq("id", uploadedDocId);
    expect(revokedDocRows?.length ?? 0).toBe(0);
  });

  it("10. Direct Supabase REST attack & API check: outsider sees nothing unauthorized in documents, document_shares, audit_logs, or profiles", async () => {
    const { data: directDocs, error: docsErr } = await outsiderSupabase
      .from("documents")
      .select("*");
    expect(docsErr).toBeNull();
    expect(
      (directDocs ?? []).some(
        (d: { id: string; owner_id: string }) =>
          d.id === uploadedDocId || d.owner_id === ownerId
      )
    ).toBe(false);

    const { data: directShares, error: sharesErr } = await outsiderSupabase
      .from("document_shares")
      .select("*");
    expect(sharesErr).toBeNull();
    expect(
      (directShares ?? []).some(
        (s: { id: string; document_id: string; owner_id: string }) =>
          s.id === shareId ||
          s.document_id === uploadedDocId ||
          s.owner_id === ownerId
      )
    ).toBe(false);

    const { data: directAudit, error: auditErr } = await outsiderSupabase
      .from("audit_logs")
      .select("*");
    expect(auditErr).toBeNull();
    expect(
      (directAudit ?? []).some(
        (l: AuditLog) =>
          l.actor_id !== outsiderId &&
          (l.document_id === uploadedDocId ||
            l.actor_id === ownerId ||
            l.actor_id === recipientId ||
            l.document_owner_id === ownerId)
      )
    ).toBe(false);

    const { data: directProfiles, error: profErr } = await outsiderSupabase
      .from("profiles")
      .select("*");
    expect(profErr).toBeNull();
    expect(
      (directProfiles ?? []).every((p: { id: string }) => p.id === outsiderId)
    ).toBe(true);

    const viewRes = await outsiderClient.request(
      `/api/documents/${uploadedDocId}/download?disposition=inline`
    );
    expect(viewRes.status).toBe(403);

    const downloadRes = await outsiderClient.request(
      `/api/documents/${uploadedDocId}/download`
    );
    expect(downloadRes.status).toBe(403);

    const outsiderDenied = await findAuditLogs({
      action: "access_denied",
      actorId: outsiderId,
      documentId: uploadedDocId,
      sinceIso: testStartIso,
    });
    expect(outsiderDenied.length).toBe(2);

    const myDocsRes = await outsiderClient.request("/api/documents");
    expect(myDocsRes.status).toBe(200);
    const myDocs = await myDocsRes.json();
    expect(
      (myDocs.documents as Array<{ id: string }>).some(
        (d) => d.id === uploadedDocId
      )
    ).toBe(false);

    const sharedRes = await outsiderClient.request("/api/shares?scope=received");
    expect(sharedRes.status).toBe(200);
    const sharedData = await sharedRes.json();
    expect(
      (sharedData.items as Array<{ document_id: string }>).some(
        (item) => item.document_id === uploadedDocId
      )
    ).toBe(false);

    const ownedSharesRes = await outsiderClient.request("/api/shares?scope=owned");
    expect(ownedSharesRes.status).toBe(200);
    const ownedShares = await ownedSharesRes.json();
    expect(
      (ownedShares.shares as Array<{ document_id: string }>).some(
        (s) => s.document_id === uploadedDocId
      )
    ).toBe(false);

    const auditRes = await outsiderClient.request("/api/audit");
    expect(auditRes.status).toBe(200);
    const auditData = await auditRes.json();
    const leakedOwnerEvents = (auditData.logs as AuditLog[]).filter(
      (log) => log.document_id === uploadedDocId && log.actor_id !== outsiderId
    );
    expect(leakedOwnerEvents.length).toBe(0);
  });

  it("11. Non-owners (recipient and outsider) are refused by share, permission-change, revoke, and delete routes using owner's document id", async () => {
    for (const [client, userId] of [
      [recipientClient, recipientId],
      [outsiderClient, outsiderId],
    ] as const) {
      const beforeDenied = await findAuditLogs({
        action: "access_denied",
        actorId: userId,
        documentId: uploadedDocId,
        sinceIso: testStartIso,
      });

      const shareRes = await client.request("/api/shares", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentId: uploadedDocId,
          recipientEmail: TEST_USERS.outsider.email,
          permission: "view",
        }),
      });
      expect(shareRes.status).toBe(403);

      const patchShareRes = await client.request(`/api/shares/${shareId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ permission: "view_download" }),
      });
      expect(patchShareRes.status).toBe(403);

      const patchDocIdRes = await client.request(`/api/shares/${uploadedDocId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ permission: "view_download" }),
      });
      expect([403, 404]).toContain(patchDocIdRes.status);

      const revokeShareRes = await client.request(`/api/shares/${shareId}`, {
        method: "DELETE",
      });
      expect(revokeShareRes.status).toBe(403);

      const revokeDocIdRes = await client.request(
        `/api/shares/${uploadedDocId}`,
        { method: "DELETE" }
      );
      expect([403, 404]).toContain(revokeDocIdRes.status);

      const deleteDocRes = await client.request(
        `/api/documents/${uploadedDocId}`,
        { method: "DELETE" }
      );
      expect(deleteDocRes.status).toBe(403);

      const afterDenied = await findAuditLogs({
        action: "access_denied",
        actorId: userId,
        documentId: uploadedDocId,
        sinceIso: testStartIso,
      });
      expect(afterDenied.length).toBe(beforeDenied.length + 4);
    }
  });

  it("12. Audit logs cannot be inserted, updated, or deleted via API or directly in Supabase by any role", async () => {
    const deleteRes = await ownerClient.request("/api/audit", {
      method: "DELETE",
    });
    expect(deleteRes.status).toBe(405);

    const patchRes = await ownerClient.request("/api/audit", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "tampered" }),
    });
    expect(patchRes.status).toBe(405);

    const existingLogs = await findAuditLogs({
      action: "document_upload",
      actorId: ownerId,
      documentId: uploadedDocId,
      sinceIso: testStartIso,
    });
    expect(existingLogs.length).toBe(1);
    const targetLogId = existingLogs[0].id;

    for (const [label, client, actorId] of [
      ["owner", ownerSupabase, ownerId],
      ["recipient", recipientSupabase, recipientId],
      ["outsider", outsiderSupabase, outsiderId],
      ["anon", anonSupabase, null],
    ] as const) {
      const { error: insErr } = await client.from("audit_logs").insert({
        actor_id: actorId,
        actor_email: `${label}@example.com`,
        action: "auth_login",
        details: { forged: true },
      });
      expect(insErr, `${label} must not insert audit_logs`).not.toBeNull();

      const { data: updData, error: updErr } = await client
        .from("audit_logs")
        .update({ actor_email: "tampered@example.com" })
        .eq("id", targetLogId)
        .select("*");
      expect(
        updErr !== null || (updData?.length ?? 0) === 0,
        `${label} must not update audit_logs`
      ).toBe(true);

      const { data: delData, error: delErr } = await client
        .from("audit_logs")
        .delete()
        .eq("id", targetLogId)
        .select("*");
      expect(
        delErr !== null || (delData?.length ?? 0) === 0,
        `${label} must not delete audit_logs`
      ).toBe(true);
    }

    const admin = createSupabaseAdminClient();
    const { error: adminUpdateErr } = await admin
      .from("audit_logs")
      .update({ actor_email: "tampered@example.com" })
      .eq("id", targetLogId);
    expect(adminUpdateErr).not.toBeNull();

    const { error: adminDeleteErr } = await admin
      .from("audit_logs")
      .delete()
      .eq("id", targetLogId);
    expect(adminDeleteErr).not.toBeNull();
  });

  it("13. Unauthenticated requests to document, download, share, and audit APIs are rejected with 401", async () => {
    const endpoints: Array<[string, RequestInit?]> = [
      ["/api/documents"],
      ["/api/documents/upload", { method: "POST" }],
      [`/api/documents/${uploadedDocId}`, { method: "DELETE" }],
      [`/api/documents/${uploadedDocId}/download`],
      [`/api/documents/${uploadedDocId}/download?disposition=inline`],
      ["/api/shares"],
      [
        "/api/shares",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            documentId: uploadedDocId,
            recipientEmail: TEST_USERS.outsider.email,
            permission: "view",
          }),
        },
      ],
      [
        `/api/shares/${shareId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ permission: "view" }),
        },
      ],
      [`/api/shares/${shareId}`, { method: "DELETE" }],
      ["/api/audit"],
    ];

    for (const [path, init] of endpoints) {
      const res = await anonClient.request(path, init);
      expect(res.status, `Expected 401 for ${init?.method ?? "GET"} ${path}`).toBe(
        401
      );
    }
  });

  it("14. Owner deletes document (1 document_delete audit entry) and login/lifecycle events are visible on Audit History page to the right users", async () => {
    for (const userId of [ownerId, recipientId, outsiderId]) {
      const loginLogs = await findAuditLogs({
        action: "auth_login",
        actorId: userId,
        sinceIso: testStartIso,
      });
      expect(loginLogs.length).toBe(1);
      assertValidAuditActorAndTimestamp(loginLogs[0], userId);
    }

    const deleteRes = await ownerClient.request(
      `/api/documents/${uploadedDocId}`,
      { method: "DELETE" }
    );
    expect(deleteRes.status).toBe(200);

    const deleteLogs = await findAuditLogs({
      action: "document_delete",
      actorId: ownerId,
      documentId: uploadedDocId,
      sinceIso: testStartIso,
    });
    expect(deleteLogs.length).toBe(1);
    assertValidAuditActorAndTimestamp(deleteLogs[0], ownerId);

    // Owner Audit History API & SSR page visibility
    const [ownerAuditApi, ownerAuditPage] = await Promise.all([
      ownerClient.request("/api/audit"),
      ownerClient.request("/audit"),
    ]);
    expect(ownerAuditApi.status).toBe(200);
    expect(ownerAuditPage.status).toBe(200);

    const ownerLogs = (await ownerAuditApi.json()).logs as AuditLog[];
    const ownerDocActions = new Set(
      ownerLogs
        .filter(
          (l) =>
            l.created_at >= testStartIso &&
            (l.document_id === uploadedDocId ||
              l.details?.deleted_document_id === uploadedDocId ||
              l.action === "auth_login")
        )
        .map((l) => l.action)
    );
    for (const expectedAction of [
      "auth_login",
      "document_upload",
      "document_share",
      "permission_update",
      "document_view",
      "document_download",
      "access_revoke",
      "document_delete",
    ] as const) {
      expect(
        ownerDocActions.has(expectedAction),
        `Owner Audit History missing ${expectedAction}`
      ).toBe(true);
    }
    const ownerHtml = await ownerAuditPage.text();
    expect(ownerHtml).toContain(uploadedDocTitle);
    expect(ownerHtml).toContain("Document Uploaded");
    expect(ownerHtml).toContain("Document Deleted");

    // Recipient Audit History API & SSR page visibility
    const [recipientAuditApi, recipientAuditPage] = await Promise.all([
      recipientClient.request("/api/audit"),
      recipientClient.request("/audit"),
    ]);
    expect(recipientAuditApi.status).toBe(200);
    expect(recipientAuditPage.status).toBe(200);

    const recipientLogs = (await recipientAuditApi.json()).logs as AuditLog[];
    const recipientRecent = recipientLogs.filter(
      (l) => l.created_at >= testStartIso
    );
    const recipientActions = new Set(recipientRecent.map((l) => l.action));
    expect(recipientActions.has("auth_login")).toBe(true);
    expect(recipientActions.has("document_view")).toBe(true);
    expect(recipientActions.has("document_download")).toBe(true);
    expect(recipientActions.has("document_share")).toBe(true);
    expect(recipientActions.has("access_revoke")).toBe(true);
    expect(recipientActions.has("document_upload")).toBe(false);
    expect(recipientActions.has("document_delete")).toBe(false);

    // Outsider Audit History API & SSR page visibility
    const [outsiderAuditApi, outsiderAuditPage] = await Promise.all([
      outsiderClient.request("/api/audit"),
      outsiderClient.request("/audit"),
    ]);
    expect(outsiderAuditApi.status).toBe(200);
    expect(outsiderAuditPage.status).toBe(200);
    const outsiderLogs = (await outsiderAuditApi.json()).logs as AuditLog[];
    const leakedToOutsider = outsiderLogs.filter(
      (l) =>
        l.created_at >= testStartIso &&
        l.actor_id !== outsiderId &&
        (l.document_id === uploadedDocId ||
          l.details?.deleted_document_id === uploadedDocId)
    );
    expect(leakedToOutsider.length).toBe(0);
  });

  it("15. Register writes exactly one auth_register audit entry with actor and timestamp", async () => {
    const regEmail = `tv-test-reg-${randomBytes(4).toString("hex")}@example.com`;
    const regRes = await anonClient.request("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: "TV Test Registered User",
        email: regEmail,
        password: generateRuntimePassword(),
      }),
    });
    expect(regRes.status).toBe(201);
    const regData = await regRes.json();
    registeredThrowawayUserId = regData.user.id;

    const regLogs = await findAuditLogs({
      action: "auth_register",
      actorId: registeredThrowawayUserId,
      sinceIso: testStartIso,
    });
    expect(regLogs.length).toBe(1);
    assertValidAuditActorAndTimestamp(regLogs[0], registeredThrowawayUserId);
  });
});
