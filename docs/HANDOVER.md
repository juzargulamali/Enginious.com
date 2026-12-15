# Handover: read the Current state block first

## Current state (updated 15 December 2026)
| | |
|---|---|
| Phase | **Phase 1: repair visitor journeys and project memory.** Built, awaiting owner review. Phases 2 to 6 are backlog only (`docs/BACKLOG.md`). |
| Branch / PR | `claude/quirky-knuth-ra1tk2`, from `main` at `03a8af6`. One draft PR; not merged. See the PR for the Vercel preview. |
| Last verified work | P1-01 anchors and capability links, P1-02 map, P1-03 Work filters and Year warning, P1-04 client links, P1-05 card media and dashboard, P1-06 categories and showroom, P1-07 regional enquiry. |
| Checks run | `npm run typecheck`, `npx eslint src`, `npm test` (49 pass), one production build, `site-fixes-e2e` (94 pass) and `regions-e2e` (34 pass) at desktop and phone-width viewports. |
| Limitations | All checks ran against the **local stand-ins** (Postgres 16 + `scripts/test/mock-supabase.cjs`), with starter content and test fixtures, in emulated viewports. The hosted database, the real published content, real YouTube/Drive thumbnails (blocked in the sandbox) and real devices were not exercised. No hosted write, migration or publish was made. |
| Blockers | None for review. The Vercel connector was unreachable from the session; the preview address comes from the PR's deployment status. |
| Owner | Juzar approves content, preview and release. Open items: `docs/content-todo.md`, section "Phase 1". |
| Next step | Review the preview with the checklist in the PR, do the CMS repairs listed in `docs/content-todo.md`, then merge. After that: Phase 2 (first unchecked item in `docs/BACKLOG.md`). |

Where things live: `docs/SITE-MAP.md`. How it fits together: `docs/architecture.md`.

## Decisions and things not to repeat
| Decision | Reason | Evidence |
|---|---|---|
| Anchor landings are corrected by observing section sizes, not by timers, tuned pixel offsets or a scroll listener; correction stops at the first visitor input and is skipped for back/forward. | Sections use `content-visibility` with estimated heights, so the first jump is often wrong and any fixed delay or offset only fits one data set. | `components/AnchorSettle.tsx`; `site-fixes-e2e` P1-01. |
| Map selection is derived by one pure rule on every view or layer change. | Zoom, markers, panel and list had drifted because each was set separately. | `content/mapView.ts`; `lib/mapMatch.test.ts`. |
| A Location naming only a country is shown as country-level evidence under that country's pin, never as the city. No new country pins were generated. | "Qatar" silently became Doha. Adding pins needs a regenerated basemap (tracked in backlog). | `content/mapMatch.ts` `COUNTRY_TERMS`, `matchLevel`. |
| Client links resolve only by published slug or by a CMS redirect from the old `/work/<slug>`. Never by name. | A fuzzy match could attribute work to the wrong client. | `lib/content/links.ts`; `lib/review.test.ts`. |
| An unknown or missing technology category is left empty (listed under All), not filed under the first category. | It silently misfiled technologies. | `lib/content/assemble.ts` `catOf`. |
| Review notes never block saving a draft; only a `block` note stops publishing, and the server repeats the check. | Editors must be able to keep incomplete drafts. | `lib/cms/review.ts`, `actions/content.ts` `publishItem`. |
| The enquiry office lives in the address (`?region=`), with no second copy in component state. | Two sources disagreed after a change of office. | `components/EnquiryForm.tsx`; `regions-e2e` P1-07. |
| The bulk "reviewed import" publish (`cms_publish_reviewed_import`) is a database function and does not run the new category check. | Changing it needs a migration, which Phase 1 does not apply. | Backlog, Phase 2. |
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
