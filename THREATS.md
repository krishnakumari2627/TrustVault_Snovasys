# THREATS.md

This file lists the ways I thought an attacker could get into TrustVault, how the app stops each one, and what evidence I have. I have tried to be honest about what is proven and what is not.

## How to read the evidence labels

- **Automated**: a Vitest test in the `tests/` folder (`security.integration.test.ts`), run against my local dev server.
- **Observed**: an HTTP status I saw in the dev server log while those tests ran.
- **Manual**: something I did by hand in the browser.
- **Design**: the rule exists in the code or SQL, but I have not tested it separately.

## Architecture in one paragraph

The browser only talks to the Next.js API routes. Every route checks who is logged in, checks ownership or an active share, writes an audit entry, and only then uses the Supabase **service role key**, which lives only in a server environment variable (Vercel) and never has a `NEXT_PUBLIC_` prefix. Files are in a **private** storage bucket (`trustvault-documents`) and are streamed by the server after the checks. The app never hands out a signed or public file URL. Row Level Security is on for every table, and migration `005` removes insert, update and delete rights from the `anon` and `authenticated` database roles, so a user cannot write rows directly even with the public key and their own login.

## The hard gates

| Gate | Where it is enforced | Evidence |
|---|---|---|
| G1 No unauthorised access | Server route checks owner or active share on every view and download. RLS limits which rows a user can read. | Automated, Observed (401 and 403 in the log) |
| G2 Revoke is immediate | Revoke sets `revoked_at` on the share row. Every request re-checks the row, and no link or token is issued that could outlive it. Migration `004` hides revoked shares from the recipient. | Automated |
| G3 View-only cannot download | The download route checks the permission level on the server. The button is also hidden, but the UI is not relied on. | Automated |
| G4 Owners only | Share, change-permission, revoke and delete routes return 403 if the caller is not the owner. | Automated, Observed (403 on PATCH and DELETE of a share I did not own, and on DELETE of a document I did not own) |
| G5 Audit trail | Every action writes one `audit_logs` row from the server. The table is append-only (see threat 8). | Automated, Observed (405 on DELETE and PATCH to `/api/audit`) |

## Threats

| # | Attack | How the app stops it | Evidence |
|---|---|---|---|
| 1 | Guess or change a document id in a URL or request | Each request is checked on the server against ownership or an active share. Documents the user has no link to return an error, and RLS hides the rows. | Automated, Observed |
| 2 | Call the API with no login | Routes return 401 when there is no valid session. | Observed (401 on `/api/documents`, upload, shares and audit) |
| 3 | Call the Supabase REST API directly with the public key and a normal login | `anon` has no table privileges. `authenticated` can only read, and only rows RLS allows. Insert, update and delete are revoked (migration `005`). | Design. Direct-attack tests exist, but I have **not** re-run them since applying `005` |
| 4 | Read a file straight from Supabase Storage | The bucket is private and has no public URLs. Migration `005` adds a restrictive policy blocking `anon` and `authenticated` from that bucket. | Design. I have not re-checked the policy in the Storage dashboard |
| 5 | A view-only user downloads the file | The download route compares the share's permission level and returns 403. | Automated |
| 6 | A non-owner shares, revokes, changes permission or deletes someone else's document | The routes verify the caller owns the document. | Automated, Observed (403) |
| 7 | Keep using an old link or id after access is revoked | No signed URLs or share tokens exist. Each request re-reads the share row, and revoked rows count as no access. | Automated |
| 8 | Edit or delete audit entries | The app has no route that edits or deletes them (`DELETE` and `PATCH` on `/api/audit` return 405). The database has an immutability trigger (`trg_audit_logs_immutable`) that rejects updates. The server role can only insert and select. Migration `003` removed the foreign key so deleting a document does not try to change audit rows. | Observed (405). Trigger is Design |
| 9 | Upload abuse (huge or wrong file types) | Uploads are limited to 4 MB and to PDF, PNG, JPEG, TXT, CSV, DOCX and XLSX. A SHA-256 hash is stored for each file. | Design. I have not tested oversized or wrong-type uploads on the live site |
| 10 | Leaked secret key | `.env*` is git-ignored and I checked that `.env.local` is not tracked. The deployed site uses its own secret key (`trustvault_prod`), separate from the one used in development. | Manual check of `git ls-files` |
| 11 | Fake sign-ups or account takeover | Sign-up and login use Supabase Auth with email confirmation. I did not change its defaults. | Manual (confirmation email worked on the live site) |

## Not covered, and known risks

- **No admin role.** The brief says "owner or admin". I only built owner-only control.
- **No rate limiting.** I added none on my own routes. Only Supabase Auth's own limits apply.
- **No malware scanning** of uploaded files. File types are checked, not contents.
- **The audit trail is append-only, not cryptographically tamper-proof.** The app and a database trigger prevent edits, but someone holding the service role key or database owner access could still change rows. I did not add a hash chain.
- **Login events.** Login and register write audit entries, but I have not confirmed they appear on the Audit History page, which is focused on document events.
- **Test coverage gap.** The direct-Supabase attack tests (threats 3 and 4) were written and run before migration `005`. After applying `005` I only did a manual walk-through on the live site (upload, view, download, share, delete). I have not re-run the automated suite, because my AI agent ran out of usage quota.
- **Tests ran locally, not against the live deployment.**
