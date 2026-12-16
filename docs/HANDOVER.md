# Handover: read the Current state block first

## Current state (updated 16 December 2026)
| | |
|---|---|
| Phase | **Phase 1 is complete.** It passed independent QA on the Vercel preview with the hosted content, and the owner approved the merge of PR #8 into `main` on 16 December 2026. **Phase 2 has not started and must not start without the owner's go-ahead.** Phases 2 to 6 are backlog only (`docs/BACKLOG.md`). |
| Branch / PR | PR #8 (`claude/quirky-knuth-ra1tk2`, from `main` at `03a8af6`), merged into `main`. The merge commit is the PR's merge entry in `git log main`. Start new work on a new branch from the latest `main`. |
| Final QA corrections | (1) **Poster without a video**: the chosen cover now reaches the card on its own (see decisions). (2) **Poznań**: the European branch office marker is a city marker at Poznań, labelled "European Branch". (3) **Relationship and category data on the hosted CMS**: diagnosed only, nothing changed; findings and the Phase 2 plan are in `docs/BACKLOG.md` ("Relationship integrity"). Checks for this pass: typecheck, eslint, `npm test` (58 pass, now includes the assembly-path test), one production build, `site-fixes-e2e` (129 pass, 0 fail) and `regions-e2e` (34 pass) on the same build. Local stand-ins and emulated Chromium only. |
| Last verified work | P1-01 anchors and capability links, P1-02 map, P1-03 Work filters and Year warning, P1-04 client links, P1-05 card media and dashboard, P1-06 categories and showroom, P1-07 regional enquiry. |
| Checks run | Phase 1: `npm run typecheck`, `npx eslint src`, `npm test` (49 pass), one production build, `site-fixes-e2e` (94 pass) and `regions-e2e` (34 pass) at desktop and phone-width viewports. Correction pass: typecheck, eslint, `npm test` (51 pass), one production build and `site-fixes-e2e` only (123 pass, 0 fail, one phone-width check skipped because the homepage hero cue is not shown at that width); `regions-e2e` was not rerun (its code paths were not touched). |
| Known limitations after Phase 1 | Publish rules are enforced in the admin server actions only, not in the database. Stale relationship links and uncategorised technology working copies on the hosted CMS are diagnosed, not repaired (`docs/BACKLOG.md`, "Relationship integrity"). The dashboard reads working copies and does not separate live problems from draft-only ones. Automated checks ran on local stand-ins in emulated Chromium; real Safari and Firefox, including Back/Forward between anchors, were not run by the build session. Poznań has no street address or local contact. Details in the rows below. |
| Remaining restrictions | (1) The publish rules are enforced in the server actions, not in the database: `cms_publish` and `cms_publish_reviewed_import` are unchanged, so an administrator calling them directly, or a Site settings change in the instant between check and publish, is not caught. A database backstop needs a migration (backlog). (2) Back/Forward keeps whatever position the browser restores; it does not add restoration the browser lacks, and browsers without the Navigation API use a fallback rule (see decisions). (3) Same-page anchor navigation was tested with real clicks on two existing links (homepage hero cue to `#capabilities`, desktop only; Technologies "Browse the full list" to `#browse`, both widths), by setting the address hash, and by anchor clicks from another page. All Back/Forward checks ran in emulated Chromium only; real Safari and Firefox are untested. |
| Limitations | All checks ran against the **local stand-ins** (Postgres 16 + `scripts/test/mock-supabase.cjs`), with starter content and test fixtures, in emulated viewports. The hosted database, the real published content, real YouTube/Drive thumbnails (blocked in the sandbox) and real devices were not exercised. No hosted write, migration or publish was made. |
| Blockers | None. No hosted CMS content, database record, DNS, indexing setting or environment variable was changed by Phase 1 or by the merge. |
| Owner | Juzar approves content and release. Open owner items: `docs/content-todo.md`, section "Phase 1". |
| Next step | Wait for the owner's go-ahead for Phase 2. When given, start with the first unchecked item under Phase 2 in `docs/BACKLOG.md` (the read-only relationship report comes before any repair). |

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
| Relationships are stored as the target's slug text. Do not bulk-relink or guess; repair goes through reviewed suggestions (Phase 2). | A renamed project leaves every stored reference stale; only client links consult the rename redirects, and the dashboard reads working copies, not what is live. | `docs/BACKLOG.md` "Relationship integrity". |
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
