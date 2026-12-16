# Handover: read the Current state block first

## Current state (updated 16 December 2026)
| | |
|---|---|
| Phase | **Phase 2 (intelligent CMS, data integrity, media management, search readiness) is implemented on a review branch and waits for the owner's and ChatGPT's review of the Vercel preview.** Not merged. Phase 1 is on `main` (PR #8, merged 16 December 2026). |
| Branch / PR | `claude/quirky-knuth-ra1tk2`, restarted from `main` at `f4bb363`; one draft PR into `main` (see the PR list). Do not merge before the owner says so. |
| What Phase 2 added | Content Health (`/admin/health`) and the relationship repair queue (`/admin/health/relationships`); identity-based links (`ref_ids`, `lib/cms/refs.ts`) used by the public pipeline, the editor and the audit; draft-versus-live comparison, "Used by" and live-problem notes in the editor; list filters, duplicate queue, order preview and selected-record bulk actions; Media Manager upgrade with direct-to-storage uploads up to 25 MB; search/answer-engine foundations (structured data from verified fields, short answers, separate AI-search and AI-training crawler switches, `/llms.txt`); office wording. Two migrations are written and tested locally, **not applied to the hosted database**. |
| Works without the migrations | Yes. The preview runs on the hosted database as it is: links bind and resolve in application code, slug history falls back to revision history, direct uploads work up to the present 15 MB bucket limit. The migrations add the database-level backstop (publish guards, slug history table, id backfill, 25 MB bucket limits). |
| Checks run (local stand-ins only) | `npm run typecheck`, `npx eslint src`, `npm test`, `bash scripts/test/rls.sh` (both new migrations applied to the local Postgres 16), one production build, and the browser suites `health-e2e` (new), `media-e2e`, `site-fixes-e2e`, `regions-e2e`, `cms-fixes-e2e`, `admin-e2e`, `public-e2e`, `video-region-e2e` in emulated Chromium at desktop and phone widths. Counts are in the PR description. |
| Not verified | Anything on the hosted Supabase project (the build session cannot reach it and was told not to write to it): the real Content Health numbers, signed direct uploads and bucket CORS on hosted Storage, the migrations on hosted data. Real Safari/Firefox and real phones. The Vercel preview could not be opened from the build session (the host is blocked there); only its deployment status was read. |
| Known limitations | (1) Until the migrations are applied, publish safeguards exist only in the admin server actions, uploads stop at 15 MB instead of 25 MB, and slug-reuse detection relies on revision history. (2) "Reject" on a repair proposal is not stored: the proposal reappears until the link is corrected or removed. (3) Back/Forward with unsaved edits is not intercepted (closing the tab and in-app links are). (4) Video structured data is not emitted (no upload-date field). (5) Region short answers feed metadata and structured data only, not the visible page. (6) Showroom focal point: `Photo` writes an inline `object-position` that overrides the showroom CSS. (7) Private media shows a text placeholder in the library. (8) Some crawler tokens in `lib/seo/robots.ts` were taken from public documentation and not re-verified. |
| Blockers | None. No hosted content, database record, SQL, DNS, indexing setting, environment variable or paid service was touched. |
| Owner | Juzar approves content, migrations and release. Open items: `docs/content-todo.md`, section "Phase 2". |
| Next step | Owner review of the preview: open `/admin/health` there to see the real report. Then decide on the two migrations (`docs/cms-setup.md` section 12) and the merge. |

Where things live: `docs/SITE-MAP.md`. How it fits together: `docs/architecture.md`.

## Decisions and things not to repeat
| Decision | Reason | Evidence |
|---|---|---|
| **Marketing & Growth will live in Enginious OS, not in the website CMS.** The website CMS keeps publishing, technical SEO, GEO, AEO, content health and support for future integrations. Do not build a duplicate marketing management system (campaigns, leads pipeline, marketing planning or reporting) inside the website CMS; where the two meet, build an integration point. | Owner's architecture decision, 16 December 2026. One system per job avoids two sources of truth. | Owner instruction at the Phase 1 merge; `docs/architecture.md` "System boundary"; `docs/BACKLOG.md`. |
| Anchor landings are corrected by observing section sizes, not by timers, tuned pixel offsets or a scroll listener; correction stops at the first visitor input and is skipped for back/forward, to another page or between two anchors of the same page. | Sections use `content-visibility` with estimated heights, so the first jump is often wrong and any fixed delay or offset only fits one data set. | `components/AnchorSettle.tsx`; `site-fixes-e2e` P1-01. |
| A `popstate` event is not proof of Back/Forward: browsers also fire it for a new same-page anchor navigation. The kind of navigation comes from the Navigation API (`navigationType`); where that is missing, a traversal is one that did not follow an anchor click and did not grow the history. | Treating every `popstate` as a restore switched off correction for ordinary same-page anchors; treating none as one pulled Back/Forward to the anchor. | `components/AnchorSettle.tsx` `onPop`, `onHash`; `site-fixes-e2e` P1-01 (Forward, Back, ordinary). |
| Do not "fix" Back to an anchor in the test browser: on a plain static page this Chromium restores an entry left by a new anchor navigation to its anchor, and an entry left by Back/Forward to the scrolled position. The checks therefore use entries left by Back/Forward. | It is browser behaviour, measured without the site's code; the component only has to leave it alone. | Correction pass notes in `site-fixes-e2e`. |
| The chosen card cover (CMS field `video_poster`, labelled "Card cover / Video poster") is carried as its own value (`cover` on a project or technology), never inside the video object. | `toVideoSpec()` returns nothing when there is no valid video, and the poster travelled inside it, so every published record with a poster and no video lost its cover on the public card while the CMS (which read the field directly) reported it as fine. On the hosted site that was 11 of 25 projects. No content change is needed: the stored field is the same. | `lib/video.ts` `coverIdOf`, `cardCover`; `lib/content/assemble.ts`, `lean.ts`; `video/CardMedia.tsx`; **`lib/content/assemble.test.ts`** (rows → assemble → client content → cover, projects and technologies, public and private media); `site-fixes-e2e` "Card cover without a video". |
| Test anything that crosses the content pipeline through `assemble()`, not through a helper alone. | `coverFor()` was unit-tested and correct; the defect was in what the pipeline fed it. | `scripts/test/alias-hooks.mjs` lets `node --test` load `assemble.ts` (alias, `server-only`, JSON). |
| The European branch office is Poznań, Poland: a city-level office marker at 52.4064 N, 16.9252 E, label "European Branch". Its place id stays `poland`. No street address or local contact is shown (none supplied). A Location naming only Poland is country-level evidence under that marker. | The owner confirmed the city; the id is referenced by views, the office route and aliases. | `content/places.ts`, `scripts/build-map.mjs` (regenerated `content/map.ts`: only that point changed), `content/mapMatch.ts`; `lib/mapMatch.test.ts`. |
| **Links are bound to the target's item id, next to the slug.** A link field still stores slug text; the record also carries `ref_ids` = `{ field: { storedSlug: itemId } }`. Resolution is id first; with no id, exact slug, then the rename redirects. **A bound id never falls back to whoever holds that slug now.** | Survives slug changes and slug reuse, needs no migration to work, keeps existing content, revisions and imports valid, and passes through `cms_public_data` (no `_` prefix). | `lib/cms/refs.ts` (`publicResolver`, `bindRefIds`, `auditRefs`), `refs.test.ts`; `lib/content/assemble.ts`. |
| Repair proposals come only from strong evidence: a redirect from the stored slug, or the slug appearing in exactly one record's history. Title similarity is a hint shown to the reviewer and is never applied or pre-selected. Several past owners of a slug = "needs a decision", no proposal. | "Similarity must never automatically establish a client or project relationship." | `auditRefs`, `health.ts` `needsReview`; `health-e2e`. |
| Repairs write to drafts only, one record at a time, with a version check; a record changed since the review is skipped and reported. Publishing is always a separate step. Undo = revision history. | Unrelated draft edits and concurrent editors must not be overwritten. | `actions/health.ts` `applyRelationshipRepairs`; audit action `content.repair_links`. |
| Content Health has no score and never reports "healthy" for a source it could not read fully (`complete` flags; "Unable to verify"). All reads are paged. | A percentage hides the one critical item; a partial read looks like a clean one. | `lib/cms/health-load.ts`, `health.ts` `buildHealth`. |
| Publish safeguards judge only what a publish **introduces**: a new link that matches nothing is refused; links already live are reported, not blocked, and nothing live is unpublished automatically. Site settings cannot go live without a category that published technologies still use: move the technologies first (bulk action), then remove the category. | Existing live records must stay editable; removing an in-use category silently misfiled technologies. | `actions/content.ts` `publishItem`; `cms_publish_guard` in `20261217000000_relationships_publish_guards.sql`; `supabase/tests/rls.test.sql`. |
| The SQL field list of link fields (`cms_ref_fields()`) is a copy of the schema; a unit test fails when they drift. | Two sources of truth. | `lib/cms/refs-sql.test.ts`. |
| Bulk actions act on ticked records only and show the scope and consequences first; bulk publish publishes exactly the selection and runs the same checks per record. Duplicates are listed for review, never merged. | "Never publish unrelated drafts." | `components/admin/BulkBar.tsx`, `actions/content.ts` `bulkUpdate`. |
| Crawler policy has two separate switches in Site settings: AI search/answer crawlers (default allow) and AI model-training crawlers (default disallow). Both only take effect once indexing is on; previews and the current site stay fully disallowed. | Owner brief section 9. | `lib/seo/robots.ts`, `app/robots.ts`, `app/llms.txt/route.ts`. |
| Structured data is built only from verified fields; no ratings, reviews, street addresses or statistics. Offices carry city and country only. | Nothing supplied; nothing invented. | `lib/seo/jsonld.ts`, `lib/seo/offices.ts`. |
| Office wording: "Dubai, UAE — Global Headquarters", "Riyadh, Saudi Arabia — Saudi Arabia Branch", "Poznań, Poland — European Branch". | Owner brief section 10. | `content/site.ts`, `RegionPage.tsx`, `lib/seo/offices.ts`. |
| No new dependency was added in Phase 2. No AI API call or marketing script on public pages. | Brief sections 1 and 12. | `package.json` diff (test script only). |
| (Superseded by the row above.) Relationships were stored as slug text only.| A renamed project leaves every stored reference stale; only client links consult the rename redirects, and the dashboard reads working copies, not what is live. | `docs/BACKLOG.md` "Relationship integrity". |
| Map selection is derived by one pure rule on every view or layer change. | Zoom, markers, panel and list had drifted because each was set separately. | `content/mapView.ts`; `lib/mapMatch.test.ts`. |
| A Location naming only a country is shown as country-level evidence under that country's pin, never as the city. No new country pins were generated. | "Qatar" silently became Doha. Adding pins needs a regenerated basemap (tracked in backlog). | `content/mapMatch.ts` `COUNTRY_TERMS`, `matchLevel`. |
| Client links resolve only by published slug or by a CMS redirect from the old `/work/<slug>`. Never by name. | A fuzzy match could attribute work to the wrong client. | `lib/content/links.ts`; `lib/review.test.ts`. |
| An unknown or missing technology category is left empty (listed under All), not filed under the first category. | It silently misfiled technologies. | `lib/content/assemble.ts` `catOf`. |
| Review notes never block saving a draft; only a `block` note stops publishing, and the server repeats the check. | Editors must be able to keep incomplete drafts. | `lib/cms/review.ts`, `actions/content.ts` `publishItem`. |
| The enquiry office lives in the address (`?region=`), with no second copy in component state. | Two sources disagreed after a change of office. | `components/EnquiryForm.tsx`; `regions-e2e` P1-07. |
| What may go live is checked against the **published** category list: the published Site settings once that type is adopted, the built-in list before. It is the same rule the public pages use (`effectiveTechCategories`). An unpublished Site settings draft only informs editor guidance (options and the "publish Site settings first" note). If the published list cannot be read, publishing is refused with a plain message; it never falls back to the draft. | A category saved only as a draft let a technology go live under a category the public site does not have. | `lib/cms/publish-check.ts`, `content/technologies.ts`, `lib/content/assemble.ts`; `lib/review.test.ts`; `site-fixes-e2e` "PUBLISH RULES". |
| Single publish and the bulk reviewed import run the same check (`publishErrors`). The bulk step checks every imported draft first and refuses all of them, naming the records, if one fails. No migration: the database functions are unchanged. | The bulk step bypassed the category check. | `actions/content.ts` `publishItem`, `actions/import.ts` `publishReviewedImport`. Restriction: see Current state. |
| No new dependency was added in Phase 1. | Native ResizeObserver, History API and existing helpers covered every repair. | `package.json` diff (test script only). |

---

# Historical: Milestone 2 handover (October 2026). Kept for reference; the status lines below are out of date.

Branch `claude/milestone-2-cms` (from `main` at `ef781a9`, Milestone 1). Not merged. Public domain, DNS and email untouched. Indexing off everywhere.

## What now exists
- **CMS at `/admin`** (invite-only, Administrator and Editor roles): dashboard, 13 content types, draft/preview/publish/unpublish/archive, revision history, slug collision checks and automatic redirects, ordering and featured, media library, enquiry inbox, redirects, users and access, audit log. Walkthrough: `docs/cms-setup.md`.
- **Public site powered by the CMS**, with the built-in starter content as fallback for any type not yet imported (`src/lib/content/`).
- **Enquiries end to end** with private attachments, persistent rate limiting, notification adapter and retry, retention tools.
- **SEO infrastructure** with strict indexing safeguards; consent-gated analytics integration point; i18n plan.
- **Verification**: `docs/test-report.md`. Everything was tested against local stand-ins for Supabase and email (see below).

## Where things are
| Area | Files |
|---|---|
| Database | `supabase/migrations/20261005*.sql`, `20261006000000_import_review.sql`, `supabase/bootstrap-admin.sql`, tests `supabase/tests/rls.test.sql` |
| Content model | `src/lib/cms/schema.ts` (fields, validation), `src/lib/content/{seed,assemble,load,lean}.ts` |
| Admin UI | `src/app/(admin)/admin/**`, `src/components/admin/**`, actions in `src/app/(admin)/admin/actions/` |
| Auth | `src/proxy.ts`, `src/lib/cms/auth.ts`, `src/lib/supabase/server.ts` |
| Public pages | `src/app/(site)/**`, shell `src/components/SiteShell.tsx`, client data `src/components/ContentProvider.tsx` |
| Enquiries | `src/app/api/enquiries/**`, `src/lib/{enquiry,rate-limit,enquiry-notify}.ts`, `src/lib/notify/` |
| Media | `src/app/api/admin/media/route.ts`, `src/lib/cms/media-process.ts`, `src/lib/{upload,media}.ts`, `src/components/Photo.tsx` |
| SEO | `src/lib/seo/*`, `src/app/{sitemap,robots}.ts`, `next.config.ts` headers |
| Test harness | `scripts/test/*` |

## Key decisions (all reversible)
1. **One generic content engine** (`content_items` draft + `content_published` snapshot + revisions) instead of 13 tables: new fields are a schema edit, not a migration. Internal fields start with `_` and are stripped by the database.
2. **The CMS acts as the signed-in user** (RLS enforces permissions). The service key is used only after a role check, or to store enquiries.
3. **Starter content fallback per type, draft-only imports**: the public site never depends on the CMS being populated. "Import starter content as drafts" changes nothing publicly. A type switches to the CMS only when an administrator runs the explicit reviewed publishing step (`cms_publish_reviewed_import`, all-or-nothing); until then the database refuses to publish items of that type. After adoption the CMS is authoritative (unpublishing never brings starter content back).
3a. **Migration guards**: the content migration aborts, changing nothing, if `clients`, `testimonials` or `client_projects` hold rows; each Milestone 2 migration also checks its prerequisites. Tests: `scripts/test/migration-guards.sh`.
4. **Edits go live on publish** (including order/featured); `Apply order to live site` publishes order only.
5. **Uploads are limited to 4 MB** (hosting request cap). Larger files/video need a signed direct-to-storage flow (backlog).
6. **Regions page template replaced the hand-built Europe page** with a shared `RegionPage` (UAE and Saudi Arabia were placeholders). Check the design.

## Local test stand-ins (read before trusting any result)
Docker and the Supabase CLI are not available in the build sandbox, so verification uses: a real local Postgres 16 with mocked `auth`/`storage` schemas (`supabase/tests/mock-supabase.sql`), a small Node server that speaks the subset of PostgREST/GoTrue/Storage the app uses and runs every query with the caller's real role and claims so **row level security is real** (`scripts/test/mock-supabase.cjs`), and a fake email provider. **Hosted checks were done by hand on 2026-10-04 (see `docs/hosted-verification.md`); one item is open (enquiry notification label showed `pending`).** `docs/hosted-verification.md` and `scripts/hosted-verify/run.cjs` are ready; the local rehearsal of that script passes against the stand-ins and says nothing about the real project. **Not verified**: the hosted Supabase project (real GoTrue emails, SMTP, real Storage behaviour, real PostgREST), a real email provider, the deployed Vercel preview from a browser (the sandbox cannot open `*.vercel.app`), real devices.

## Known limitations / follow-ups
- Browser back/forward is not guarded for unsaved edits (close, reload and in-app links are).
- Redirects take up to about a minute to apply after a change (background refresh).
- PDF "active content" screening is best-effort (see `docs/security.md`).
- No Content-Security-Policy, MFA, or malware scanning yet.
- `RESEND_API_URL`/`NOTIFY_OUTBOX_FILE` are test hooks only.
- Performance of the home page hero/tower was not changed in this milestone (see `docs/performance.md`); public bundles were not enlarged (admin code is route-isolated).

## Owner actions (short list)
See the final report and `LAUNCH.md`: follow `docs/cms-setup.md` (back up, create your Auth user, apply 6 migrations, assign the administrator role); Supabase auth settings and SMTP; Vercel env vars; import starter content as drafts, review, then the reviewed publish per type; supply media and the old-site URL export; decide retention; test notifications with `NOTIFY_OVERRIDE_TO` on a preview.

## Next steps for a new session
1. Review the Vercel preview with the owner; fix visual feedback.
2. Once the real Supabase project is set up, run `scripts/hosted-verify/run.cjs` (see `docs/hosted-verification.md`), do its manual steps and record the result in that file's table. Keep hosted and local results apart.
3. Items in `docs/BACKLOG.md` (Milestone 2 block).
