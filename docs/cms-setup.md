# CMS setup (Supabase + Vercel)

Everything here is for the **dedicated Enginious** Supabase project and the `enginious-com` Vercel project only. Never use the HR Engine or personal-site projects.
Nothing in this list changes the public domain, DNS or email. Indexing and email notifications stay **off** throughout.

> Where it says "SQL editor" it means Supabase dashboard -> SQL Editor -> New query. Paste a whole file, press Run, and read the result before moving on.

## 0. Before you apply anything: what the migrations assume, and what they can destroy

The migrations are idempotent where possible, but one of them **drops tables**, so check first.

### 0.1 Earlier migrations (prerequisites)

Apply these in order, **if they are not already applied** (the Milestone 2 files refuse to run without them and say which one is missing):

| Order | File | Provides | Needed by |
|---|---|---|---|
| 1 | `20261003000000_baseline.sql` | `cms_admins`, `is_cms_admin()`, safe default grants | roles |
| 2 | `20261003010000_enquiries.sql` | `enquiries` table | enquiries v2 |
| 3 | `20261004000000_media_assets.sql` | `media_assets` table | media storage |
| 4 | `20261004010000_clients_testimonials.sql` | the empty Milestone 1 `clients`, `client_projects`, `testimonials` tables | dropped by content (see 0.2) |
| 5 | `20261005000000_cms_roles.sql` | roles, audit log | content, media, enquiries v2 |
| 6 | `20261005010000_cms_content.sql` | content engine, redirects | import review |
| 7 | `20261005020000_media_storage.sql` | media columns, four storage buckets, policies | |
| 8 | `20261005030000_enquiries_v2.sql` | notes, attachments, notification status, rate limits | |
| 9 | `20261005040000_cms_public_helpers.sql` | public helpers | import review |
| 10 | `20261006000000_import_review.sql` | draft-only imports, reviewed publish step | |

Check what is already applied: SQL editor ->
```sql
select to_regclass('public.cms_admins') as baseline, to_regclass('public.enquiries') as enquiries,
       to_regclass('public.media_assets') as media, to_regclass('public.clients') as m1_clients,
       to_regclass('public.content_items') as m2_content;
```
A non-null value means that part exists. (If you use the Supabase CLI, `supabase migration list` shows the same.)

### 0.2 The guard on `clients`, `testimonials`, `client_projects`

`20261005010000_cms_content.sql` replaces those three Milestone 1 tables with the generic content model and therefore **drops** them. The app never wrote to them, so they should be empty. The migration **aborts, changing nothing,** if any of the three contains a row:

```
ABORTED: public.clients contains 3 row(s) and this migration would drop the table. Export the data ...
```

If you see that, do not force it. Back up (0.3), review the rows, recreate the ones you want in the CMS (Admin -> Clients / Testimonials), then empty the tables deliberately (`delete from public.testimonials; delete from public.client_projects; delete from public.clients;`) and re-run the file.
The guard protects only those three tables. Run this first to see how many rows each has:

```sql
select 'clients' as t, count(*) from public.clients
union all select 'testimonials', count(*) from public.testimonials
union all select 'client_projects', count(*) from public.client_projects;
```
(If a table does not exist, this errors for that table; that is fine and means nothing to protect.)

### 0.3 Back up and export first (do this even though the project is new)

1. **Dashboard backup.** Project -> Database -> Backups. Plan features differ; if your plan has no downloadable backup, rely on 2 and 3.
2. **Table export.** For each existing table you care about (`enquiries`, `media_assets`, `cms_admins`, `clients`, `testimonials`, `client_projects`): Table editor -> open the table -> **Export** -> *Export to CSV*. Keep the CSVs somewhere private. An empty table exports a header only; that is expected.
3. **Schema + data dump with the CLI (recommended).** With the Supabase CLI logged in and linked to the Enginious project:
   ```bash
   supabase db dump --linked -f backup-schema.sql
   supabase db dump --linked --data-only -f backup-data.sql
   ```
   Store the files outside the repository. **Never commit them**: enquiries contain personal data.
4. **Storage.** If the project already has files in Storage, download them (Storage -> bucket -> select all -> Download). The Milestone 2 migration creates new buckets and never removes existing ones.

## 1. Create or choose the dedicated Supabase project

1. Supabase dashboard -> **New project** inside the Enginious organisation (or open the existing Enginious project). Name it `enginious-website`. Choose the region closest to your audience (for the Middle East and Europe, `eu-central-1` Frankfurt is a sound choice) and generate a strong database password; store it in your password manager. It is not needed by the website.
2. Wait until the project is *Healthy*. It must not be the HR Engine project and not the juzargulamali.com project.
3. Project Settings -> **API**: note the *Project URL*, the *anon public* key and the *service_role* key. You will paste them into Vercel in step 6. **The service_role key bypasses all security. Never paste it into chat, a commit, an email or a `NEXT_PUBLIC_` variable.**

## 2. Lock down sign-ups and set the password policy first

(Do this **before** creating your user, so nobody can sign themselves up in the meantime.)

1. Authentication -> **Sign In / Providers** -> **Email**: turn **off** "Allow new users to sign up". Keep "Confirm email" on. (If the toggle is absent, look under Authentication -> Settings -> "Allow new users to sign up".)
2. Turn off every other provider you do not use (leave only Email).
3. Authentication -> **Password** (or Providers -> Email): minimum length **12**.

## 3. Create your Auth user **before** assigning the administrator role

The administrator role is a row in `public.cms_roles` that points at an **existing** Auth user. If the user does not exist first, the assignment statement affects nothing. Nobody is promoted automatically and there is no default password.

