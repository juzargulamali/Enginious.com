# Milestone 2 test report

**Two kinds of result, kept apart.** Section "Hosted results" (below) comes from the real Supabase project `enginious-website` and the Vercel preview, run by hand by the owner. Every other table in this file is LOCAL stand-in output (Postgres with a mock auth/storage layer), not hosted.

## Hosted results (real Supabase + Vercel preview)
Run by the owner on 2026-10-04 against `https://enginious-com-git-claude-milestone-2-cms-enginious.vercel.app` (commit `81c8e19`, docs-only commits after it). These are the owner's reported results; Claude could not reach the hosted systems and has not reproduced them. Notifications and indexing were off.

| Hosted check | Result |
|---|---|
| Administrator sign in (real Supabase Auth, role from `cms_roles`) | passed |
| Logout; protected pages redirect to login | passed |
| Password recovery (email, link on the preview host, new password, reused link rejected) | passed |
| Draft -> publish -> unpublish (draft not public, draft edit not public, unpublish removes, delete) | passed |
| Image upload (private) with thumbnail, then delete | passed |
| Editor permissions with a real second account (no Users or Audit, no permanent delete, `/admin/users` refused) | passed |
| One stored test enquiry: reference returned, appears in inbox, deleted, no email sent | passed |
| Notification status label on that enquiry | observed `pending`, expected `skipped`; **not re-checked**; the enquiry itself was stored correctly. Open item, see `docs/hosted-verification.md` |

Not verified at all: real email notifications (provider not configured), real devices, screen readers, production URL behaviour before merge.

## Local stand-in results


All results below are from LOCAL stand-ins: a real Postgres 16 with a mock auth/storage schema, a small
PostgREST/GoTrue/Storage shim (`scripts/test/mock-supabase.cjs`) that runs queries under the real database roles
(so RLS is genuinely exercised), a fake mail server, and a production `next build` + `next start`.
Run everything with `bash scripts/test/all.sh` (one suite at a time; never run two suites at once, they share
the database and the `.next` build folder).

| Check | Result |
|---|---|
| Type check | passed |
| Lint | passed |
| Unit tests (5 files: markdown, upload signatures, redirects, indexing, consent) | passed |
| RLS / database tests (`supabase/tests/rls.test.sql`, 141 checks, incl. draft-only import and reviewed-publish rules) | passed |
| Migration guards (`scripts/test/migration-guards.sh`: rows in clients / testimonials / client_projects abort and drop nothing; missing prerequisites abort clearly; whole chain applies to an empty database) | passed, 15 checks |
| Admin e2e (auth gating, draft-only import, reviewed publish, workflows, slugs, redirects, roles) | passed, 27/27 |
| Public e2e (starter content unchanged by import, reviewed publish, draft isolation, samples excluded, SEO, redirects, sitemap) | passed, 49/49 |
| Auth e2e (login, logout, recovery, invite-only, no self-grant) | passed |
| Enquiry e2e (storage, reference, rate limit, notification failure + retry, attachments) | passed, 39/39 |
| Media e2e (signature/size/filename checks, SVG rejected, reference check before delete) | passed |
| Admin visual (desktop + mobile, keyboard) | passed, 23/23 |
| Local rehearsal of the hosted-verification script (`scripts/hosted-verify/run.cjs` against the stand-ins, mode `local-rehearsal`) | passed, 38 passed, 0 failed, 2 MANUAL (email steps) |
| Indexing safeguards (preview/production noindex, post-launch sitemap/robots/canonical) | passed, 31 checks |
| Consent gating (no analytics before consent) | passed |

## Notes on the first full run
In the first `all.sh` run, public-e2e, enquiry-e2e, admin-visual and indexing reported failures. They were
harness collisions (a concurrent rebuild deleted `.next`; a database drop was blocked by open connections), not
product defects. `db-reset.sh` now uses `drop database ... with (force)`. All four passed when rerun one at a time.

## Known test limitation
The older round-4 test "no false success when backend unavailable" assumes no backend, so it fails in CMS mode
and passes in static mode. It is not part of the Milestone 2 suite.

## Not verified
- The hosted Supabase project (migrations not applied there; the sandbox cannot reach it).
- Real email delivery (fake mail server only; no real people were emailed).
- The deployed Vercel preview behaviour (see HANDOVER.md for the preview status).
- Real devices, screen readers, malware scanning, MFA, CSP.
- Nothing was run against production.

## Run of the second round (draft-only imports, guards, hosted script)
`scripts/test/all.sh` logs: typecheck, lint, unit, db, migration-guards, admin-e2e, public-e2e, auth-e2e, enquiry-e2e, media-e2e, admin-visual, hosted-rehearsal and consent all exit 0. The indexing suite failed once because its SQL fixture published items of starter-backed types before adoption (the new database rule correctly refused); the fixture now adopts those types first and the suite passes (31 checks), rerun on its own.

## Phase 3 (16 December 2026): portfolio, content and technology catalogue
Local stand-ins only (local Postgres 16, mock Supabase, production build, emulated Chromium at 1440 px and 390 px). Nothing was run against the hosted project.

| Check | Result |
|---|---|
| `npx tsc --noEmit`, `npx eslint src` | clean |
| `npm test` (unit) | 154 passed, 0 failed |
| `bash scripts/test/rls.sh` (database, Phase 3 migration applied locally) | 212 passed, 0 failed |
| `phase3-e2e` (new: tags, bulk tags, editor, catalogue, technology page, case study, lightbox, Work filters, solutions, FAQs, regions, private fields, Content health, phone width) | 71 passed, 0 failed |
| `site-fixes-e2e` | 131 passed, 0 failed |
| `public-e2e` | 49 passed, 0 failed |
| `health-e2e` 97 · `media-e2e` 81 · `regions-e2e` 34 · `admin-e2e` 27 · `cms-fixes-e2e` 26 · `showroom-lifecycle-e2e` 16 · `video-region-e2e` 16 · `showroom-visual-e2e` 3 | all passed (run on the build before three last small changes: chapter spacing CSS, the Solutions anchor offset and two field labels; the suites those touch were rerun above) |

