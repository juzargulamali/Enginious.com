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

Branch `claude/hero-visual-enhancements`, baseline `main` at `bd23b03`, first reviewed head `80f0c91`. Review round 1 (PR #27 review) answered below. Final integrated regression was run on `ac0cbb0`; later commits change test scripts only (`git diff ac0cbb0 HEAD -- src public` is empty).

**1. Mobile map (fixed).** Before (80f0c91, 390 px): 24 Tabs from "Change place" to the first rail control (the rail was visually first but last in the DOM); the summary toggle showed for every place, including Kuwait with no projects, and the expanded state leaked across Dubai, Riyadh and Kuwait. After: DOM order equals visual order (no `order`, no `display: contents`, no tabindex above 0), at most 2 Tabs to the rail, toggle only when there is something to reveal, new place starts compact, closing returns focus to a visible opener (list button, marker or chip) and keeps region and filters. `herokit-map-mobile-e2e.cjs`: 140 checks, 0 failed (keyboard 390/430/768/320, touch 390/360, desktop 1920/1440/1280/1024 with the 14 px legend gap identical for a long and a short rail, closed rail full width, Escape, hiding a layer). Logs: `logs/map-mobile-*`.

**2. Hero LCP on phones (measured, improved, gap to main remains).** Cause on the reviewed head: oversized `sizes` and WebP only, so the hero image (LCP element) was 40 to 227 KB. Fix: exact `sizes`, AVIF derived from the kept originals with the supplied WebP as fallback, one type-restricted preload, no `fetchPriority` on the img (React would otherwise add a second preload and double-fetch). One hero request confirmed. Method: Chromium, 1.6 Mbps / 150 ms / 4x CPU, same fixtures and throttling, 5 interleaved runs per cell, medians. `/solutions`, 390 px: DPR 1 main 668, reviewed 1316, final 1120 ms; DPR 2 656 / 2276 / 1396; DPR 3 660 / 3172 / 1944. `/company`, 390 px: DPR 1 692 / 1572 / 1128; DPR 2 680 / 2180 / 1436; DPR 3 708 / 2560 / 1876. Hero bytes 24 to 59 KB at DPR 1 to 3 (was 40 to 227 KB). Full table: `perf-phone-matrix.txt`. Main's LCP is text, so the image can never paint before it; the local server is HTTP/1.1 so the image shares the throttled link (hosted HTTP/2 not measurable here). Visual equivalence: crops at 2x and old-vs-new screenshot diffs (SSIM >= 0.975, only edge resampling). CLS: 0 to 0.006 (a 0.1005 font-swap shift of the Solutions CTA row at 430 px was removed by one CTA per row at 520 px and below). Desktop LCP unchanged (/ 192 to 168, /solutions 120 to 128, /company 128 to 136 ms); desktop transfer about +60 KB (466 to 527 KB on /solutions).

**3. QA gaps.**
- `jsonld.test.ts` VideoObject: cause was `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321` from the local env with `??=`. Reproduced identically on main and the branch with that env; passes in a clean env. The test now pins the variable. `npm test` 289/289.
- The 54 flagged states were one element (`span.photo-tag`, 7 px clip) at every width up to 768: the selector `.sol-media span` wrongly gave the tag a box. Fixed (`.sol-media > span`); before/after in `qa/tag-320-before-after.png`. Detector unchanged. The "Illustrative image" label is now actually visible (it was clipped on main as well).
- Full responsive matrix on the final build: 1,584 states, 0 sideways, 0 clipped, 0 cut off, 0 errors. New map and hero states: `herokit-map-states-audit.cjs` 180 states, 0 findings (chips inside deliberate horizontal scroll rows are not counted).
- Clean offline build of an archive of HEAD (no network, CI and production flags): succeeded.
- `final-regression.sh` on `ac0cbb0`: typecheck, lint, unit 289/0, RLS 228/0, migration guards, production build, admin 27/0, public 49/0, auth 20/0, enquiry 38/1, media 82/0, pdf 57/0, health 97/0, correction 59/0, regions 34/0, cms-fixes 26/0, site-fixes, video-region 16/0, showroom 3/0 and 16/0, phase3 71/0, phase4 69/0, phase4-fix 76/0, phase5 142/0, reference 56/0, admin-visual 29/0, hosted-rehearsal 38/0 (2 MANUAL), logo-display 176/0, brand-e2e 197/0, redirect matrix closed 180/0 and open 182/0, outage 33 and 58, indexing check, SEO audit closed 14/0 and open 29/0, phase6 checks (axe, keyboard, reflow, analytics) 95/0, consent 9/0. `visual-fixes-e2e` first exited 1 on two expectations that the intended behaviour changed (the compact summary hides the chips until revealed; up to four location columns at 768); expectations updated, rerun 466/0.
- Enquiry suite: one failure ("detail view shows the message and the private attachment") in the long run; isolated reruns 39/0 twice. Recorded as intermittent, not explained.
- Hero suites on the final build: `herokit-e2e` 357/0 (overlays desktop and mobile, offering anchors, direct links, Back/Forward), reduced motion 16/0, Our Story photo lifecycle 17/0 (none, draft, publish, replacement, private fallback, unpublished, missing; 1440 and 390).

**Not done / limits.** Nothing was run against the hosted preview: the sandbox proxy blocks that host. Hosted performance (HTTP/2, CDN image cache) is not measured. Two hosted-rehearsal items stay MANUAL. Local fixtures use labelled "FIXTURE" content; no real photograph or milestones.

**Final cosmetic corrections (after approval in principle; local stand-ins only).** (1) The hero artwork's near-black rectangle (about rgb 0,5,6) now blends into the teal-black gradient with `mix-blend-mode: lighten` on the Company and Solutions hero images (pixels, sharpness and colours of the artwork are untouched; only the page-coloured background shows through). Edge luminance step at the image boundary measured at 320 to 1920 px: Company within 2 levels on top, left and right (the bottom step of about 6 is the artwork's own contact shadow); Solutions 0 on top, left and bottom (the right side is artwork content touching the edge). (2) Company phone key: indented clear of the decorative thread (`max(0, spine-x + 18px - gutter)`), no overlap at 320 and 390. (3) At 1200 px and wider the accent span `last day on site.` is `white-space: nowrap`, so it is the final line in cyan; below 1200 px it wraps naturally. Checks: new `herokit-cosmetic-e2e.cjs` 75/0 (11 widths: blend, no sideways scroll, heading fits, one-line accent at 1200+, key clear of thread), `herokit-e2e` 357/0, `brand.test.ts` within `npm test` 289/0, `brand-e2e` 197/0, scoped responsive audit (/company and /solutions, 9 widths, text 100 to 200 %) 100 states 0 findings. Phone profile (390 px, 4x CPU, 1.6 Mbps, median of 5): LCP /company 1072 ms, /solutions 960 ms, CLS 0.000 and 0.005 (unchanged from the previous round; main 664 and 652 ms). The AVIF, sizes and preload work is untouched. Not rerun on purpose: the unrelated regression suites.

