# PROMPTS.md

How I used AI to build TrustVault, where it was wrong, and what I did about it.

## Tools I used

- **Antigravity agent (Gemini)** wrote most of the code, the migrations and the tests inside my IDE.
- **Claude** guided me step by step, read every SQL file before I ran it, and helped me debug.
- **ChatGPT** helped me plan the project at the start.

The agent never had access to my database. I ran every SQL file myself in the Supabase SQL Editor, after reading it.

## The prompts that mattered

I asked the agent to work in parts and stop after each one so I could test it:

1. **Part A:** My Documents (view, download, delete) with server-side checks and audit entries.
2. **Part B:** a read-only Audit History page.
3. **Part C:** sharing by email (view-only or view and download), Shared With Me, Access Management, immediate revoke, and `access_denied` logging.
4. **Part D:** a security review. I asked for automated tests that attack Supabase directly with the public key, because a tester could skip my app entirely.
5. **Part E:** documentation.

I always told it not to open `.env.local`, not to run SQL, and not to start or stop my dev server.

## Where the AI was wrong, and what I did

1. **No database permissions.** The first migration created the tables but never granted access to them. Sign-up and upload failed with `permission denied for table audit_logs` and then `document_shares`. I did not just retry. I queried `information_schema.role_table_grants`, which showed only REFERENCES, TRIGGER and TRUNCATE for every role. I fixed it with narrow grants (the audit table is insert and select only) and saved them as `002_grants.sql`.
2. **Deleting a document failed.** `audit_logs.document_id` had `ON DELETE SET NULL`. Deleting a document made Postgres try to update the audit rows, and my immutability trigger correctly rejected it. Migration `003` drops that foreign key, so audit rows stay unchanged and keep the document id and title.
3. **A revoked share was still readable.** During the security review the agent found that a recipient could still read their own revoked share row. Migration `004` tightened the policy so recipients only see active shares.
4. **Direct writes were possible.** The tests that attack Supabase with the public key showed that logged-in users could still write to tables directly, which would bypass my app's checks. Migration `005` revokes insert, update and delete from `anon` and `authenticated`. I read it before running it, because it could break features that write as the user. I then checked upload, view, download, share and delete on the live site.
5. **The agent got stuck.** One of its check tasks hung for about an hour. I stopped it and started a fresh chat. Later its usage quota ran out in the middle of Part C, leaving two half-written files, so I had it review them first when I continued. The quota ran out again before it could push to GitHub, so I did the push myself with git commands. I also had to point the git remote at the right repository name.

## Mistakes that were mine

- I pasted the Supabase URL with `/rest/v1/` on the end, which gave "Invalid path specified in request URL". The fix was the bare project URL.
- Vercel could not see my private GitHub repo until I changed the Vercel app's repository access on GitHub.
- I guessed the Vercel address wrong (it ended in `-steel`), so I corrected `NEXT_PUBLIC_APP_URL` and the Supabase Site URL and Redirect URLs.
- Supabase rejected a hyphen in the new secret key name, so I used an underscore (`trustvault_prod`).
- Some of my screenshots showed the first secret key, so I created a separate key for production instead of reusing it.

## What I did not finish

See the "Not covered, and known risks" section in `THREATS.md`. The main gaps are no admin role, no rate limiting, and that I have not re-run the automated direct-attack tests since applying migration `005`.

## A note on the git history

I built most of this inside the IDE and committed it in feature groups near the end, so the history is shorter than the real work. I did not change any commit dates.
