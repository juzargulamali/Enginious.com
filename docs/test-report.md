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

## Enhancement 05 (visitor-facing copy, proof of scale, simpler journey) - local stand-ins only

Branch `claude/visitor-experience-05`, base `e0cf9fb` (main). All results are LOCAL (Postgres stand-in, mock auth/storage). Nothing was run against hosted systems. "Implemented in draft" only: nothing is published or verified on production.

| Check | Result |
| --- | --- |
| `npx tsc --noEmit`, `npx eslint src` | clean |
| `npm test` (node --test units, incl. new projectMeta, company-figures, offerings, privacy-text) | 345 pass, 0 fail |
| New `visitor-e05-e2e` (14 pages x 19 forbidden count/jargon patterns, home order, Insights hidden, map, figures lifecycle through the real editor) | 47 pass, 0 fail |
| public, herokit, herokit-map-mobile, phase4-fix, phase5 | 50 / 353 / 140 / 76 / 142 pass, 0 fail |
| phase3, phase4, correction, site-fixes, regions, logo-display, feature-visibility, brand, enquiry, cms-workflow, admin, reference | all pass after the assertion updates below (last clean runs recorded in the PR) |
| visual-fixes-e2e | see "Pre-existing failures" |

### Assertions changed (each justified by an intended E05 behaviour change)

| File | Change | Why |
| --- | --- | --- |
| phase3-e2e | catalogue prints no total; "Matching examples: 1" | E05-01/07/08 numbers rule |
| phase4-e2e | home order projects before capabilities; map shows no totals or count pills | E05-05, E05-01/02 |
| phase4-fix-e2e | brief badge absent when empty; map has no counters; two marker kinds (office, delivery); technology list counted by rows; "Matching technologies: N" only when filtering | E05-10, E05-02, E05-01 |
| phase5-e2e | no zero badge on the brief menu | E05-10 |
| correction-e2e, site-fixes-e2e | "Matching examples: N", "Clear filters", "No examples match", "Explore our work", category pills removed | E05-01/07 |
| regions-e2e | an inherited process is one link to `/company#process` | E05-03 |
| visual-fixes-e2e | menu has 9 links (Insights hidden with no public articles); "Explore our work"; per-row Country label removed | E05-11, E05-09, E05-02 |
| herokit-map-mobile-e2e | uses the Dubai row; project reachability no longer reads a printed count | E05-01 |
| logo-display-e2e | "Selected collaboration" | E05-09 |

### Pre-existing failures (unchanged main, same fixtures)

`visual-fixes-e2e` fails on unchanged main `e0cf9fb` with the same fixtures (46 failing checks across widths: map chips expanded and named, clients starter fixture, company CMS sequence, brief counts). These are the same checks that still fail on the branch; they are fixture-related and not caused by Enhancement 05. Log kept in the evidence ZIP. Not fixed here (out of scope).

### Not tested or not done

Before/after screenshots at all required widths, 200% text and reduced-motion audits are in the evidence ZIP only where listed in the PR. Home performance and layout shift were not re-measured against main. The lighter people preview, one-at-a-time showroom teaser and single office selector on Contact are not implemented (see `docs/enhancement-05-report.md`).