## Enhancement 04 (CMS publishing and team workflows): local results, 21 December 2026
Local stand-ins and synthetic data only; nothing hosted. Branch `claude/cms-workflow-04`. The complete per-suite table with pass counts is in `docs/enhancement-04-report.md` and the evidence ZIP (`logs/`). New suites: `cms-start-clients-db`, `cms-activation-e2e`, `cms-workflow-e2e`, `readiness-parity-e2e`, `lifecycle-matrix-e2e`, `redirect-batch-e2e`, `media-queue-e2e`, `enquiry-states-e2e`, `feature-visibility-e2e`, `previous-schema-e2e` (run with `SKIP_MIGRATION=20261221000000`), `e04-journey`, `e04-evidence`, and `scripts/test/client-activation-rollback.sh`. Database rules: `scripts/test/rls.sh` 228 pass. Skipped or not run: hosted checks; real devices; screen readers.

## Enhancement 05 (visitor-facing copy, proof of scale, simpler journey) - local stand-ins only, version 2 (after the review of `903e2e0`)

Branch `claude/visitor-experience-05`, base `e0cf9fb` (main). **Tested code SHA: `efd1aec3c0a5951e59806243edb07951fdbb424f`** (this document and the other docs advance the head after it; the diff from the tested SHA to the pushed head is documentation, the generated team checklist and one logging line in `logo-display-e2e.cjs` only). All results are LOCAL (Postgres stand-in, mock auth/storage, local mail sink, synthetic data). Nothing was run against hosted systems. "Implemented in draft" only: nothing is published or verified on production. Environment: Linux container, Node 22, Next.js 16.3.8 production build, desktop Chromium (emulated devices), YouTube hosts blocked.