1. Authentication -> **Users** -> **Add user** -> **Create new user**.
2. Enter **your own email address** and a long, unique password (a password manager's 20+ character password is ideal). Tick **Auto Confirm User**. Press **Create user**.
3. Confirm the user appears in the list with a confirmed email. Copy nothing.
4. Only now continue to step 4 (migrations) and then step 5 (assign the role).

## 4. Apply the migrations

1. Complete section 0 (prerequisites, row counts, backup).
2. In the SQL editor, run each file of the table in 0.1 that is not applied yet, **in order, one at a time**, pasting the whole file each time. After each, read the result: `Success. No rows returned` is the normal outcome. An `ABORTED: ...` message is a guard doing its job: follow its instruction and re-run that file.
3. Check afterwards:
   - Table editor: every table in `public` shows **RLS enabled**.
   - Storage: four buckets: `media` and `documents` (public), `private` and `enquiry-attachments` (private).
   - SQL editor: `select count(*) from public.content_items;` returns `0`.

## 5. Assign the administrator role

1. Open `supabase/bootstrap-admin.sql`, replace `OWNER-EMAIL@example.com` with **the email you used in step 3**, and run it in the SQL editor.
2. The final `select` must return **exactly one row** with `role = administrator` and `disabled = false`. Zero rows means the Auth user does not exist yet (go back to step 3). Nothing else in the project can ever create an administrator except an existing administrator.
3. Do **not** invite anyone yet.

## 6. Vercel environment variables (initial, safe state)

Vercel -> project `enginious-com` -> Settings -> **Environment Variables**. Scope rules and the initial values:

| Variable | Production | Preview | Development | Initial value |
|---|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | yes | yes | yes | Project URL from step 1 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | yes | yes | anon public key |
| `SUPABASE_SERVICE_ROLE_KEY` | yes (**Sensitive**) | yes (**Sensitive**) | no | service_role key. Mark **Sensitive**; never `NEXT_PUBLIC_`. |
| `NEXT_PUBLIC_SITE_URL` | leave **unset** until launch | **never set** | no | (see below) |
| `ALLOW_INDEXING` | leave **unset** | **never set** | no | |
| `NOTIFY_PROVIDER`, `RESEND_API_KEY`, `NOTIFY_FROM`, `NOTIFY_FALLBACK_TO`, `NOTIFY_OVERRIDE_TO` | **unset** | **unset** | no | Notifications off: enquiries are stored and marked `skipped`. |
| `NEXT_PUBLIC_ANALYTICS_SRC` / `_DOMAIN` | **unset** | **unset** | no | No analytics, no consent banner. |

Why `NEXT_PUBLIC_SITE_URL` stays unset on previews: when it is set, invitation and password-reset links are built from it, so a preview's emails would point at the production site. Left unset, the links use the preview host you are on. After changing variables, **redeploy** (they apply to new deployments only).

## 7. Supabase Auth URLs for the preview

Authentication -> **URL Configuration**:

- **Site URL:** a placeholder is fine until launch; use the main Vercel project URL, for example `https://enginious-com.vercel.app` (not a domain you do not control yet). The CMS builds its own links from the host you are on; Site URL is only a fallback.
- **Redirect URLs** (add all; see `docs/environment.md` for how to confirm the real host):
  - `https://enginious-com-git-claude-milestone-2-cms-enginious.vercel.app/admin/auth/callback`
  - `https://enginious-com-git-claude-milestone-2-cms-enginious.vercel.app/admin/auth/confirm`
  - Every individual deployment gets its own hostname such as `https://enginious-ov43s1uyh-enginious.vercel.app`. To avoid adding each one, use wildcard entries:
    - `https://enginious-*-enginious.vercel.app/admin/**`
  - Later, at launch (not now): `https://<production-domain>/admin/auth/callback` and `.../admin/auth/confirm`.

The two exact paths used by the app:

| Purpose | Path | Used by |
|---|---|---|
| Invitation | `/admin/auth/callback` | invitation email -> session in the URL fragment -> "set your password" |
| Password recovery | `/admin/auth/confirm?next=/admin/set-password` | "Forgot password" email -> one-time code exchange -> "set a new password" |

**Email templates:** leave Supabase's **default** *Invite user* and *Reset password* templates for now. Custom templates that use `{{ .SiteURL }}` would send preview emails to the Site URL instead of the preview host. If you later want token-hash links, build them from `{{ .RedirectTo }}` and test them on a preview first.
**Email sending:** the built-in sender is rate-limited (a few messages an hour) and meant for testing. That is enough for the hosted checks; configure SMTP (Project Settings -> Authentication -> SMTP) before inviting the team.

## 8. First run in the admin: draft-only imports, then an explicit reviewed publish

Until you complete the reviewed step for a content type, **the public site keeps showing the built-in starter content for that type**. Importing never changes what visitors see.

1. Sign in at `/admin/login` on the preview.
2. For each type (Projects, Technologies, People, Clients, Regions, Company, Solutions, Site settings, Page search settings) open its list and press **Import starter content as drafts**. Items arrive as **drafts**; the page shows "The live site still shows the built-in starter content".
3. Open the imported items and review them: wording, facts, internal approval flags (client relationship, leadership messages), links and images. Edit what needs changing. Nothing here is public.
4. When the drafts for a type are approved, an **administrator** presses **Review and publish imported content**, ticks the confirmation and presses **Publish reviewed content**. This publishes every imported draft of that type in one all-or-nothing step and switches the live site to the CMS for that type. If any draft fails validation, nothing is published and the message names the item.
5. Until then, publishing individual items of an imported type is refused by the database ("This content type still shows the built-in starter content...").
6. Types without starter content (articles, careers, FAQs, testimonials) work immediately: items go live when published.

Import never copies the fictional sample testimonials or unapproved leadership messages.

## 9. Then
- Site settings: add confirmed social links, choose the company-profile PDF (upload it in Media first; the replacement steps are in section 18) and review the privacy-notice status.
- Regions: add the notification recipients (internal field) for each region, and the Poland contact when confirmed.
- Invite the marketing team as **Editors** (Users and access), after SMTP is configured.
- Run the hosted checks in `docs/hosted-verification.md`.

## 10. Roles

| | Administrator | Editor |
|---|---|---|
| Create, edit, preview, publish, unpublish, archive content | yes | yes |
| Media, redirects, enquiries (triage, notes, retry notification) | yes | yes |
| Delete content permanently, delete/purge enquiries | yes | no |
| Invite people, change roles, disable access, audit log | yes | no |

These limits are enforced by the database (row level security and function checks), not only by hiding buttons.

## 11. Everyday workflows

- **Draft -> publish.** Saving only changes the draft. The public page changes only when you press *Save and publish* (or *update live page*). While a published item has newer edits it shows "unpublished edits".
- **Unpublish / archive.** The item disappears from the site, the sitemap and search immediately.
- **History.** Every saved draft and every published version is kept; *Restore* puts an old version back as the new draft (the live page does not change until you publish).
- **Slug changes.** Publishing a new slug adds a 301 redirect from the old address automatically (the redirect list refreshes in the background within about a minute).
- **Order and featured.** Set in the editor or with the arrows in the list; *Apply order to live site* publishes only order/featured, not text edits.

## 12. Phase 2: deployment sequence (code first, then the two migrations, each only with the owner's approval)

### 12.1 What works before any migration
The Phase 2 code runs on the database exactly as it is today. Nothing below needs the migrations:
- Content health, the relationship audit and the repair screen. Slug history is read from version history instead of the history table.
- Link identities: a link is tied to its record when an editor chooses it, and an old slug-only link is tied on save only when version history shows the slug never belonged to another record.
- Publish safeguards, in the admin (server actions): category must be in the published list, an in-use category cannot be removed, a new or changed link must match a record.
- Uploads up to **15 MB** (the present storage limit), sent straight to storage above 4 MB. The Media page states the limit it could confirm.

What only the migrations add: the same safeguards inside the database (so they also hold for a direct database call and for two publishes at the same moment); a slug-history table that survives deleted records; the one-off identity backfill; dismissed repair proposals visible to editors as well as administrators; uploads up to 25 MB; duplicate detection by file fingerprint.

**Known gap until migration 1 is applied:** when a record was deleted and another record later took its slug, an old slug-only link to it can be recognised as reused only by an administrator (the deletion is in the audit log, which editors cannot read). After the migration this evidence is kept for everyone.

### 12.2 Order
1. **Merge and deploy the code** (PR #9). Nothing changes in the database. Check the site and the admin.
2. **Back up** (section 0.3): a full database backup or a point-in-time restore point, taken immediately before step 4.
3. **Preflight, read only:** run `supabase/preflight/phase2_preflight.sql` in the SQL editor. It is one read-only transaction and changes nothing. Keep its output. It shows how many links the backfill will tie to a record, how many it will leave for a person to decide, the live categories, the deletions that become history, the current storage limits, and totals to compare afterwards.
4. **Migration 1:** `supabase/migrations/20261217000000_relationships_publish_guards.sql`, whole file, once. It is one transaction: if any statement fails, nothing is applied.
5. **Verify migration 1** (12.4).
6. **Migration 2:** `supabase/migrations/20261217010000_media_phase2.sql`, whole file. Independent of migration 1; it can be applied later or not at all.
7. **Verify migration 2** (12.4).

The code must be deployed **before** migration 1. The older code keeps working with the migrated database, but it publishes through the same `cms_publish`, so it would show the new refusals as plain database errors.

### 12.3 What the migrations do to existing records
| | Published versions | Working copies |
|---|---|---|
| Text, titles, slugs, order, media, status, published state | unchanged | unchanged |
| Versions, "unpublished edits" state, revisions | unchanged | unchanged (the backfill is not an edit and creates no version) |
| Link identities (`ref_ids`) | added next to a slug-only link **only** when exactly one record has ever held that slug and its address was never redirected | same rule |
| Links whose slug was reused, redirected, or belongs to nothing | left exactly as they are; Content health lists them for a decision | same |
| Links that already have an identity | never touched | never touched |
| Archived records | not applicable (archived records have no live version) | **left exactly as they are**, as the preflight counts them. A restored record gets its clear links bound at its next save, or by *Bind link identities* on Content health |
| Storage limits | not content | `private` and `documents` rise to 25 MB unless already higher; the earlier values are recorded in `cms_bucket_limits_before_phase2` |
| Existing live problems (broken links, a live technology with an invalid category) | stay live and stay reported; nothing is unpublished | still saveable |

The backfill cannot change what a link means: it only records the identity of the record the link already resolves to, and only where no other reading is possible. It never rewrites the stored slug, never removes a link and never discards a draft edit. After migration 1, publishing a record is refused when it would put live a category that is not published, a new or changed link that matches nothing, or a slug-only link whose slug has had more than one owner. Unchanged links that are already live are not re-judged.

### 12.4 How to verify
After migration 1:
- Run the preflight file again. Section 6 (records, live versions, sum of versions, revisions, records with unpublished edits) must equal the output from before. In section 1 the "will be tied" rows are now "already tied".
- Open Content health: every source reads, "Unable to verify" is 0, and the relationship totals match what was shown before, with one allowed difference: a link whose slug is now known to have been reused (from the recorded deletions) moves from Valid to Ambiguous and waits for a decision.
- Open one published page that shows related projects (a technology) and confirm the list is the same as before.
- In a test draft technology, publish with a valid category (works). Do not test refusals on real records.
After migration 2:
- Media shows "up to 25 MB" as a confirmed limit; a file between 15 and 25 MB uploads; a file above 25 MB is refused before the upload starts.

### 12.5 Rollback and recovery
- **Migration 1:** the header of the file holds the rollback statements as one transaction (restores the previous `cms_publish`, removes the new functions, the history table and the policy). Content is not touched. Identities already written stay in the records and are harmless: the application keeps using them. No redeploy is needed; the app falls back to the pre-migration behaviour described in 12.1.
- **Migration 2:** the end of the file holds its rollback (fingerprint column removed, limits put back). The limits are **not** assumed to have been 15 MB: before raising anything, the migration records each bucket's limit in `public.cms_bucket_limits_before_phase2` (written once, never overwritten by a re-run, readable only by the database owner), and the rollback restores from that table. Section 5 of the preflight output shows the same values, so keep that output with the backup as a second copy; if the table were ever lost, set each bucket's `file_size_limit` back to the number printed there. Files already uploaded stay.
- **If something looks wrong with content:** nothing in either migration edits content, so first compare section 6 of the preflight. For a single record, use History in the editor. For anything wider, restore the backup from step 2.
- **Repairs made in the repair screen** are ordinary draft saves: each has a draft version to restore in the record's History, and an audit entry naming the previous version.

## 13. Phase 2 operating notes

- **Content health** (left menu and the Dashboard card). Seven queues: live website issues, draft-only issues, relationship integrity, missing content, media readiness, search and AI discovery readiness, regional completeness. Each entry says what is wrong, why it matters, whether visitors are affected and what to do, with a link to the editor. There is no score. "Unable to verify" means a table could not be read completely: reload before trusting the rest.
- **Repair links** (Content health > Relationship integrity > Review and repair). Three views: All, **Affecting visitors** (links in live versions that show nothing or may show the wrong record) and **Working copies only** (drafts; visitors not affected). Each view states how many relationships in how many records it holds; filter further by content type and classification, or search by record, old slug or replacement. Proposals exist only where the evidence is exact (the same record renamed, a single redirect, or the old address in one record's history). Similar titles are hints and must be chosen by hand. *Accept the N verified replacements in this view* selects only what the current view shows. A selection never outlives its view: changing the scope, search, content type, classification or opening *Dismissed* clears the selections the new view does not show, a notice says how many, and going back does not restore them. The review and what is sent on *Apply* contain only rows that are on screen. *Review selected changes* then lists them in three groups: published records, published records that already have unpublished edits (those edits are kept; compare before publishing), and draft-only records. On *Apply*, each accepted proposal is checked against the current evidence again, and a record someone edited in the meantime is skipped and named. Only working copies change; you publish each record yourself. To undo, open the record's History and restore the draft version named in the result and in Repair history. *Dismiss* hides an entry for every reviewer without changing the record; it returns by itself if the evidence changes, and *Dismissed* lists them with *Reconsider*.
- **Links and slug reuse.** A link stays tied to the record it was made for. If that record is deleted, the link shows nothing on the site and Content health lists it as missing; it is never handed to another record that later takes the same slug. An old text-only link whose slug has had more than one owner is listed as ambiguous and cannot be newly published until you remove it and pick the record again.
- **Technology categories.** The Technologies list shows, per category, how many published records and how many working copies use it and whether it appears on the public site: a category with no published technology is hidden there until one is published in it. "Published, working copy has no category" means visitors still see the live category; choose one before the next publish. To categorise several at once: filter by *No category*, tick the records, set the category, read the confirmation, apply (drafts only), then publish the ones you want. Nothing is categorised by name.
- **Unsaved edits.** Closing the tab, following a link and (in Chrome and Edge) Back/Forward ask before leaving. In every browser the unsaved working copy is also kept on that computer and offered the next time the record is opened.
- **Draft and live.** The editor's status line says whether the record is a draft, live, or live with unpublished edits. *Compare with the live version* lists changed fields, media and links. If publishing is refused, the reasons are listed above the buttons and the draft is still saved.
- **Lists.** Filter by status, by field value, by featured and by "has issues"; the duplicates view lists look-alikes (nothing is merged). Tick records for bulk actions: set a category/region/relationship, feature, or publish the selection. The confirmation names every record first.
- **Removing a technology category.** Site settings cannot be published without a category that published technologies still use. Move those technologies first (filter the list by the category, tick, set category, publish the selection), then remove it in Site settings and publish.
- **Media.** Search and filter the library (kind, visibility, unused, incomplete details, "marked real, possibly stock"). An asset page shows where it is used; *Replace the file* keeps every use; deleting warns when the asset is in use. The page states the upload limit it could confirm with storage: 15 MB today, 25 MB after migration 2; if storage cannot be asked, it says the limit is unconfirmed and keeps to 15 MB. A file that is too large is refused before the upload starts. Files up to 4 MB go through the server, larger ones straight to private storage with a progress bar; a failed upload can be retried and leaves nothing behind. PNG transparency and animated WebP are kept. Showroom images sit bottom centre on the stage regardless of the focal point. "Possibly stock" notes are for review only and say whether they rest on the licence/source fields or on the file name.
- **Search readiness.** Each record has a search preview. "Short answer" fields (technologies, solutions, regions) appear on the page and feed descriptions and structured data. Video structured data is emitted only when a record has a valid main video, a public card cover and a "Video date" you entered. Site settings has two separate crawler switches: AI search and answer engines, and AI model training. They state what crawlers are allowed to do; they do not promise inclusion anywhere, and they have no effect until indexing is switched on at launch (`LAUNCH.md`).

## 14. Phase 3: optional migration and operating notes

**Nothing in Phase 3 requires a migration.** Every new field is optional JSON in the existing tables; the code runs on the database as it is.

Status, 16 December 2026: Phase 3 is merged to `main` (`13599ee`) and deployed. The migration below is **applied to the hosted database and verified with the post-migration preflight by the owner (owner-reported on 16 December 2026; not independently verified by the build session)**. The steps are kept as the record of what was run and for rollback.

### 14.1 Optional migration `20261218000000_phase3_link_fields.sql` (apply only with the owner's approval)
- **What it does:** replaces one function, `public.cms_ref_fields()`, so the database's own list of link fields gains the six Phase 3 ones (project → related projects; technology → related technologies; region → technologies, team; FAQ → solutions, technologies). No table, row, policy, bucket or grant is touched.
- **Why:** the Phase 2 publish guard and identity backfill read that list. Without the migration they ignore the six new fields; the application still binds and checks them on save and publish.
- **Requires:** the Phase 2 migration `20261217000000_relationships_publish_guards.sql` (owner-reported as applied).
- **Order:** back up → run `supabase/preflight/phase3_preflight.sql` (read-only; reports the current function and how many records use the new fields) → apply the migration → verify.
- **Verify:** `select count(*) from public.cms_ref_fields();` returns **19**. Publish one technology with a related technology and confirm it goes live.
- **Rollback:** re-run the `create or replace function public.cms_ref_fields()` statement from `20261217000000_relationships_publish_guards.sql` (13 rows). No data is involved.
- **Tested locally by the build session:** `bash scripts/test/rls.sh` and `lib/cms/refs-sql.test.ts`. Applied to hosted Supabase by the owner (see the status line above).

### 14.2 Operating notes
- **Technology tags** (left menu). One list for the whole site; see `docs/content-entry-guide.md` section 1. Tag changes are part of Site settings and go public when Site settings is published.
- **Media formats** are unchanged: photographs JPEG, PNG or WebP (transparent PNG and animated WebP kept for the showroom); videos by link (YouTube, Google Drive, direct file). Gallery captions are stored on the project; focal points on the media asset.
- **Content health** adds four grouped reminders and nothing per optional field.
- **Indexing** stays disabled; FAQ structured data is emitted only for questions that are visible on the page.

### 14.3 Correction pass: no migration; what changes for people using the CMS
- **No migration and no environment change.** The correction pass adds optional fields (`project.countries`, `setting.industries`) to the existing JSON and stores an enquiry's reference project in the existing `source_path` column.
- **Deployment order:** merge the code → nothing to run. The Phase 3 migration in 14.1 is unrelated (now applied by the owner).
- **First publish of a client after deployment** needs the name permission ticked (and logo approval if a logo is filled). Clients already live stay live; Content health lists the ones without a recorded permission.
- **Industries** (left menu, under Projects): start the list from the texts already in use, then publish Site settings. Until a list exists the site behaves exactly as before.
- **Publishing Site settings publishes the lists (tags, industries, categories), not the records that use them.** A tag put on a technology is public only when both the technology and the tag list are published.
- **Verify after deployment:** open `/work?country=KSA` and `/work?country=Saudi%20Arabia` (same projects); open a case study and follow "Start a similar project" (reference block appears; do not send); open Content health (grouped lines, no flood).
- **Rollback:** revert the merge commit. The new optional fields are ignored by older code; no data needs restoring.
- **Database-level limitation:** the approval and list rules are application rules. `cms_publish` in SQL does not check them, so never publish by SQL.

## Field note: Card cover / Video poster (Projects and Technologies)
- Where: the record's Video group. Stored as `video_poster` (the name is historical; the field does not need a video).
- What it does: the picture on the listing card (Work, Technologies, regional project lists) and the still shown before the video plays.
- It works without a video. A record with a cover and no Main video shows the picture on its card, with no Preview or Play button.
- The image must be **public** in Media. A private image is ignored and the next source is used.
- If empty, the card uses, in order: the first public image in the record's media list, the YouTube or Google Drive thumbnail of the Main video, then the branded text panel.
- Content health and the editor notes use the same rule as the public card.

## Crawler tokens: what was checked (16 December 2026)
| Token | Purpose | Evidence |
|---|---|---|
| ClaudeBot, Claude-SearchBot, Claude-User | training / search / user fetch | vendor page read (Anthropic support article 8896518) |
| GPTBot, OAI-SearchBot, ChatGPT-User | training / search / user fetch | vendor page via search summary only (OpenAI bots documentation) |
| PerplexityBot, Perplexity-User | search / user fetch | via search summary (Perplexity crawlers documentation) |
| Google-Extended | training control | via search summary (Google crawling documentation) |
| meta-externalagent | training | via search summary (Meta web crawlers documentation) |
| Applebot-Extended | training control | via search summary (Apple support 119829) |
| Amazonbot | one token for answers and training | via search summary; not listed in either switch |
| CCBot, Bytespider | training | not verifiable from the build session; kept in a separate unverified list |

Open the vendor pages yourself before indexing is enabled; token names change.

## 15. Phase 4: no migration; new optional fields
Phase 4 adds four optional technology fields stored in the existing JSON data (`card_style`, `demo_type`, `demo_hidden`, `demo_media`). **No migration, no SQL and no environment variable is needed**, and nothing on the hosted database was changed. Existing records keep working; an empty selector means "Automatic". `demo_media` is a media list, so it is included in media usage and in the publish checks like any other media field. Content health gains grouped reminders for missing pictures (group "Media readiness", severity "Recommended"); they never block publishing.

## 16. Phase 5: migration `20261219000000_phase5_enquiry_brief.sql` (application merged; migration APPLIED, owner-reported 17 December 2026)
**Update, 17 December 2026 (owner-reported, not independently checked against hosted Supabase by any build session):** the owner applied this migration after a backup. Preflight before → after: reference fields 19 → 23, structured columns 0 → 8, technology limit 12 → 40, new content types allowed; content 196 records, 123 published, version sum 555; enquiries zero and fingerprint unchanged at migration; policies and editable staff columns unchanged. A regular Contact enquiry was then stored as version 2 (12 technologies, catalogue checked, reference project confirmed) and reached the CMS. Open: more than 12 selections, structured Project Brief answers, staff email agreement, real devices. Do not apply the migration again. The status below was written before the owner's action.

**Earlier status (17 December 2026): the Phase 5 application is merged to `main` (`2b3df5b`) and runs on the present schema. The migration is prepared and tested locally only. It is NOT applied to the hosted database: the owner takes the backup and applies it separately. No hosted SQL was run by the build session.** In the deployment order below, step 1 is done; steps 2 to 5 are pending.

### 16.1 Purpose
(1) Store an enquiry's full selection (up to 40 technologies), its reference project and the project-brief answers in structured fields, so `source_path` goes back to being a page address. (2) Record whether the selection could be checked against the published catalogue. (3) Allow the two new content types (`build_stage`, `finder`). (4) Tell the database about four new link fields.

### 16.2 Exact schema changes
- `public.enquiries`, new columns: `storage_version smallint not null default 1` (1 = earlier form, 2 = structured), `reference_project_id uuid`, `reference_project_slug text`, `reference_project_title text`, `reference_project_state text` (`confirmed`, `not_published`, `unchecked`), `technologies_unmatched text[] not null default '{}'`, `catalogue_checked boolean`, `brief jsonb`. Checks: state is one of the three values; a title only with a confirmed reference; `brief` is a JSON object of at most 8,000 bytes; at most 40 unmatched entries.
- `public.enquiries`: the rule `cardinality(technologies) <= 12` is replaced by `enquiries_technologies_max40` (`<= 40`).
- `public.content_items`: the allowed `type` list gains `build_stage` and `finder`.
- `public.cms_ref_fields()`: replaced, 19 → 23 rows (`technology.pairs_with`, `technology.avoid_with`, `build_stage.technologies`, `build_stage.projects`).
- Unchanged: every policy, every grant (staff can still update only `status` and `handled_by`; the new columns are written by the server only), rate limiting, attachments, notification routing. No table is dropped, no column removed, no row rewritten. The file can be run twice.

### 16.3 Effect on existing data
None. Existing enquiries receive `storage_version = 1` by default and keep their `technologies` and `source_path` exactly; the application reads them the earlier way permanently. **No backfill is needed or provided**: rewriting historical enquiries would add risk and no capability. The preflight prints a fingerprint of the existing rows that must be identical before and after.

### 16.4 Deployment order (safe in both directions)
1. **Deploy the application first.** The Phase 5 application works on the current database: it notices the missing columns on the first enquiry and stores the earlier way. In that state the Finder and Inside the Build records cannot be created yet (the CMS says the migration is needed), a 14-technology enquiry is stored exactly as today, and an enquiry with technologies sent while the catalogue is unreadable is refused with a retryable message instead of being truncated.
2. Back up (16.6), run the preflight, keep its output.
3. Apply the migration in the Supabase SQL editor (one transaction).
4. Run the preflight again and compare (16.5).
5. Within ten minutes, or on the next deployment, the application starts storing the structured form by itself. No environment variable changes.
The earlier application also runs on the new schema (it ignores the new columns), so redeploying it needs no SQL. That is application compatibility, **not** a complete operational rollback: see 16.7 for what the earlier inbox cannot show.

### 16.5 Read-only preflight and verification
`supabase/preflight/phase5_preflight.sql`: one read-only transaction, counts only, no personal data. Expected: section 1, 19 before and 23 after; section 2, 0 and 8; section 3, `<= 12` and `<= 40`; **section 4 identical before and after** (count, technologies in column, references and overflow in `source_path`, fingerprint); section 5, false and true; section 6 identical; sections 7 and 8 identical (policies; updatable columns `handled_by,status`). After the first enquiry sent from the site: `select storage_version, count(*) from public.enquiries group by 1;` shows a row with version 2.

### 16.6 Backup
Before applying: a database backup (Supabase dashboard > Database > Backups, or `pg_dump`), and at minimum an export of `public.enquiries`. Store it privately; it contains personal data.

### 16.7 Rollback
There are two different things, and only the second is complete for staff.

**A. Application rollback (redeploy the earlier application; no SQL).** Confirmed by reading the earlier application's code (`main` at `4b87c96`: inbox page, notification and `lib/enquiry.ts`); not run against a hosted project.
- *Compatibility.* The earlier application runs on the Phase 5 schema. Its own new enquiries are stored in the earlier form (`storage_version` 1) and every screen works. Historical enquiries read exactly as before.
- *Enquiries already stored in the structured form (received while the Phase 5 application ran on the migrated schema) are NOT fully visible in the earlier inbox:*
  - **Technologies:** all of them are listed (the column holds up to 40), but with no distinction between checked and unchecked. **An unchecked selection (sent while the catalogue could not be read) looks exactly like a checked one.** This is the one way the earlier application can misrepresent an enquiry.
  - **Selections that were not published:** not shown.
  - **Reference project:** not shown at all, whether confirmed, unchecked or not published (the earlier application reads it from the sent-from path, which the structured form no longer uses).
  - **Brief answers:** not shown.
  - **"Send notification again"** from the earlier inbox builds the email from the same reading, with the same gaps. Emails already sent are unaffected.
  - Name, contact details, message, files, notes, status and the first notification are complete and correct.
- So an application rollback is safe for the public site and for new enquiries, and **incomplete for staff reading structured enquiries**. Nothing is deleted: every value stays in the database.
- *How staff keep access to every detail while the earlier application is in service:* run this read-only query in the Supabase SQL editor (it changes nothing; the output contains personal data, do not paste it into documents):
  ```sql
  select reference, created_at, name, catalogue_checked, technologies, technologies_unmatched,
         reference_project_state, reference_project_slug, reference_project_title, brief
    from public.enquiries where storage_version = 2 order by created_at desc;
  ```
  `catalogue_checked = false` means the selection was never checked: treat it as the visitor's wording only.

**B. Schema rollback (`supabase/rollback/phase5_rollback.sql`, by hand).** Necessary when the earlier application will stay in service for longer than a brief emergency (so that its inbox classifies every enquiry correctly without the query above), or when the schema itself has to go back. It is not needed just to redeploy the earlier application for a short time.

*Safe sequence.*
1. Redeploy the earlier application (or leave the Phase 5 application running: it notices the missing columns on its next enquiry and stores the earlier way, in the same request).
2. Back up (16.6).
3. Choose a quiet moment and run the whole file as one execution, in a session that is not inside another transaction.
4. Read the NOTICE lines: the number converted must equal the number in the backup.
5. Only if the earlier list of content types is wanted back and the rollback said it kept the wider list: delete the `build_stage` / `finder` records in the CMS, then run `supabase/rollback/phase5_restore_content_types.sql`. (The rollback file itself cannot be run a second time: it stops with "Nothing to roll back" once the columns are gone.)
6. To go forward again: deploy the Phase 5 application, apply the migration, run `supabase/rollback/phase5_restore_from_backup.sql`, check that its two counts match, then drop the backup table.

*Concurrency and maintenance requirements.*
- The file's first statement takes an exclusive lock on the enquiries table and holds it until the end. The backup, two verifications, the conversion and the column removal all happen under that one lock, so an enquiry arriving at any moment is either backed up and converted, or stored afterwards in the earlier form. None can be converted without a backup and none is lost. Locally tested with an enquiry in flight, an enquiry arriving in the middle, and the earlier file (which did lose the backup in that case).
- If the lock is not granted within 10 seconds (a long query or an open transaction), the file stops with "lock timeout" and changes nothing. Run it again. It never waits indefinitely.
- While it runs the enquiry form and the inbox wait (expected: seconds at most for a few thousand enquiries; not measured on the hosted project). A visitor whose submission waits longer than the API allows sees the normal retry message; nothing is stored twice.
- If any backup row is missing or differs from its enquiry, the file raises "Backup verification failed", names the enquiries and changes nothing.
- No maintenance page is required. Avoid running it during a campaign or while someone is exporting enquiries.

**What the rollback backup keeps.** `public.enquiries_phase5_backup` (closed to the API: row level security on, no grants) receives, for every enquiry written in the structured form: all technologies in the visitor's order, the selections that were not published, the checked / unchecked flag, the reference project (id, slug, title, state), the brief answers (jsonb), the sent-from path, the storage version and the original message.

**What the enquiry rows look like after a schema rollback.**
- *Checked selection:* the first twelve technologies in the column, the rest and the confirmed reference project in `source_path`, exactly as the earlier application wrote them. Nothing is truncated; the earlier application and inbox read all of it.
- *Unchecked selection:* the technologies column is **emptied** and no reference is written to `source_path`, because the earlier form can only mean "checked". The whole selection and the requested reference are appended to the message as plain text labelled "NOT checked". An unchecked selection can therefore not appear verified after a schema rollback.
- *Not-published selections, a not-published reference, and the existence of brief answers* are appended to the message the same way.
- The note is appended only if the message stays within 5,000 characters; otherwise a one-line pointer to the backup table is appended; if that does not fit either, the message is left alone. The script reports each count as a NOTICE.

**What still needs the backup table.** The brief answers are readable only there (jsonb) while the schema is rolled back, and so is the structured form of everything above. The restore script puts every backed-up enquiry back exactly as it was, including the original message. Enquiries received while the schema was rolled back are in the earlier form and are not touched. The backup table contains personal data: drop it once the restore is verified, or when it is no longer needed.

The schema rollback restores the twelve-entry rule and does not restore `cms_ref_fields()` (run the statement from the Phase 3 migration again for the 19-row list). No hosted SQL has been run.

### 16.8 Local tests
`bash scripts/test/phase5-migration.sh` (throwaway database: preflight, migration twice, limits, rollback including checked, unchecked and over-long cases, migration again, restore from the backup byte-identical; the separate content-types step; then rollback concurrency: a differing backup row aborts, a lock timeout changes nothing, an enquiry in flight is backed up before conversion, an enquiry arriving mid-rollback is refused whole and then stored in the earlier form, and the same arrival against the earlier rollback file reproduces the lost backup); `npm run test:db` (permissions); `bash scripts/test/e2e.sh phase5-e2e` (the application on the new schema, on the earlier schema, during a simulated catalogue outage on both, and across the switch).

### 16.9 Operating notes
- **Experience Finder:** CMS > Experience > Experience Finder (one record) holds the answers and the switch; CMS > Experience > Finder preview and suitability shows readiness, lets you try answers against working copies or published content, and records suitability for many technologies at once (working copies only; publish the technologies to make it public).
- **Inside the Build:** CMS > Experience > Inside the Build stages; the switch, heading and introduction are in Site settings > Inside the Build.
- **Enquiry inbox:** the detail page shows the structured brief, marks what the visitor entered apart from what was verified against the CMS, flags a selection that could not be checked, and has a Print button.

## 17. Read-only check: why homepage clients do not find their projects (targeted corrections, 17 December 2026)
Run in the Supabase SQL editor. **Every statement is a `select`; nothing is changed.** It answers whether the public site shows the built-in starter clients or the CMS client records, and which stored project links reach a published project.

```sql
-- A. Is the Clients type published from the CMS? No row = the public site still shows the built-in starter list.
select type, adopted_at from public.cms_type_adoption where type in ('client', 'project') order by type;

-- B. Client records by state. "live" = published; anything else is a working copy the public site never shows.
select status, count(*) as records, count(*) filter (where published_version is not null) as live
  from public.content_items where type = 'client' group by status order by status;

-- C. The addresses of the published projects (what a stored link must reach).
select slug, title from public.content_published where type = 'project' and locale = 'en' order by slug;

-- D. For each client WORKING COPY: every stored project link, and whether it reaches a published project
--    (by bound record identity first, then by exact address, then through an enabled redirect).
select c.title as client, l.slug as stored_link,
       coalesce(p_id.slug, p_slug.slug, p_red.slug) as reaches_published_project,
       case when p_id.slug is not null then 'record identity' when p_slug.slug is not null then 'exact address'
            when p_red.slug is not null then 'redirect' else 'NOT PUBLIC' end as how
  from public.content_items c
  cross join lateral jsonb_array_elements_text(coalesce(c.draft->'projects', '[]'::jsonb)) as l(slug)
  left join public.content_published p_id   on p_id.type = 'project' and p_id.item_id::text = c.draft->'ref_ids'->'projects'->>l.slug
  left join public.content_published p_slug on p_slug.type = 'project' and p_slug.slug = l.slug and p_id.slug is null
  left join public.redirects r on r.enabled and r.source_path = '/work/' || l.slug and p_id.slug is null and p_slug.slug is null
  left join public.content_published p_red  on p_red.type = 'project' and '/work/' || p_red.slug = r.target
 where c.type = 'client' order by c.title, l.slug;
```

Reading the result:
- **A has no `client` row and B shows no live record:** the homepage is showing the starter list in `src/content/clients.ts`. Its links are plain project addresses written before the projects were renamed; only an address that still exists in C can resolve (on 17 December 2026 that was `cop30`, Global Biofuels Alliance). Editing working copies does not change the homepage until the type is published (task OWN-11).
- **D lists `NOT PUBLIC` rows:** that link will show nothing after publishing. Repair it in the record (Clients > record > Projects) or in the repair queue.
- The starter list is not corrected in code: the current project addresses live only in the hosted CMS, and matching by title is not allowed.

## 18. The company profile PDF: how to replace it (final pre-launch pass, merged in PR #22; no migration, no further code change)
The website serves the company profile at one stable address, **`/company-profile.pdf`**, and at the one historical address of the old WordPress site, **`/wp-content/uploads/2023/12/Company-profile_web.pdf`** (old links and printed material still use it). Both return the file directly (no redirect, no storage address), and the footer link "Company profile (PDF)" points at the stable address. **Which file they serve is decided only by the PUBLISHED Site settings record.** Replacing the PDF is a CMS action; nothing is redeployed.

**To publish or replace the profile (administrator or editor):**
1. **Media > Upload.** Kind: **Document**. Status: **Real**. Visibility: **Public** (a private file is never served). Choose the PDF (PDF only, up to the size limit shown) and give it a plain description, for example "Enginious company profile 2027". Upload. Uploads never overwrite an older file, so the previous profile is still there if you need it back.
2. **Site settings > Company profile (PDF) > Choose**, pick the file you just uploaded.
3. **Save and publish** Site settings. A draft is not enough: until you publish, both addresses keep serving the previous file.
4. **Check** (no login needed): open `/company-profile.pdf` and `/wp-content/uploads/2023/12/Company-profile_web.pdf` on the site. Both must show the new file. Refresh once if the browser still shows the old one (the files are always revalidated, so a refresh is enough).

**To retire the profile:** Site settings > Company profile (PDF) > **Clear**, then publish. Both addresses then answer a plain "not available" 404 and the footer link disappears. They never redirect to the home page.

**What visitors and tools see:** the stable address opens in the browser (add `?download=1` to force a download); resumed downloads and in-browser viewers work (byte ranges); a search engine is told to index the stable address only (after launch). If the CMS or storage cannot be reached the address answers 503 "try again shortly", not "removed".

**Never:** put a private file, a draft upload or a file from another bucket here (it will not be served), or link to the storage address by hand (it is not a stable address).

**Not covered by this:** any other file under `/wp-content/`. Only the one historical address is kept; all other old file addresses are ordinary 404s unless the owner decides otherwise.

## 19. Enhancement 04: CMS publishing and team workflows (migration `20261221000000_client_activation.sql`; APPLIED to the hosted database, owner-reported 22 December 2026)
**Status: the application is merged and deployed (PR #29, `f9540ac`, 22 December 2026). The hosted migration was applied by the owner on 22 December 2026 after a fresh backup and a passing preflight, and the owner's post-migration verification passed (both new functions present, unchanged results confirmed). **Owner-reported and verified by the owner on 22 December 2026; NOT independently verified by Claude (no hosted access).** Client showcase activation has NOT happened and is a separate pending decision. The "without the migration" behaviour below is now historical for the hosted site and still applies to any other database.**

### 19.1 Current production behaviour (unchanged until the owner approves a release)
- The Clients section starts from the CMS only through **Review and publish imported content**: it publishes every imported draft at once and switches the section. If any draft fails a check the whole step stops. There is no way to start with a chosen few.
- The database does not itself refuse a client without the recorded name permission; only the application does.

### 19.2 What the proposed release changes
- **Application** (no migration needed for most of it): readiness filters and counts on every list, a grouped error report, selection caps, outcome reports with retry, editor navigation, live order preview, staged media upload queue, a redirect batch dry run, health triage, audit filters and paging, honest enquiry load states, and separate Finder and Inside the Build visibility panels.
- **One additive migration**: `cms_start_clients(jsonb, boolean, boolean)` (administrator only; one transaction; verifies the exact reviewed set, publishes it through `cms_publish`, adopts the section) and `cms_client_publish_problems(jsonb)` (the client permission rules the application already enforces, now also enforced in the database), and a `cms_publish` that calls it. It changes no data when applied.

### 19.3 Compatibility in both orders (tested locally: `previous-schema-e2e`, 7 checks)
| Order | Result |
|---|---|
| New code, old database (migration not applied) | "Start with selected clients" shows "not installed on this database yet" and offers no publish button; nothing is published and the section does not switch. It never falls back to publishing everything. Review all imported drafts, every other section and ordinary publishing work as before. |
| Old code, new database | Ordinary publishing and every other section work. Two visible differences: publishing a client without the permissions the new rules need is refused by the database too (the old application refused it already), and the older all-imported call `cms_publish_reviewed_import('client', true)` is **refused** ("Clients are started from the reviewed list ..."), so the previous application's "Review all imported drafts" cannot start Clients on a migrated database. That is why the code is approved and deployed first. |
| Previous schema, full review | On a database WITHOUT the migration the selected start is blocked, but "Review all N imported drafts" still publishes every imported draft. It is a different button, not a workaround; never use it to get around the blocked selected start. Apply the migration instead. |

### 19.3a Locking and the older import call (PR #29 review)
`cms_publish` takes the publish advisory lock first and reads the record `FOR UPDATE`, so the permission check and the copy written are the same version (`cms-publish-race-db`, 24 checks). Lock order everywhere: advisory lock, then record. The older `cms_publish_reviewed_import` refuses `'client'` after the migration. See `docs/pr29-review-corrections.md`.

### 19.4 Release order (each hosted step only with the owner's separate approval)
1. **Code approval** (review and merge of the draft PR). Merging deploys the application only; the new start action stays disabled until step 4.
2. **Read-only preflight** (hosted SQL editor): run `supabase/preflight/client_activation_preflight.sql`. It is one read-only transaction of SELECTs; it prints counts and names of functions only. Keep the output. Check: section 2 all `true`; section 3 shows whether Clients already run from the CMS (if so, the start action is not needed); section 6 lists how many client drafts lack the name permission (they will be refused whichever route is used).
3. **Backup**: take a database backup (Supabase dashboard: Database, Backups) and note its time. The migration changes no rows, but this is the standing rule for every hosted migration.
4. **Hosted database approval**: apply `supabase/migrations/20261221000000_client_activation.sql` once (idempotent; a second run is harmless). It aborts with "Nothing was changed" if the earlier relationships migration is missing.
5. **Verify**: run the preflight again. Section 1 is now `true | true`; section 5 totals are identical to step 2. Open Clients as an administrator: the "Start with selected clients" button is enabled.
6. **Client showcase activation** is a third, separate decision (which clients may be named): nothing in this release chooses clients or records any permission.

### 19.7 Final SQL files (permalinks at the merged commit `f9540ac`) and expected verification results
- Preflight (read-only): https://github.com/juzargulamali/Enginious.com/blob/f9540ac8a60c2ac93f34b585e0aae39e6761f4c6/supabase/preflight/client_activation_preflight.sql
- Migration: https://github.com/juzargulamali/Enginious.com/blob/f9540ac8a60c2ac93f34b585e0aae39e6761f4c6/supabase/migrations/20261221000000_client_activation.sql
- Rollback: https://github.com/juzargulamali/Enginious.com/blob/f9540ac8a60c2ac93f34b585e0aae39e6761f4c6/supabase/rollback/client_activation_rollback.sql

Expected results (checked on an isolated local database; hosted counts will differ, the true/false pattern must not):
| Step | Expected |
|---|---|
| Preflight BEFORE | section 1: `false, false`; section 2: `true, true, true` (if any is false, STOP: a prerequisite migration is missing); section 3: `clients_already_on_cms` false before activation, plus counts of drafts, imported drafts and live clients; section 5 totals: record these four numbers; section 6: how many client drafts lack the name permission (they will be refused, by design) |
| Migration | one transaction, no rows changed; running it a second time is harmless; it stops with "Nothing was changed" if a prerequisite is missing |
| Preflight AFTER | section 1: `true, true`; sections 2, 3 and 4 as before; **section 5 identical to the BEFORE numbers**; section 6 as before |
| Rollback BEFORE activation | runs without error; section 1 returns to `false, false`; `cms_publish`, `cms_unpublish`, `cms_archive` and `cms_publish_reviewed_import` are restored to their previous bodies; the migration can be applied again |
| Rollback AFTER activation | stops with "STOPPED: Clients are already running from the CMS" and changes nothing. No override exists. Recovery is a separate reviewed owner-approved change (19.5) |
These are the results of `scripts/test/client-activation-rollback.sh` (13 checks) on isolated databases.

### 19.5 Rollback
- **Before activation (Clients not yet started from the CMS):** run `supabase/rollback/client_activation_rollback.sql`. It removes `cms_start_clients`, restores the previous `cms_publish` and drops the permission function. Tested locally: it runs, and the migration can be applied again afterwards.
- **After activation:** the published clients, the section switch and the audit entry are ordinary CMS data, so nothing here restores the built-in starter list. The rollback file refuses to run (it prints "STOPPED: Clients are already running from the CMS") rather than pretend to. Recovery means a separate, reviewed change that archives the published clients and removes the adoption row, taken only with the owner's approval after a fresh backup.

### 19.6 What was tested without touching a hosted database
`scripts/test/cms-start-clients-db.cjs` (real Postgres, two concurrent sessions: two starters, an edit during a review, archive, reorder, a publish racing a start, a failure rolling back everything); `scripts/test/client-activation-rollback.sh` (preflight before and after, double apply, rollback before and after activation); `previous-schema-e2e` (new code on the old schema). All use synthetic local data and local stand-ins only.

## Enhancement 05 controls (draft)
- **Homepage company figures** (Site settings > Homepage company figures): switch, optional heading, two to four rows (label, number or year, optional plus sign, short note, visible). Values are typed by hand; nothing is counted. **Saving never approves.** Everything is in ONE panel in the Homepage company figures group: the live and draft status in plain words, the next action, the saved label and value beside each "Approve this saved figure" button (administrators), and a "Publish Site settings" button. Previously the approval buttons sat in a separate panel at the bottom of the form. After saving, an administrator presses "Approve this saved figure" for each figure; any change to a figure (label, value, kind, suffix, note) clears its approval; reorder and unrelated edits keep it. Editors can edit and save but not approve. The row is omitted unless two to four figures are visible, valid and approved. If Save and publish changes an approval, nothing is published: review the panel, then publish. Source, as-of and review dates go in the staff-only evidence list (stripped from public data); approver names and documents stay in the restricted approval log. Restoring an old revision of Site settings clears all approvals. No migration is needed.
- **Privacy wording** (Site settings > Legal): two fields, notice and retention; both must be filled in before the wording can be approved. The notice replaces the built-in notice sections; "How long we keep it", the rights section and contact route always show. Until an administrator presses "Approve the saved wording" (after saving), the page keeps the provisional built-in notice and the pending-retention warning. Editing either field withdraws the approval and publishing is stopped until it is reviewed again.
- **Approval policy is enforced by the database** (migration `20261223000000_site_approvals.sql`, section 20 below; NOT applied to any hosted database). Until it is applied the editor shows a setup message and nothing can be approved or restored for Site settings; drafts still save.
- **Content health** now reports figures with fewer than two eligible rows, figures past their review date, a Solutions record that names two jobs, two records set to the same offering, and an offering filled only by an old address.


- **Homepage Featured projects (rule, tested in `home-featured-e2e` and `lib/home-projects.test.ts`).** The homepage "Selected work" row shows published projects marked **Featured**, in the CMS display order (the order set on the Projects list), **at most six**. A seventh and later Featured project is simply not shown on the homepage (it stays on `/work`); to show it, un-feature another or move it up. Nothing else is added once the CMS owns projects, so zero Featured projects means no cards (the "Explore our work" link remains). Only starter mode (no CMS project records) adds the built-in picks. The proof strip above the row quotes the first **verified** outcome of each selected project, at most two, with the project named; no verified outcome means no strip. Nothing is invented. Experience Centre wording and the `permanent` storage value are unchanged.

## 20. Site approvals release (migration `20261223000000_site_approvals.sql`; PREPARED, NOT APPLIED to any hosted database)
**Why.** Reproduced on a disposable local Postgres with two sessions (`scripts/test/approvals-db.cjs`, evidence `db/01-before-migration-failed-first.txt`): (1) one `cms_restore_revision` call left an approved figure and an approved privacy notice in the restored draft; the application cleared them in a second, separate update, so a publish between the two steps put them live; (2) a stale restore succeeded silently over a newer edit; (3) an editor or administrator writing a draft directly could forge an approval flag, ledger or fingerprint and it reached the public copy. 14 checks failed before, 70 pass after.
**What it does.** The database owns the policy: (a) an approval is granted only by `cms_approve_site_setting(id, expected_version, kind, row_id)`, administrators only, on the exact saved version, under the publish lock; (b) a trigger on `content_items` (creation, saves, imports, restores) keeps an approval only if the stored approval still equals the row (renaming or changing value, kind, suffix or note clears it; reorder, hide and unrelated edits keep it; edited privacy wording or an incomplete pair clears it) and never accepts approval fields from the caller; (c) `cms_publish_guard` also refuses unbacked approvals on the final locked publish (single, bulk and legacy paths); (d) `cms_restore_revision(id, revision, expected_version)` restores and discards figure and privacy approvals in ONE transaction, a stale version is a conflict (`40001`, "Someone changed this after you opened it"), never a silent zero-row success; archive restore is a different function and is unchanged; (e) a readiness probe `cms_site_approvals_ready()` lets the application show a setup state on an older database; (f) existing Site settings DRAFTS that carry an approval no administrator granted are withdrawn (history kept); the LIVE copy is never changed. Public pages and public responses carry no approval internals (`_approvals` is a top-level underscore key, stripped by `cms_public_data`). Stable figure ids are kept. Old applied migrations are not modified.
**Files.** `supabase/migrations/20261223000000_site_approvals.sql` (apply), `supabase/preflight/site_approvals_preflight.sql` (read-only; run before AND after; section 1 flips false to true, section 7 must be 0 after), `supabase/rollback/site_approvals_rollback.sql`.
**Safe release order (each hosted step only with the owner's separate approval).** 1. Preflight, keep the output. 2. Apply the migration (it stops with a clear message if run twice). 3. Postflight (the same file) and compare. 4. THEN merge and deploy the application. The reverse order is safe too: the new application on the old schema shows a setup message in Site settings, saves drafts, refuses to approve, publish approved flags or restore Site settings (`approvals-old-schema-e2e`, 11 checks); the old application on the new schema keeps working (its restore call still works, its approve-by-draft-write is accepted but grants nothing, so its screen goes stale until updated; `approvals-db` section 10). Gate: the application asks `cms_site_approvals_ready()`.
**Consequences for data and people.** Any approved figure or privacy notice sitting in a Site settings DRAFT at apply time is withdrawn once (an administrator presses Approve again); anything already LIVE stays live and keeps showing until the next publish, which will then require the new approvals. Counts of records and live versions are unchanged (`site-approvals-release.sh`). **Draft versions rise per changed Site settings RECORD, not per approved field, and the record set is wider than the approved ones.** The backfill updates a record whenever the normalised draft differs from the stored one: an approved flag, a legacy key (`_approvals`, `_figures_approved`, `_privacy_text_hash`), or any figure whose `approved` is not exactly `false` (missing, null or non-boolean is rewritten to `false`, so an older record with no approval at all still gets one new version and one revision). Preflight section 3 therefore prints the true approval totals separately (`draft_figures_marked_approved`, `draft_privacy_marked_approved`), then `records_with_approval_flag` and `records_to_change`; BEFORE the migration `records_to_change` is an exact forecast, and section 5 `sum_of_versions` and `revisions` each rise by exactly that number while `records` and `live_versions` do not move and live values and visible/hidden flags are byte-identical (`preflight-forecast.sh`: 13 synthetic older-style cases, forecast = actual for each one). AFTER the migration section 3 is not a forecast: the approval totals fall to 0 and, once administrators approve again, `drafts_with_database_approvals` and `records_with_approval_flag` count those records (and `records_to_change` only reports what a re-run of the backfill would touch). Compare section 5 AFTER with section 5 BEFORE plus the BEFORE `records_to_change`. Postflight section 7 prints `unbacked_figures | unbacked_privacy | unbacked` and all three must be 0; a missing, empty or malformed ledger counts as unbacked. 
## Enhancement 06: Experience gallery (Work and Technologies; no migration)
The project and technology forms have one panel, **Experience gallery**, with tabs Cover, Main video, Gallery and More videos, Add photos / Add video, drag-or-arrow reordering, per-item Display, Format, Caption and Description, Replace, Use again, reversible Remove, and a live preview (desktop and phone). It edits the existing fields (`video_url` and its preview settings, `video_poster`, `gallery`, `videos`, earlier `media`) and two optional hidden ones, `gallery_order` and `gallery_framing` (stable item references, per-use choices). There is **no database change** and nothing to run in Supabase: all values are optional JSON in the record. Old records render in their earlier order; the first edit of a record that only has the earlier media list copies it into Photo gallery. Rules and precedence: `docs/gallery.md`. Staff steps: `docs/staff-guide-experience-gallery.md`. Technologies gain `gallery` and `videos` rows (before this only projects had them).

**Status:** merged to `main` as `50c089f` (PR #34, 24 December 2026) and deployed to Vercel Production; the site itself stays unlaunched. Practical points for both record types: **Add photos** takes many at once and **Add video** takes YouTube, Google Drive or a direct file; set **Format** manually for vertical provider videos that are not YouTube Shorts; the **poster** of a film is chosen on its row; **Display** Fit / Automatic shows the whole picture and only an explicit Fill crops, with a focal point per item; the Work/Technology **Card cover** decides the list picture, **Make lead** only moves the item to the front of the detail gallery; the preview shows the listing card, the full frame and the selected row; **Undo** is offered only for the exact state a removal produced and disappears after any later edit; a private or missing photograph appears as **Unavailable photograph** and can be replaced or removed without publishing; **Save draft** keeps the change private and **Save and update live page** publishes it. Originals set to private stay private and never reach the public page, its data or its metadata. Existing media needs no action; the optional tasks are in `docs/content-todo.md` (`TEAM-E06-1`).
