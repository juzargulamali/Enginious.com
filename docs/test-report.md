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

## Final pre-launch pass (17 December 2026): LOCAL stand-in results only
Branch `claude/final-prelaunch-179752137121473` (PR #22, squash-merged as `320b704`; the Vercel production deployment of that commit succeeded; the suites were not re-run after the merge because the merged tree is the reviewed `fbb36d3` tree). Same stand-ins as above (real Postgres 16, mock auth and storage, fake mail server, production build). One suite at a time, each with a fresh database, via `bash scripts/test/final-regression.sh [outdir]` (suites that restart the app or the storage stand-in run alone). Nothing here is a hosted result.

| Check | Result |
|---|---|
| Typecheck, lint | clean |
| Unit tests (`npm test`) | 247 pass, 0 fail (new: `lib/redirect-resolve.test.ts`, 13) |
| Database rules (`rls.sh`), migration guards, Phase 5 migration | 228 pass; guards pass; migration pass |
| Production build (closed) | succeeds |
| Admin / public / auth / enquiry / media / health / correction e2e | 27 / 49 / 20 / 39 / 82 / 97 / 59 pass |
| Company profile PDF (`pdf-e2e`) | 57 pass: both addresses, A published, draft B changes nothing, B published and replaces A at once, SHA-256 of the delivered bytes, GET / HEAD / Range / 304 / 416 / 405, headers, private and unpublished files via the real CMS actions, missing file, storage and CMS outages, removal |
| Regional, CMS fixes, site fixes, video, showroom (visual, lifecycle) | 34 / 26 / 131 / 16 / 3 / 16 pass |
| Phase 3, Phase 4, Phase 4 corrections, Phase 5, reference projects | 71 / 68 / 76 / 142 / 56 pass |
| PR #19 visual corrections (`visual-fixes-e2e`) | 466 pass |
| Redirect matrix (`redirect-matrix.cjs`) | closed build 180 of 180 (176 earlier cases + 4 query-merge cases); simulated launch 182 of 182 (canonical and sitemap checked); COLD-START outage (new app instance, database stand-in stopped) 58 of 58. **Unchanged `main` on the earlier 176 fixtures: 121 of 176** |
| Redirect outage, warm and cold (`redirect-outage.cjs`) | 33 pass. A: rules loaded, stand-in stopped, cached rules keep answering inside and after the refresh interval, pages stay up, a rule deleted while the stand-in was down still answers (kept on purpose), recovery replaces the rules. B: new instance with the stand-in stopped: pages 200, unknown legacy address an honest 404, slash handling one step, admin protection unchanged, rules arrive by themselves after recovery. A mutation check (clearing the rules on a failed refresh) made 3 of these fail |
| Redirect query merge (`redirect-resolve.test.ts`, part of `npm test`) | 19 pass (was 13): destination wins, repeated and encoded values kept, no double encoding, fragments, external untouched, chain parameters, one hop and loops |
| Indexing policy (`indexing-check.sh`) | 70 pass |
| SEO crawl (`seo-audit.sh`) | closed 14 pass; simulated launch 29 pass |
| Accessibility, keyboard, reflow, touch targets and every analytics event (`phase6-checks.cjs`, fixture provider) | 95 pass |
| Consent gating (`consent-check.sh`) | 9 pass |
| Hosted-verification script rehearsal | 38 pass, 2 MANUAL (the email steps), as before |
| Responsive and enlarged-text audit (`responsive-audit.cjs`, 24 routes, 13 portrait widths, 3 landscape sizes, 2 zoom cases, text 100 / 125 / 150 / 200%) | 1,584 states each. **Unchanged `main`: 115 with a finding** (32 sideways, 61 clipped); **branch: 0** (strict run, 0 errors, every state present, the one deliberate 404 route answers 404) |
| Normal-size geometry against unchanged `main` (`responsive-geometry.cjs`, 24 routes x 7 widths) | 156 of 168 states identical; the 12 others are the intended corrections (closing heading at 320, sliding-screen demonstration at 320, leadership text box on Company at every width, regional service panels at 320). Side-by-side pictures: evidence pack |
| Page load, local, same content (`perf-compare.cjs`) | within noise; about 1.3 KB more CSS |

**Errata (final targeted correction).** The earlier report and evidence README said the outage matrix passed 58 of 58, but the shipped matrix files and log showed 57 passed and 1 failed (`GET /contact-us/`: expected 308 then 404, got 301 to `/contact`). Cause: a test-assumption error, not a product defect. The driver did not restart the app between the closed matrix and the outage matrix, so the first run still held the loaded rules (warm cache) while the test expected a cold start; the evidence ZIP also carried the older failing files over the later passing ones, and the later 58/58 run had simulated the outage with empty keys ("not configured"), not an unreachable database. Product behaviour (keep the previous rules when a refresh fails) is correct and unchanged. It is now tested explicitly as two scenarios (`redirect-outage.cjs`), and the matrix outage step starts a fresh instance with valid keys while the stand-in is stopped: 58 of 58 on the final build, with the log shipped.

**Previously failing `admin-visual` check, now fixed:** "mobile media detail: no horizontal overflow" (3 px at 390 px, also on unchanged `main`). Cause: the single editor column could not shrink below its widest content, and the file chooser was wider than a 320 px phone. Two scoped admin rules; `admin-visual` is now 29 of 29 including 320, 360 and 390 px. Admin stylesheet only, so the 1,584-state public audit was not repeated.

**Test corrections made in this pass (not weakened):** `media-e2e` now asserts the footer link is the stable address `/company-profile.pdf` AND that the delivered bytes equal the uploaded file (it used to expect the storage address); `pdf-e2e` uses the CMS's own Make private and save actions so cached pages are refreshed as in real life, and follows the one-step slash rule for a folder-style address; the outage matrix now restarts the app while the database stand-in is stopped; the rehearsal script creates its own result folder.

New scripts: `redirect-matrix.cjs`, `pdf-e2e.cjs`, `responsive-audit.cjs`, `responsive-geometry.cjs`, `responsive-shots.cjs`, `responsive-setup.cjs`, `normal-size-compare.cjs`, `perf-compare.cjs`, `final-regression.sh`.


## Post-freeze Enhancement 02: brand alignment, official logo and self-hosted typography (19 December 2026, LOCAL stand-ins and labelled fixtures only)
Final corrections after the owner's review (official vector logo, footer columns, font-swap layout shifts, performance reporting) were verified with the integrated regression on the final code (`scripts/test/final-regression.sh`, which also runs `logo-display-e2e` and `brand-e2e`):
- typecheck and ESLint clean; **`npm test` 289 pass, 0 fail** (275 + 14 in `lib/brand.test.ts`: fonts, licences, fallback faces, no `ch` unit, tokens and contrast, SVG logos regenerated byte for byte from the EPS files); RLS 228/0; production build ok.
- Suites, all 0 failures: admin-e2e 27, public-e2e 49, auth-e2e 20, enquiry-e2e 39, media-e2e 82, pdf-e2e 57, health-e2e 97, correction-e2e 59, regions-e2e 34, cms-fixes-e2e 26, site-fixes-e2e 131, video-region 16, showroom-visual 3, showroom-lifecycle 16, phase3 71, phase4 68, phase4-fix 76, phase5 142, reference 56, admin-visual 29, hosted-rehearsal 38 (2 manual), **logo-display-e2e 176** (PR #24 unchanged), **brand-e2e 197** (new: footer columns, throttled-phone CLS), redirect-outage 33, visual-fixes (PR #19) 466, redirect matrices 180 / 58 / 182, indexing-check, seo-audit 14 + 29, phase6-checks 95, consent-check 9.
- **Offline build:** a clean build with no network (`unshare -rn`), no cache and the proxy variables removed passes in about 27 s; no built file refers to a Google font host.
- **SVG logo verification:** four EPS files contain only path operators (no font); the four served SVGs are regenerated from them byte for byte by the unit test; only `<svg>` and `<path>`; official colours only. Against the supplied PNGs (stretch-fit, headless Chromium): Primary dark SVG vs the 906 x 594 high-resolution PNG 0.002% of pixels differ; horizontal dark / light vs 392 x 64 PNG 0.020% / 0.028%. Soft-edge pixels at 30 px high on 1x / 2x / 3x: PNG 48 / 32 / 32%, SVG 43 / 26 / 19%.
- **Layout shift (phone profile: 390 px, 4x CPU, 1.6 Mbps, cold cache):** cause of the Europe shift (0.157): headings limited by the `ch` unit, which is 9% narrower in the fallback font (0.624em against 0.685em), plus a fallback measured on the regular weight only. Fixed with `--ch-*` tokens and per-weight `Montserrat Fallback`. Europe 0.198 (main, bimodal 0 / 0.198) and 0.157 (branch before) to **0.000**; Work at 360 px 0.206 (main) to 0.000. Sweep of 16 templates at 320 / 360 / 390 / 430 px (64 states): main 5 states above 0.02, worst 0.250; branch 3 states above 0.02, **worst 0.061**, none above 0.1.
- **Performance (cold cache, median of 7, same fixtures, `scripts/test/brand-perf.cjs`; "main to branch"):**
  - *Improved:* font requests 6 to 4 (`/`, `/europe`), 3 to 2 (`/technologies`, `/work`, `/company`), 4 to 3 (`/contact`); font KB 118.2 to 97.9 and 75.8 to 50.2; total transfer lower on 5 of 6 pages (17 to 23 KB); phone CLS on `/europe` 0.198 to 0.000.
  - *Unchanged:* JavaScript (identical to 0.1 KB), HTML, heading never invisible in either build.
  - *Slightly worse:* CSS +0.8 to 1.0 KB on every page (the fallback faces and tokens); `/contact` font KB 87.6 to 89.7 and total 563.5 to 569.2 KB (+5.7 KB; the Polish text there loads the Latin-extended file).
  - *Timing (local stand-in, noisy; the ranges overlap):* desktop FCP within +/-12 ms on 5 of 6 pages (e.g. `/technologies` 204 to 216, `/company` 160 to 172) and `/europe` 244 to 184; phone FCP lower on 4 pages, `/` 944 to 1012 and `/contact` 704 to 712 in the 7-run median. Repeats with 15 interleaved runs per build: `/` phone main median 1136 ms (872 to 1164), branch 936 ms (812 to 976), so the `/` rise did not reproduce; **Europe phone FCP 724 to 884 ms did not reproduce**: main median 872 ms (740 to 1264), branch 832 ms (692 to 992). One 7-run median moves by 100 to 250 ms on this machine.
- **Responsive audit (1,584 states, 24 routes x 13 widths x 4 text sizes plus landscape and zoom):** main 0 findings; the branch before these corrections 0; **the branch on the final build 0** (footer columns, `ch` measures and fallback faces are shared layout rules, so it was repeated in full; `responsive-audit/final-responsive.md` in the evidence ZIP).
- **Not verified:** real devices; Windows / macOS Arial (the fallback faces are measured against Liberation Sans, which has Arial's metrics); the Vercel preview in a browser.

## Post-freeze Enhancement 01: Client Logo Display Manager (18 December 2026, LOCAL stand-ins and generic labelled fixtures only)
`npm test` 275 pass (22 in `src/lib/client-logo.test.ts`); `logo-display-e2e` 176 pass, 0 fail (includes the final-correction lifecycle, narrow-logo and animated-WebP sections); final build: `media-e2e` 82, `admin-e2e` 27, `admin-visual` 29; preceding build: `public-e2e` 49, `site-fixes-e2e` 131, `cms-fixes-e2e` 26, `visual-fixes-e2e` 466 (+61 with published clients). Nothing hosted was run. Home page JavaScript +5.7 KB raw / +2.6 KB gzip against unchanged `main`. Run: `REUSE_BUILD=1 bash scripts/test/e2e.sh logo-display-e2e`.

## Hero visual enhancements (Enhancement 03, local stand-ins only, nothing hosted)

Branch `claude/hero-visual-enhancements`, baseline `main` at `bd23b03` (built and served separately for before/after).

| Check | Result |
|---|---|
| `tsc`, `eslint src` | clean |
| `npm test` (unit) | 287 pass, 2 fail: `src/lib/seo/jsonld.test.ts` VideoObject cases. The same 2 fail on unchanged main when run through `npm test` with the local env; they pass when run alone. Not caused by this change |
| `src/lib/brand.test.ts` | pass (no brand hex literals or `ch` units in public CSS) |
| `scripts/test/herokit-e2e.cjs` (new) | 357 passed, 0 failed at 1920, 1440, 1280, 1024, 768, 390, 320 |
| `site-fixes-e2e` | 131/0 on main and on branch (P1-02 expectation updated on purpose: with offices off the rail now closes instead of showing the neutral overview) |
| `phase4-e2e` | 68/0 on main, 69/0 on branch (added check: rail shows lead plus two rows, rest on request) |
| `phase4-fix`, `phase3`, `public-e2e` | identical to main (76/0, 71/0, 49 pass) |
| Responsive audit (/, /solutions, /company; 10 widths; text 100 to 200 %; landscape and zoom) | 162 states, 0 sideways overflow, 0 cut off. 1 remaining finding: a 7px clip flag on the "Illustrative image" tag over /solutions thumbnails at 320 px. The tag fits its box when measured; the same flag exists on main at 320/390 |

Performance (median of 5, local stand-in, see `docs/tests` evidence): desktop LCP unchanged or better, CLS 0.000. Phone LCP on `/solutions` 716 to 1332 ms and `/company` 736 to 1472 ms, because the LCP element is now the supplied hero image; CLS 0.005 and 0.002 (limit 0.1). Desktop transfer is about +200 KB per page (the image). A trade-off for the owner to accept or ask us to slim.

Not run in this pass: offline clean build proof and the remaining long suites (brand-e2e, logo, phase5, SEO crawl modes). The change touches no routes, redirects, SEO output, consent or CMS contracts beyond one optional field.