| Check (final run, fresh database and build per suite) | Result |
| --- | --- |
| `npx tsc --noEmit`, `npx eslint src` | clean |
| `npm test` (node units) | 351 pass, 0 fail |
| `visitor-e05-e2e` (copy and numbers rule on 14 pages, order, map, Insights hidden) | 33 pass |
| **new** `visitor-e05-editor-e2e` (real administrator and editor sessions: figures add, save, explicit approve, publish, rename clears approval, evidence follows rename, stale tab, forged flags refused at publish, restore, 3 to 2 to 1, privacy pair, retention and notice each once, approval withdrawn by edit, anonymous HTML, RSC and public JSON checked for a sentinel evidence string) | 43 pass |
| **new** `visitor-e05-journey-e2e` (figures block identical after project, technology, profile and article create, publish, unpublish; fourth year figure; Insights 0, draft, published, unpublished in desktop nav, compact menu, footer, direct route; Home reel authoritative, reorder, unpublish, rename, proof from verified outcomes only; Careers both states; Contact offers, Back and Forward, local mail sink, inbox label; showroom and people preview) | 49 pass |
| **new** `visitor-e05-interaction-e2e` (7 widths x text 100% and 200% x pointer, touch, reduced motion = 42 states, 42 completed) | 392 pass |
| public, phase3, phase4, phase4-fix, phase5, correction, site-fixes, regions | 50, 71, 69, 76, 142, 60, 131, 34 pass |
| herokit, herokit-map-mobile, herokit-motion, herokit-cosmetic | 353, 140, 16, 75 pass |
| brand, enquiry, enquiry-states, feature-visibility, cms-workflow, cms-activation, admin, reference, health, media, selection, showroom-lifecycle | 197, 39, 13, 14, 67, 31, 27, 56, 97, 82, 177, 16 pass |
| `seo-audit.sh` (closed and simulated launch) | 29 pass, 0 fail (closed 13 + open 28 in the first run, one thin Insights page found and fixed) |
| `logo-display-e2e` | **one failed run** (175 pass, 1 fail: React hydration error #418 on an unidentified page) then 176 pass, 0 fail on four consecutive reruns. Not reproduced, root cause not established; the suite now logs the page URL. Treat as an open observation |
| `visual-fixes-e2e` with its documented fixtures (`visual-fixes-setup.cjs`, then `clients`, `eight`, `shared`) | branch: starter 466, published 466, eight 63, shared 63 pass, 0 fail. Unchanged main (starter and published): 466 and 466 pass with its original assertions |
| Responsive and enlarged-text audit, 24 routes, widths 320, 360, 390, 768, 1024, 1440, 1920, text 100, 125, 150, 200%, plus 3 landscape sizes and 2 zoom cases | expected 1,008 states, completed 1,008, 0 sideways, 0 clipped, 0 cut off, 0 errors (strict). Per width logs in the evidence ZIP; each width is a checkpoint |
| Home performance, same fixture database, alternating runs, median of 9 | CLS 0.0000 main and branch at 1440 and 390; LCP 188 vs 196 ms (1440), 136 vs 128 ms (390); DCL 111 vs 113 and 95 vs 96 ms. Page-load table for six pages in the ZIP; differences are noise |

`visual-fixes-e2e` run through `e2e.sh` alone (without its setup script) fails on both main and branch: that is an invalid invocation, not a defect on either side. The earlier report that main had "46 failing checks" came from that invalid invocation and is withdrawn. The final chain run of it is kept in the ZIP and marked invalid.

### Assertions changed (each justified by an intended E05 behaviour change; the original assertions are in git history)

| File | Change | Why |
| --- | --- | --- |
| phase3-e2e | catalogue prints no total; "Matching examples: 1" | E05-01/07/08 numbers rule |
| phase4-e2e | home order projects before capabilities; map shows no totals or count pills; Home reel shows exactly the Featured projects | E05-05, E05-01/02, R4 |
| phase4-fix-e2e | brief badge absent when empty; map has no counters; two marker kinds; technology list counted by rows | E05-10, E05-02, E05-01 |
| phase5-e2e | no zero badge on the brief menu | E05-10 |
| correction-e2e, site-fixes-e2e | "Matching examples: N", "Clear filters", "Explore our work"; all eight marked technologies give eight exhibits with exactly one shown | E05-01/07, E05-05 |
| regions-e2e | an inherited process is one link to `/company#process` | E05-03 |
| visual-fixes-e2e | menu checks named destinations instead of a global count (Insights absent without an article); brief badge optional when empty; year shown once (title or after the place); client prompt "Explore selected collaborations."; per-row Country label removed | E05-11, E05-10, E05-01, E05-09, E05-02 |
| herokit-map-mobile-e2e | Dubai row; no printed count | E05-01 |
| logo-display-e2e | "Selected collaboration" | E05-09 |
| reference-e2e | one office choice; destination summary | E05-10 |

### Product defects found by the new tests and fixed
Company hero line overflowed at 1200 px and wider (copy shortened); `/insights` neutral page had too little text for the crawl check; the staff email printed the stored value "permanent" instead of the label; the harness could start a suite while the previous server still held the port.

### Not tested or not done
Hosted preview pages, real phones, Safari, Firefox, screen readers, real photographs and videos (YouTube blocked), field performance. The direct-database approval boundary is documented, not closed (needs a trigger; see `docs/enhancement-05-report.md`). Evidence is synthetic.

## PR #32 combined corrections (23 December 2026): local stand-ins only, nothing hosted
Full integrated regression (`scripts/test/final-regression.sh`) at tested commit `eecff96`; every step exit 0 except `visitor-e05-e2e` (3 failures: two real, a restored pointer-only hint that the approved visitor-copy rule forbids, fixed by removing the hint; one starter-mode check that did not reproduce on a fresh build or on a reused build in isolation, so that suite now gets its own fresh build). Counts: typecheck and `eslint src` clean; unit 354 (365 with `home-projects`); rls 228; migration-guards; production build; admin 27, public 50, auth 20, enquiry 39, media 82, pdf 57, health 97, correction 60, regions 34, cms-fixes 26, site-fixes 131, video-region 16, showroom-visual 3, showroom-lifecycle 16, phase3 71, phase4/4-fix/5 incl. phase5 142, reference 56, admin-visual 29, hosted-rehearsal 38 (+2 manual), logo-display 176, brand, redirect-outage 33, visitor-e05 33 (fresh build), visitor-e05-interaction 464 (42 states), visitor-e05-journey 49, visitor-e05-editor 44, team-carousel 65, figures-journey 43, home-featured 11, herokit 353, herokit-cosmetic 75, herokit-map-mobile 140, herokit-motion 16, feature-visibility 14, cms-workflow 67, cms-activation 31, selection 177, enquiry-states 13, approvals-old-schema 11, approvals-db 70, site-approvals-release 23, visual-fixes (starter clients) 466, redirect matrix closed 180 / outage-cold 58 / open 182, seo-audit 14 closed and 29 open, indexing check, phase6 checks, consent 9. Full log files are in the evidence ZIP.

## PR #32 final QA erratum (23 December 2026): local stand-ins only, nothing hosted
**Erratum.** The earlier PR #32 report said every regression step passed. `phase6-checks.log` in that evidence read **88 passed, 7 failed** (axe `button-name` on `.bm-btn` on Home, Work, case study, UAE, Contact, Finder, Technologies) and `summary.txt` said `exit=0`, because the checker never set a failing status and the log was not read. The original log is kept as before evidence. Base `e0cf9fb` does not have the failure (axe on the seven routes at 1440, 1280 and 390: clean); the reviewed head `06cae95` does (Chromium 158.0.8127.88, axe-core 4.14.1).
**Fix and proof.** `BriefMenu` has a stable accessible name (`Saved ideas`) in every layout, one `aria-describedby` description for the count or reference (none when empty), visible label and badge hidden from the tree, `aria-controls` only while open. `brief-a11y-e2e` (176): role and name at 320, 390, 768, 1024, 1280, 1440, 1920 in empty, saved and reference-only states (four of these layouts hide the visible label), expanded and collapsed, Enter, Space, Escape with focus return, outside click, 200% type, axe on the seven routes at 1440 and 390 (empty and saved). Phase 6 with its configured local adapter: **95 passed, 0 failed, exit 0**.
**Runners.** `phase6-checks.cjs` now exits 1 after writing evidence and closing the browser and server. `final-regression.sh` accumulates failed steps (nonzero exit, or a log with failed assertions at exit 0), uses strict fixture setup, never runs dependent steps on stale fixtures, and exits 1 after all requested steps (`ALLDONE-WITH-FAILURES`). `runner-selftest.sh` (17 checks) proves it with controlled failures: exit-1 step, false green, counts, failed setup, clean run. False-green scan of the earlier captured summaries: only `phase6-checks` (exit 0 with 7 FAIL lines); `visitor-e05-e2e` had honestly recorded `exit=1`.
**Evidence gaps.** The single `visitor-e05-e2e.log` supplied earlier was the 30/3 run; the 33/0 log in the archive belonged to a later re-run set. On the final code it is 33/0 on a fresh build (both hint removals on `/` and `/company/team`, starter-mode reel; CMS-mode reel in `home-featured-e2e` 11/0). `team-carousel-e2e` final log: 65/0. The earlier undiagnosed starter-mode failure did not recur in any of the runs below.
**Database diagnostics (no new migration, migration logic unchanged).** Preflight section 7 dropped a privacy-only record with no ledger (`NOT (NULL ? 'privacy')` is NULL). It is now null-safe and prints `unbacked_figures | unbacked_privacy | unbacked`; missing, empty and malformed ledgers count, a valid one does not. Section 3 prints `records_to_change`; the header and section 5 now say draft versions and revisions rise per changed Site settings RECORD, not per approved field. `preflight-diagnostics.sh` (21): one record with several approvals, one with none, one privacy-only; versions +2 for 4 approved items; live copies identical; hidden figures stay hidden. `site-approvals-release.sh` had compared an empty live table with an empty one (its `cms_publish` call was refused without a staff session); the fixture now writes a real live copy and asserts it.
**Full integrated runs.** Run 1 on `b5724df`: 60 of 61 steps passed; `cms-workflow-e2e` failed (30 s timeout waiting for `[data-bulk-count]` after 50 rows passed), reported by the corrected runner. It passed 67/0 in two isolated reruns; likely cause is the change event firing before hydration (not proven). A test-only wait-for-hydration retry was added; 3 more isolated runs 67/0. Run 2 on `08e169d`: **61 of 61 steps passed, 0 failed, no log with failed assertions** (`qa/final2`). Unit 365, approvals-db 70, release 24, brief-a11y 176, phase6 95, visitor-e05 33, team-carousel 65.
**Carried forward, not re-run for this erratum:** the 13-width responsive audit (1,584 states, 0 findings) and the three-way performance and layout-shift measurement, because the change is ARIA-only (no layout or style change; no screenshot comparison was made). Hosted preview, real devices, Safari, Firefox and screen readers remain unverified.
**Commits.** Tested: `08e169d` (full run) after `b5724df` (run 1). Pushed: this commit and its parent differ from `08e169d` only in documentation.

## PR #32 preflight forecast reconciliation (24 December 2026): read-only SQL, tests and docs only
**Source finding, reproduced locally.** Preflight section 3 `records_to_change` counted only records with an approved flag, but the backfill updates a record whenever `cms_site_approvals_apply('{}', draft)` differs from the draft (legacy keys, and figures whose `approved` is missing, null or non-boolean). On 13 synthetic older-style rows the old forecast said **2** and the actual delta was **8** (`pf/forecast.BEFORE-old-preflight.log`: 5 of 13 cases wrong, aggregate FAIL). The previous schema accepted every fixture (no constraint refused any). This is a source finding, not an observation of hosted data.
**Fix (diagnostic only; migration and application unchanged).** `records_to_change` now writes out the backfill's own rule without calling the not-yet-installed function; `records_with_approval_flag` and the true approval totals stay separate; header and `docs/cms-setup.md` section 20 explain the before and after meaning. After: forecast = actual version delta = actual revision delta for **every** case, section 3 = section 5 delta (8 = 8 = 8), records and live versions unchanged, live bytes and visible/hidden flags identical, permissions (authenticated may call approve, anon may not) and rollback checked (`pf/forecast.AFTER-new-preflight.log`). Section 7 checks unchanged and passing. Also run: `preflight-diagnostics.sh` 21/0, `site-approvals-release.sh` 25/0 (now also shows section 3 after a new approval).
Not repeated: the 61-step browser regression (only read-only SQL, tests and docs changed).


## Enhancement 06 (24 December 2026): experience gallery for Work and Technologies, DRAFT PR, not merged, no hosted change

**Review pass.** Before: `e06-framing-e2e` failed 7 assertions on the original code (slider moves changed no pixel). After: all pass. New suites `e06-framing-e2e` (pixel proof, CMS preview and page), `e06-edges-e2e` (105 tiles, 90 viewer views, all four edge marks), `e06-layout-e2e` (sizes 1 to 12+, tall/wide/mixed, single-item viewer, Technology portrait/landscape/portrait, swipe, no autoplay), `e06-video-editor-e2e` (poster, link replacement, private poster, publish, legacy media; administrator and editor; project and technology). The full `final-regression.sh` is the run of record (see the evidence pack). One earlier failure, `logo-display-e2e` (a React #418 hydration message on a client record page) did not reproduce on an exact rerun (176 passed); it is reported as not reproduced, not as explained.

**Final run of record (tested commit `0c29613`).** `final-regression.sh`: 63 steps exit 0, no failed assertion in any log. E06 scoped matrix 235 checks 0 problems; established site audit 1584 states 0 findings. Performance (main `6b24b5a` vs branch, same data, median of 5): CLS 0 on both; LCP level; transfer up on several pages (+41 to +116 KB desktop Work pages, +78 to +90 KB Technology pages on phone/desktop arc-shift) and JS up 8 to 44 KB. Chromium only; provider embeds simulated.
Baseline `6b24b5a` (main). All runs local (Postgres stand-in :54329, Supabase mock, app :3300; baseline app :3301 for the comparison). Media are labelled synthetic fixtures (`scripts/test/e06-fixtures.cjs`); no stock images.

**Final regression** (`scripts/test/final-regression.sh`, runner exit status and log contents both checked): the first complete run had 8 failing steps. Causes and outcomes:
| Step | Cause | Outcome |
|---|---|---|
| regions-e2e, cms-fixes-e2e, site-fixes-e2e, video-region-e2e | Tests looked for the old Video group and `.vp-play` player; the editor now has the Experience gallery panel (Video fields on the Main video tab, poster on Cover) and the page opens the player in the media theatre | Assertions updated to the new markup (same behaviours checked: Drive link refused/accepted, poster, preview start, no segment limits); all four pass on rerun |
| phase3-e2e, phase4-e2e | Old lightbox (`data-lightbox`, `data-gallery-item`) and Technology hero picture replaced by tiles, theatre and stage | Assertions updated (opens the theatre, keyboard moves to the next item, Escape returns focus to the tile); both pass on rerun |
| visual-fixes-e2e | My own invocation set a `STEPS` variable that this suite also reads (7 expected, got NaN); not a product failure | Rerun with its own setup: 466 passed, 0 failed |
| e06-gallery-e2e | Order dependency: the editor suite changed a starter project the visitor suite treats as having no media | Visitor suite now runs before the editor suite; both ALL PASSED |
Every other step was green in the first run (typecheck, lint, 389 unit tests, 228 RLS, migration guards, build, admin/public/auth/enquiry/media/pdf/health, showrooms, phase4-fix/5, reference, logos, brand, redirects closed/open/outage, SEO, indexing, phase6, brief a11y, consent). After the last source change (a collapsible "Earlier media list" in the editor) the affected suites were rerun individually: regions 34/0, cms-fixes 26/0, site-fixes 131/0, video-region 16/0, phase3 71/0, phase4 69/0, visual-fixes 466/0, e06 visitor and editor ALL PASSED, tsc clean, lint 0 errors (3 warnings), `npm test` 389/0. **A full 61-step run was not repeated after those test-only and one-component edits**; the owner may ask for it.

**E06 suites.** `lib/gallery*.test.ts` (24 tests), `e06-editor-e2e` (17 assertions: empty state, tabs, multi-add, add video, reorder, announcement, framing, reset, preview, save, reopen order, remove/undo, prune, publish, public tile count), `e06-visitor-e2e` (filters, single-control tiles, theatre, one player, no autoplay, stage wrap, phone overflow, reduced motion, 44px targets), `e06-responsive` (320 to 1920 plus breakpoint neighbours, 100 to 200% text, landscape phones, reduced motion: 235 checks, 0 problems).

**Performance, main vs branch** (5 runs, medians; phone and desktop profiles; `evidence/perf.json`). CLS 0.000 on every page in both builds (limit 0.1). LCP flat within noise. JS +7 to +41 KB on the detail pages; images move both ways.
| Profile | Page | Requests main→branch | Transfer KB | JS KB | Image KB | LCP ms | CLS (max of runs) |
|---|---|---|---|---|---|---|---|
| phone | /work/whx | 38→39 | 1193→1233 | 620→627 | 59→71 | 836→756 | 0.000→0.000 |
| phone | /work/leap | 59→45 | 1370→1301 | 620→627 | 142→122 | 796→768 | 0.000→0.000 |
| phone | /work/arab-health | 48→40 | 1305→1254 | 641→627 | 103→97 | 756→764 | 0.000→0.000 |
| phone | /technologies/arc-shift | 45→50 | 1269→1350 | 662→701 | 59→41 | 816→808 | 0.000→0.000 |
| phone | /technologies/interactive-wall | 48→49 | 1305→1338 | 662→701 | 94→39 | 772→792 | 0.000→0.000 |
| phone | /work | 44→46 | 1284→1325 | 641→661 | 34→34 | 1148→1116 | 0.000→0.000 |
| phone | /technologies | 30→30 | 1183→1184 | 616→617 | 28→28 | 724→716 | 0.000→0.000 |
| desktop | /work/whx | 66→69 | 1516→1625 | 737→745 | 88→167 | 136→152 | 0.000→0.000 |
| desktop | /work/leap | 87→76 | 1713→1789 | 758→745 | 178→315 | 168→172 | 0.000→0.000 |
| desktop | /work/arab-health | 75→77 | 1619→1733 | 758→779 | 132→202 | 124→156 | 0.000→0.000 |
| desktop | /technologies/arc-shift | 69→73 | 1549→1604 | 738→779 | 99→64 | 156→140 | 0.000→0.000 |
| desktop | /technologies/interactive-wall | 74→70 | 1674→1573 | 738→779 | 224→56 | 132→132 | 0.000→0.000 |
| desktop | /work | 73→75 | 1610→1653 | 758→779 | 46→46 | 208→188 | 0.000→0.000 |
| desktop | /technologies | 58→58 | 1468→1470 | 718→719 | 28→28 | 156→160 | 0.000→0.000 |
Limit: fixture media is served through the test harness, so transfer is measured from response bodies and network throttling does not apply to it.

**Final corrections run (PR #34, focused final review of `dccd2df`; tested commit `408f24a`).** Before and after on the same browser cases (administrator and editor, project and technology forms, desktop and 390 px phone): Undo 18 pass / 14 fail before, 32 / 0 after; unavailable photographs not listed before, repair 84 / 0 after; CMS card preview used the Make-lead order before (3 to 4 fail incl. technology), 26 / 0 after; filmstrip panorama and tall thumbnails were cropped before (2 fail), 6 / 0 after; unpublish, republish and revision restore of order, caption, poster and framing 20 / 0 both before and after (no defect found). Private or missing photographs leaked into the public `cover` and every `poster` field after reorder and framing (reproduced on Work and Technologies, 2 fail), fixed in `assemble.ts` (public payload keeps only ids the public read can see), 24 / 0 after. Media-screen verification (`e06-private-projection-e2e`, no always-true assertion): the photograph is confirmed public first (row public, page, listing and home carry it, file URL answers 200), then made private with the real "Make private" control and no republish (published version unchanged); page, listing, home, sitemap, share-image meta, JSON-LD and the visitor's network requests no longer expose it and the old file URL answers 404, on Work and Technologies, 36 / 0. The first attempt at that test failed 9 checks from test mistakes (guessed file URL, visibility reset by SQL), not product defects. Unit 397 / 0, typecheck clean, `eslint src` 0 errors and 3 warnings (not clean; see below). `final-regression.sh` on `408f24a`: 63 steps exit 0 and no failed assertion in any log (checked by reading the logs, not only exit codes). Two earlier full runs on `daff38c` and `38288d4` were killed by the container mid `site-fixes-e2e` (no failed assertion, processes gone) and are not counted as proof. The `logo-display-e2e` React #418 message from the earlier run is still unexplained; this run passed it 176 / 0 and no log contains #418, which is not a fix. Not verified: real phones, genuine YouTube and Drive playback, the Vercel preview was not opened.

**Test corrections after the evidence review (tests and docs only; follows `8e88e02`).** `e06-private-projection-e2e.cjs` now (1) fetches and checks each page on its own (detail page, listing, home, sitemap) instead of joining the responses, and requires the photograph on the detail page and the listing on their own before the change; (2) requires HTTP 200 and the page's expected content before any privacy assertion, and reports a page that did not load as a failure instead of passing on empty text; (3) requires an explicit 403 or 404 for the former public file URL after redirects (15 s limit; network errors, timeouts and 5xx fail). The first run of the stricter test failed 6 checks because the sitemap on this local stand-in is a valid but empty `urlset` (indexing is closed), so the test expected a URL that is not there; the sitemap is now checked as a loaded valid `urlset` that must not leak (it never lists photographs). Focused run: 102 pass, 0 fail, Work and Technologies, former file URL 200 before and 404 after on both; home carries the photograph in both before-states. Because only tests and documentation changed, the full 63-step regression was not repeated; the run of record stays `408f24a`. **ESLint, recorded accurately:** `eslint src` reports 0 errors and 3 warnings: `parseVideoUrl` unused in `src/app/(site)/work/[slug]/page.tsx:15`; an unused `eslint-disable` directive for `jsx-a11y/media-has-caption` in `src/components/gallery/Theatre.tsx:42`; and `@next/next/no-img-element` in `Theatre.tsx:109`. None was fixed here. **React #418:** the earlier `logo-display-e2e` failure stays unexplained; it did not recur in the final run, which is not a fix.

**Not verified here:** real YouTube and Google Drive embeds (the sandbox blocks those hosts; the embed URL, one-player rule and no-autoplay are tested, the providers' own players and limits are simulated); real phones, Safari/WebKit and Firefox (Chromium only); real-device pinch zoom and orientation; any hosted or Vercel preview.

## Release of Enhancement 06 and hosted read-only checks (24 December 2026)

**Merge.** PR #34 squash-merged as `50c089fda6a467b1040f8db74395cfda762fa354` (parent `6b24b5a`, tree `7f463f498e71bbd00e1c2f57543175caec46f0db`, equal to the tree of the reviewed head `4647740e709650724babf749546718705fbe6b1f`). The reviewed head differs from `408f24a` (the last full regression) only in `docs/HANDOVER.md`, `docs/test-report.md` and `scripts/test/e06-private-projection-e2e.cjs`. Vercel Production deployment of the merge commit: GitHub deployment 8832234245, environment Production, status success ("Deployment has completed"), `https://enginious-7s850ruwi-enginious.vercel.app`. The deployment records its commit; I could not read Vercel's alias table, so the alias attribution is by commit status plus the behaviour seen on `https://enginious-com.vercel.app` (gallery markup `xg-*` is present on 11 Work pages; I made no before-capture, so this is attribution by inference).

**Evidence boundaries (not a single commit).** Full local regression 63/63 on `408f24a` (397 unit tests, typecheck passed, ESLint 0 errors and 3 warnings: unused `parseVideoUrl`, an unused `eslint-disable`, an `<img>` hint). Two earlier interrupted runs are excluded. Focused stricter privacy suite 102/102 on `4647740` (51 each for Work and Technologies; the real local CMS Media action with no republish; the former file URL 200 to 404 in both; the home page carries the id before, informational only, absent after). Run 1 of that suite failed 6 checks because the local sitemap is empty in closed mode. No proof for an open sitemap or hosted storage, and no full rerun on `4647740`. The earlier 235-check gallery matrix and the 1,584-state audit stay at their own tested revision (`0c29613`), with the performance trade-offs and simulated provider limits recorded above. The intermittent React #418 on the client logo editor remains unexplained; later passing runs do not establish a fix.

**Hosted read-only results (anonymous requests, then Chromium emulation; no sign-in, no writes).**
| Check | Result |
|---|---|
| `/`, `/work`, `/technologies`, `/solutions`, `/company`, `/contact`, `/privacy`, `/admin/login`, `/robots.txt` | all 200; every response carries `X-Robots-Tag: noindex, nofollow` (`/admin/login` adds `noarchive`); `robots.txt` is `User-agent: *` / `Disallow: /` |
| Homepage figures | in order: 300+ Projects Delivered, 15 Countries Served, 50 In-house Specialists, 100+ Technologies Developed |
| Detail pages found from the listings | 25 Work and 85 Technology pages, all 200 |
| Pages with gallery markup | 11 Work pages (one film tile each); no Technology page |
| Viewer on `/work/arab-health-2025`, `whx-2026`, `games-of-the-future-roadshow-2025` at 390, 768 and 1440 px | opens, Escape closes it, focus returns to the tile; no horizontal overflow on any checked page; no player before the click; the player loads after clicking the film tile (`autoplay=1` is set by that click) |
| Page without media (`/work/leap-2025`), `/technologies/arc-shift`, `/technologies/interactive-wall`, listings, home | load without overflow at all three widths |

**Not verified on the hosted site, and why.** The build environment blocks the Supabase storage host and YouTube hosts, so every picture and poster request and every embed failed (`ERR_TUNNEL_CONNECTION_FAILED`); the console errors in the run are all of that kind and say nothing about the site. So no hosted image, poster, thumbnail or film was seen, and "no blanks or broken listing cards" is **not** confirmed visually. Also untested: the Photos/Films filters and the one-item filtered viewer (no page has both kinds), mixed orientations, a multi-item Work mosaic, any Technology stage, filmstrip and arrow navigation (single-item viewers have none), one-active-player behaviour, real iPhone and Android, Safari, Firefox, and genuine YouTube and Drive playback. Manual checks for the owner and QA: open `https://enginious-com.vercel.app/work/arab-health-2025` (and `whx-2026`, `games-of-the-future-roadshow-2025`) on a phone and a desktop, confirm the picture and film frame, play the film, press Escape and check focus; then repeat on any Work or Technology page that gets several photographs and films. Tracked as `OWN-E06-1`.
