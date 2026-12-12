# TrustVault

TrustVault is a zero-trust confidential document storage and sharing platform built with **Next.js (App Router, TypeScript, Tailwind CSS)** and **Supabase (Auth, PostgreSQL with Row Level Security, and Private Storage)**. Documents remain private by default, every view and download request is verified on the server, access revocation takes effect immediately, and security events are recorded in an immutable audit trail.

---

## Features

- **Account Authentication & Session Protection**
  - Sign up (`/register`), sign in (`/login`), sign out, and inspect account security details (`/profile`).
  - Protected application routes are guarded by [src/proxy.ts](src/proxy.ts) and server-side session verification (`supabase.auth.getUser()`).
- **Confidential Document Upload (`/upload`)**
  - Supports PDF, PNG, JPEG, TXT, CSV, DOCX, and XLSX files up to 4 MB.
  - Computes a SHA-256 fingerprint on upload (with client-side preview and authoritative server-side verification).
- **My Documents (`/documents`)**
  - Lists owned documents newest first with search, SHA-256 copy, **View** (inline server stream), **Download** (attachment stream), **Share** (by email), and permanent **Delete** (removes DB record and private storage file).
- **Controlled Sharing & Access Management (`/access`)**
  - Owners share documents with other registered TrustVault users by email, choosing **View-only** or **View + Download**.
  - Owners can upgrade/downgrade permissions or revoke access immediately.
- **Shared With Me (`/shared`)**
  - Lists active documents shared with the current user, displaying the owner and granted permission level (`View-Only` vs. `View + Download`).
  - Hides download actions for View-only recipients; direct API download requests are blocked on the server.
- **Read-Only Audit History (`/audit`)**
  - Chronological, searchable, and filterable audit log showing actions performed by the user, events targeting the user, and all events on documents the user owns.
  - Strictly read-only in both the UI and API (`GET /api/audit` only).

---

## Security Design

1. **Private Storage Bucket (`trustvault-documents`)**
   - Configured with `public = false`, a 4 MB file size limit, and a strict MIME allowlist.
   - No `storage.objects` policies exist for `anon` or `authenticated`. Clients never receive direct bucket URLs or long-lived signed URLs; every byte is streamed through authenticated Next.js API routes.
2. **SHA-256 Integrity Fingerprinting**
   - Every uploaded file is hashed on the server using Node's `crypto` (`sha256_hash`) and persisted in `public.documents` alongside its metadata.
3. **Row Level Security (RLS)**
   - RLS is enabled on all public tables: `public.profiles`, `public.documents`, `public.document_shares`, and `public.audit_logs`.
   - The `anon` role has zero table access. `authenticated` users can only read/manage records permitted by ownership or active (`revoked_at IS NULL`) shares.
   - Database trigger `trg_enforce_share_owner` guarantees share ownership cannot be spoofed to target another user's document.
4. **Immutable Audit Trail**
   - `public.audit_logs` grants only `SELECT` to `authenticated` (`INSERT`/`UPDATE`/`DELETE` are revoked) and is protected by trigger `trg_audit_logs_immutable`, which blocks any `UPDATE` or `DELETE`.
   - Events logged: `auth_register`, `auth_login`, `auth_logout`, `document_upload`, `document_view`, `document_download`, `document_delete`, `document_share`, `permission_update`, `access_revoke`, and `access_denied`.
5. **Server-Side Permission Enforcement & Key Isolation**
   - Every API handler authenticates via `requireApiUser()` (`supabase.auth.getUser()`) and checks ownership or active share permissions (`can_view` / `can_download`) before accessing storage.
   - View-only recipients requesting `/api/documents/[id]/download` without `?disposition=inline` receive HTTP `403` and trigger an `access_denied` audit record.
   - Revoking a share immediately sets `revoked_at` and clears `can_view` and `can_download`, blocking subsequent view and download requests.
   - File responses include `X-Content-Type-Options: nosniff` and `Cache-Control: no-store, no-cache, must-revalidate`.
   - `SUPABASE_SERVICE_ROLE_KEY` is used exclusively in server-side code (`src/lib/env.ts` and `src/lib/supabase/admin.ts`) and never reaches client components or browser bundles.

---

## Environment Variables

Configure these variables in `.env.local` for local development and in your hosting provider's encrypted settings for deployment (names only; never commit values):

### Required
- `NEXT_PUBLIC_SUPABASE_URL` — Your Supabase project URL.
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Your Supabase public anonymous key (subject to RLS).
- `SUPABASE_SERVICE_ROLE_KEY` — Your Supabase service role key (**server-only**; never expose to the browser).

### Optional
- `NEXT_PUBLIC_APP_URL` — Canonical application base URL.

---

## Local Setup

1. **Prerequisites**
   - Node.js 20+ and `npm`
   - A Supabase project

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Apply Supabase database migrations**
   In your Supabase Dashboard → **SQL Editor**, review and run the migration files in order:
   - `supabase/migrations/001_init_trustvault.sql`
   - `supabase/migrations/002_grants.sql`
   - `supabase/migrations/003_fix_audit_document_fk.sql`
   - `supabase/migrations/004_tighten_shares_rls.sql`

4. **Configure environment variables**
   Copy `.env.example` to `.env.local` and fill in your Supabase project values.

5. **Run the development server**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) in your browser.

6. **Verification & Tests**
   ```bash
   npx tsc --noEmit
   npm run lint
   npm test
   ```
   To run the live security integration tests against a running local server on port 3000:
   ```bash
   node --env-file=.env.local ./node_modules/vitest/vitest.mjs run --config vitest.integration.config.ts
   ```

---

## Deployment

1. **Prepare Supabase**
   - Ensure all SQL migrations (`001` through `004`) have been applied to your production Supabase database.
   - Verify the `trustvault-documents` storage bucket exists and is set to **Private** (`public = false`).
   - Update Supabase **Authentication → URL Configuration** (`Site URL` and `Redirect URLs`) to match your production domain.

2. **Deploy the Next.js Application**
   - Deploy to Vercel or any Node.js hosting platform that supports Next.js App Router.
   - Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and optionally `NEXT_PUBLIC_APP_URL` in your deployment environment variables.
   - Build and start with:
     ```bash
     npm run build
     npm run start
     ```

3. **Post-Deploy Smoke Check**
   - Request `GET /api/health` and confirm it returns `"status": "ok"` and `"supabaseConfigured": true`.
   - Verify registration/login, private file upload, View-only vs. View + Download sharing, immediate revocation, and read-only audit history.