Found and fixed by these runs: a doubled anchor offset on the new Solutions sections; two new field labels that made older label lookups ambiguous; no space between case-study chapters. Not run: `auth-e2e`, `enquiry-e2e`, `admin-visual` (untouched areas). Not verified: hosted data, real browsers other than Chromium, real phones, YouTube playback.

## Phase 3 final correction pass (16 December 2026, local stand-ins only)
| Check | Result |
|---|---|
| `npx tsc --noEmit`, `npx eslint src` | clean |
| `npm test` (adds `dictionary.test.ts`, `countries.test.ts`; extended schema, health, review, enquiry tests) | 162 pass, 0 fail |
| Production build | one clean build (a first attempt failed on a transient font download and passed on retry) |
| `correction-e2e` (new: client permissions on single, bulk and reviewed-import publishing; tag protection with a stale page; bulk tagging leaves other fields byte-identical; country aliases and multi-country projects; industry list; reference project to stored enquiry, inbox and local mail stand-in; technology headings; Work filters, Back/Forward, phone) | 69 pass, 0 fail |
| `phase3-e2e` 71 · `site-fixes-e2e` 131 · `health-e2e` 97 · `public-e2e` 49 · `enquiry-e2e` 39 · `regions-e2e` 34 · `admin-e2e` 27 | all pass |
| Not run | `rls.sh` (no SQL changed), media, showroom and video suites (untouched areas); real browsers and devices; anything hosted |

Test fixtures: the starter clients are stand-ins, so `scripts/test/lib-adopt.cjs` records their permissions by local SQL before the reviewed import. No real enquiry or email was sent; the enquiry checks post to the local API and the local mail stand-in.

## Phase 3 sign-off corrections (16 December 2026, local stand-ins only)

| Check | Result |
|---|---|
| `npx tsc --noEmit`, `npx eslint src` | clean |
| `npm test` | 163 pass, 0 fail |
| Production build | one clean build, reused by the suites below |
| `reference-e2e` (new: project with 13 technologies; brief overlapping the project; fold and counts; a removed suggestion stays removed and nothing is added; Clear / Select all; destination shown, suggested, accepted and kept; stored enquiry, CMS enquiry page and email carry the final choice; cleared suggestions keep the reference; two-technology project; multi-country project neutral; phone layout; renamed, reused, unpublished and missing references; title at submission) | 45 pass, 0 fail |
| `correction-e2e` (reference section moved to `reference-e2e`) 59 · `enquiry-e2e` 39 · `regions-e2e` 34 | all pass |
| Not run | every other suite and `rls.sh` (untouched areas, no SQL changed); real browsers and devices; anything hosted |

No real enquiry or email was sent: the checks use the local database and the local mail stand-in.

## Source-path correction (16 December 2026, local stand-ins only)

| Check | Result |
|---|---|
| `npx tsc --noEmit`, `npx eslint src` | clean |
| `npm test` (new case: submitted source path is untrusted) | 164 pass, 0 fail |
| `reference-e2e` (new section 6b: no reference; unknown slug; unknown id; forged title and technologies ignored; non-internal path not stored; valid project keeps the server's title; 14 unique technologies stored, shown in the CMS and listed in the email) | 56 pass, 0 fail |
| `enquiry-e2e` | 39 pass, 0 fail (first run 38: "detail view shows the message and the private attachment" failed once, passed unchanged on the rerun) |
| Not run | all other suites (untouched areas); anything hosted |

## Phase 4 (visual storytelling, demonstrations, global presence): 16 December 2026, local stand-ins only
| Check | Result |
|---|---|
| `npx tsc --noEmit`, `npx eslint src` | clean |
| `npm test` (new: `lib/demos.test.ts`, `lib/cms/visual-health.test.ts`) | 168 pass, 0 fail |
| **`phase4-e2e`** (new: CMS controls; grouped Content health reminders; catalogue cards and fallbacks; brief limit, thumbnails, routes; three demonstrations with keyboard, drag, reset, CMS on/off and reduced motion; Work cards and case-study opening; homepage order; map totals, thumbnails, keyboard and reset; regional pages; no sideways scroll at 360, 390, 430, 768, 1024 and 1440 px; phone filter sheet and brief panel) | 67 pass, 0 fail |
| `site-fixes-e2e` / `phase3-e2e` / `correction-e2e` / `reference-e2e` / `regions-e2e` | 131 / 71 / 59 / 56 / 34 pass, 0 fail |
| `public-e2e` (fresh build) / `enquiry-e2e` / `health-e2e` / `video-region-e2e` / `showroom-lifecycle-e2e` / `showroom-visual-e2e` | 49 / 39 / 97 / 16 / 16 / 3 pass, 0 fail |
| First-run failures and what they were | `site-fixes-e2e` P1-05 (the new large opening Work card: check adjusted); `phase3-e2e` "999" (chance match inside record ids: check made precise); `public-e2e` 26 vs 27 on a reused build (stale cached page from another suite: passes on a fresh build); `phase4-e2e` brief-panel layout (a real defect, fixed) |
| Pictures used | generated pictures that say "FIXTURE" (`scripts/test/lib-fixtures.cjs`), local database only |
| Not run | `admin-e2e`, `auth-e2e`, `media-e2e`, `cms-fixes-e2e`, `admin-visual` (areas not touched); anything hosted; real devices, Safari, Firefox; real YouTube |

