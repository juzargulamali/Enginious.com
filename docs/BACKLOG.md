# Backlog (tracked so nothing disappears between milestones)

## Phase 1: repair visitor journeys and project memory (DONE: passed independent QA, merged to `main` via PR #8 on 16 December 2026)
- [x] P1-00 Project memory: `CLAUDE.md` session rule, `docs/SITE-MAP.md`, `docs/HANDOVER.md` current state, this list.
- [x] P1-01 Anchors (`/#global`, `/#clients`, Solutions sections) land on their target; capability cards open Solutions sections.
- [x] P1-02 Map: zoom, markers, details and list stay in step; country-only Locations shown as country level.
- [x] P1-03 Work: one filter per sector whatever the case or spacing; zero state and reset; CMS sector suggestions and title/Year warning.
- [x] P1-04 Clients: links resolved by published slug or redirect; unlinked clients are plain names; stale links flagged in the CMS.
- [x] P1-05 Card media: shared cover decision, branded text panel, equal heights; dashboard separates photos / cover / video.
- [x] P1-06 Categories and showroom: no empty filters, no misfiling, category guidance, publish blocked for an obsolete category.
- [x] P1-07 Regional enquiry: address, cards, office shown and payload agree; Back/Forward and refresh restore the choice.
- [x] Owner review of the preview and merge approval.
- [ ] **Owner:** CMS repairs in `docs/content-todo.md` (section "Phase 1"). Not a blocker for the merge.
- [ ] Follow-up found in Phase 1 (not done): sharper UAE basemap and country-level pins for Qatar and Oman via `scripts/build-map.mjs`; card eyebrow shows "· 0" when a project has no Location or Year; a separate Solutions section for permanent installations (destination built in Phase 3; its own content record is still an owner task).

**Development status, 17 December 2026: CODE FREEZE. All six phases, the targeted correction pass (PR #19, `5654c13`) and the final pre-launch pass (PR #22, `320b704`: S11, S12, responsive and CMS layout corrections) are complete and merged. No known mandatory application coding remains from the approved scope. Only genuine defects, security issues, launch blockers found in hosted verification and separately approved enhancements may be built; nothing starts automatically.** Remaining work is the unticked items below: team content tasks (`docs/content-todo.md`), owner decisions and hosted verification, and the launch-day steps in `LAUNCH.md`.

## Post-freeze Enhancement 06: experience gallery for Work and Technologies (owner-authorised exception, 24 December 2026; COMPLETE AND MERGED as `50c089f`, code freeze reinstated)
- [x] E06-1 baseline audit and before screenshots (main `6b24b5a`, 24 labelled fixture scenarios)
- [x] E06-2 gallery model: one deterministic builder, stable item references, optional `gallery_order` / `gallery_framing`, no migration (`docs/gallery.md`)
- [x] E06-3 visitor views: Work mosaic, Technology stage, shared media theatre, compact layouts, reduced motion
- [x] E06-4 CMS "Experience gallery" panel (Cover / Main video / Gallery / More videos, add, reorder, per-item framing, replace, reuse, undo, live preview desktop and phone)
- [x] E06-5 tests (unit, editor and visitor e2e, responsive matrix, main-vs-branch performance), docs, staff guide, evidence pack outside git
- [x] E06-6 final corrections: Undo never discards newer edits; unavailable photographs repairable in place; listing preview = listing (shared `listingMedia`); filmstrip honours Fit/Auto (suite `e06-final-corrections-e2e`)
- [x] E06-6 review pass (PR #34 review): per-axis framing, Automatic = whole picture, orientation layouts, film poster/URL/caption editing, listing-card/full-frame/selected-row previews, legacy media read only, evidence with realistic photographs. Open for owner QA: real provider playback, real phones, Safari/Firefox.
- [x] E06-7 released: PR #34 squash-merged as `50c089f` (reviewed head `4647740`, identical tree), Vercel Production deployment of `50c089f` succeeded, read-only hosted route checks recorded in `docs/test-report.md`. Not a launch: the site stays unlaunched and noindex.
- [ ] **Owner/QA (open):** real-device checks (iPhone Safari, Android Chrome), Safari and Firefox, genuine YouTube and Google Drive playback, and a look at the first Technology gallery and a Work gallery with several photographs and films once content exists (the hosted pages checked had none of these; hosted media could not be loaded from the build environment). Tracked as `OWN-E06-1`. (Housekeeping: `TEAM-E06-1` had the role `TEAM`, which the checklist generator does not know, so it was missing from the Word export; it is now under Content and marketing.)
- [ ] Unexplained, open: the one React #418 message in an earlier `logo-display-e2e` run. Three ESLint warnings remain (unused `parseVideoUrl` in `work/[slug]/page.tsx`, an unused `eslint-disable` and an `<img>` hint in `Theatre.tsx`); no cleanup was done in the release.
- [ ] **Team:** nothing to migrate. Optionally set Format on vertical videos that are not YouTube Shorts and enter film lengths you know

## Post-freeze Enhancement 05: visitor-facing copy, proof of scale, simpler buying journey (owner-authorised exception, 23 December 2026; DRAFT PR, not merged)
- [x] E05-01/02/03/07/08 publication counts and CMS wording removed (map, regional pages, Work, Technologies, cards); search feedback only after a real filter
- [x] E05-04 homepage company figures in Site settings (manual values, administrator approval, hidden by default, staff-only evidence)
- [x] E05-05/06/09 homepage sequence and copy, offering assignment diagnostics, Company hero and leadership heading, client copy
- [x] E05-10/11 Saved ideas, empty-brief copy, Contact intents, Insights hidden until public articles, editable privacy wording with approval gate
- [x] PR #32 review: server-owned approvals for figures and privacy (R1 to R3), Home reel and proof from verified published data only (R4), lighter people preview, one showroom exhibit at a time, one office choice on Contact, Careers and Insights states, editor/isolation/journey/interaction e2e suites
- [x] PR #32 combined corrections: (A) showroom depth stage restored (desktop up to 3 per side, tablet three exhibits, phone centred with neighbours); (B) people carousel reaches every eligible person; (C) company figures in ONE inline area with live vs draft state; Home Featured cap (six) tested and documented
- [x] Approval safeguards prepared locally: atomic `cms_restore_revision`, database-owned approval policy, preflight, postflight, rollback, release tests (migration NOT applied to any hosted database)
- [ ] **Owner decision, database:** approve applying `20261223000000_site_approvals.sql` to the hosted database (order and consequences in `docs/cms-setup.md` section 20); until then Site settings approvals and restore show a setup message on a database without it
- [ ] **Owner:** approve company figures and privacy wording; decide on a fourth stored enquiry type (migration) for experience centres
- [ ] **Team:** split the combined Solutions record and set Commercial offering on all three; remove typed counts from regional "At a glance" rows

## Post-freeze Enhancement 04: CMS publishing and team workflows (owner-authorised narrow exception, 21 December 2026; DRAFT PR, not merged)
- [x] 01 to 05 first start of Clients with the selected clients, scopes, readiness, grouped error report, commit-time freshness (migration tested locally; applied to the hosted database, owner-reported 22 December 2026, not independently verified)
- [x] 06 to 08 selection caps, named outcomes with Retry failed only, Save draft & next and back to results
- [x] 09 to 11 live order preview, repeat-import block on the server, settings dependency panel
- [x] 12 to 14 staged media upload queue, redirect batch dry run, Content health triage
- [x] 15 to 17 audit filters and paging, enquiry load states, Finder and Inside the Build visibility labels
- [x] Evidence: 15-section lifecycle matrix, parity across all types, previous-schema compatibility, preflight and rollback files, responsive and keyboard checks (`docs/enhancement-04-report.md`)
- [x] PR #29 review corrections: finding 05 lock order and legacy import, mobile select-page control and checkbox state, operations matrix, old-schema wording (`docs/pr29-review-corrections.md`)
- [x] Owner decision 1: code approval. PR #29 squash-merged as `f9540ac` (22 December 2026); production deployment verified; code freeze reinstated
- [x] Owner decision 2: hosted database step (backup, preflight, migration, verify). **Owner-reported and verified by the owner on 22 December 2026; NOT independently verified by Claude (no hosted access).**
- [ ] Owner decision 3: client showcase activation (which clients may be named)
- [ ] Hosted verification of the preview and, after approval, the hosted database; real phones, Safari, Firefox, screen readers
- [ ] Follow-ups (not started): select-all header checkbox on a 320 px phone not reachable in the test (cause not investigated); health and readiness differ for a technology without a category (documented)

## Post-freeze Enhancement 03: hero kit (Global presence layout, /solutions and /company heroes) (owner-authorised, scoped exception to the code freeze, 19 December 2026; MERGED as PR #27, `a013c5d`; freeze reinstated)
- [x] A: Global presence rebuilt as two independent columns, closable rail, Champagne selection, network lines, Offices row, narrow summary
- [x] B: /solutions split hero with the supplied miniature, 01/02/03 markers, numbered strip, three editorial sections, supporting-services sequence
- [x] C: /company split hero with live callouts, story thread, optional photo and milestones, paired Mission / Vision; process untouched
- [x] Tests: `herokit-e2e` (357 checks), baseline-vs-branch comparison of site-fixes / phase3 / phase4 / phase4-fix / public suites, brand tests
- [x] PR #27 review round: mobile map focus order and summary toggle, hero LCP (AVIF, exact sizes), QA gaps (jsonld isolation, tag clip, 1,584-state matrix, offline build, story photo lifecycle), visual review pack
- [x] Final cosmetic corrections: hero artwork blend (Company and Solutions), Company phone key vs thread, headline last line on wide screens (`herokit-cosmetic-e2e`)
- [ ] Follow-up (optional): measure hero LCP on the hosted preview; decide whether the remaining phone LCP gap to main (about +0.4 to 1.3 s locally on throttled 3G-class links) is acceptable or whether to ask for lighter artwork
- [ ] Follow-up: intermittent `enquiry-e2e` failure (detail view attachment) seen once in a long run
- [ ] Owner (open, post-launch content): real story photograph and verified milestones (MED-09, optional); owner-supplied renders are conceptual and must stay labelled as such
- [x] Owner approval and merge (PR #27, `a013c5d`); production deployment succeeded
- [ ] Hosted verification: recheck the intermittent `enquiry-e2e` failure (detail view attachment) and measure hero LCP on the hosted site

## Post-freeze Enhancement 02: Brand alignment, official logo and self-hosted typography (owner-approved exception to the code freeze, 19 December 2026; MERGED as PR #25, `0a46382`; freeze reinstated)
- [x] Audit typography, colours, logos, icons, gradients, buttons, states and font dependencies (`docs/brand.md`)
- [x] Centralised semantic brand tokens; dark and light surface scopes; public CSS literals replaced
- [x] Montserrat + Geist Mono self-hosted (`next/font/local`), no `next/font/google`, offline clean build proven
- [x] Official logo in header (horizontal, symbol on compact mobile), footer, favicon, app icon, share image, JSON-LD
- [x] Tests: `lib/brand.test.ts` (12), `brand-e2e` (186 checks), 1,584-state responsive audit, integrated regression
- [x] Final corrections (owner review of 19 December 2026): official vector logo from the EPS files; footer column proportions; font-swap layout shifts removed (Europe CLS 0.157 to 0.000; per-weight fallback metrics and `ch` measures); performance reporting corrected
- [x] Owner: final visual review and merge approval (19 December 2026); merged and deployed to production

## Post-freeze Enhancement 01: Client Logo Display Manager (owner-approved exception to the code freeze, 18 December 2026; MERGED as PR #24, `4d79e43`)
- [x] Reproduced the problems on unchanged `main` with generic fixtures; causes recorded in `docs/HANDOVER.md` (fixed 110 x 30 box, 200 px upload minimum for logos, 5 px clipping of the selected first client on phones).
- [x] Automatic fitting by proportion (portrait, square or emblem, landscape, extra-wide), uniform container heights, no cropping or stretching, ignoring transparent borders measured once by the server.
- [x] CMS "Logo display" panel inside the client's Logo group: live preview (3 sizes x 3 states, optional neighbours), size, background, format, alignment, padding, transparent space, separate dark-logo settings, resets. No migration (`data.logo_display`).
- [x] Server-side validation and re-measurement; draft, publish, history and restore use the existing client record.
- [x] Unit tests `src/lib/client-logo.test.ts`; browser suite `scripts/test/logo-display-e2e.cjs` (fixtures `logo-fixtures.cjs`, `logo-setup.cjs`; measurements `logo-measure.cjs`; evidence `logo-evidence.cjs`).
- [x] Final correction pass (18 December 2026): transparent-space lifecycle (Off kept and never announced as ignored, reopening unmodified, independent standard/dark settings, stale answers cannot cross logos), file-format guidance corrected (no SVG), non-blocking warning for exceptionally narrow artwork, animated WebP always shown whole.
- [ ] **Team (CON-15):** open each client with a logo, check the preview, press Save if the panel asks for it, publish, check the showcase. **QA (QA-08):** hosted preview and real devices.
- [ ] Later, only if wanted: use the same component for testimonial and project-quote organisation logos (audited, not changed); a way to re-measure all clients in one go; SVG is rejected by the media pipeline and stays rejected (export logos as transparent PNG); display sizes depend on the 1600 px derivative.

## Targeted visual and interaction corrections (complete: PR #19 merged as `5654c13`, 17 December 2026; not a phase)
- [x] Map panel: technology chips keep their padding; project links and chips styled independently.
- [x] Delivery locations: directory rows, equal heights, 4 / 3 / 2 / 1 columns by available width, no name split inside a word.
- [x] Clients: every displayed name selectable; where no published work is linked, the name with an "Explore all projects" link (no explanatory sentence); neutral instruction text. Cause recorded (starter list still public, stale project addresses).
- [x] Company process: any number of steps; one row, two balanced rows or timeline; shared alignment; per-step connection and light; ten distinct drawings. The CMS list is shown as entered, with no automatic merging (final pass).
- [x] Header brief panel: text wraps, actions stack, panel stays on screen.
- [x] Regression script `scripts/test/visual-fixes-e2e.cjs` with fixtures `scripts/test/visual-fixes-setup.cjs`.
- [ ] **Team, delegated by the owner on 17 December 2026, not yet confirmed complete (OWN-11):** publish the client records from the CMS (permissions first; name permission, logo approval and attribution rules unchanged). Until then only Global Biofuels Alliance shows a project. Read-only check: `docs/cms-setup.md` section 17.
- [x] **CON-13 (owner-reported, 17 December 2026; not independently verified):** the owner removed the duplicate "Support" entry from the hosted CMS. Seven stages ending with Support are intended; the page still accepts any number of CMS stages.
- [x] Header with enlarged text: layout chosen from the bar width in rem; nothing clipped, overlapping or off screen from 1920 to 320 px at 130 to 200% text; unchanged at the default text size (pixel comparison, 360 px and wider). Mobile menu scrolls; footer columns shrink and stack; skip link no longer shows with large text.
- [x] `public-e2e` canonical check updated to the Phase 6 policy (both cases asserted); the old assertion failed identically on unchanged `main`.
- [x] **Accessibility, enlarged text on phone widths (final pre-launch pass, merged in PR #22, 17 December 2026):** the sections that ran off the screen were corrected at their root cause (columns may be narrower than their longest word, rows may wrap, long words break inside their box), without hiding overflow, shrinking type or removing content. Emulated Chromium: 1,584 page states (24 routes, 13 portrait widths, 3 landscape sizes and 2 zoom cases, text at 100, 125, 150 and 200%): **115 findings on unchanged `main`, 0 on the branch**. Normal-size layout compared with `main` on all 168 route and width states: identical except where an overflow was corrected. **Still open: real phones with the OS text size at its largest (QA-02, QA-03).**
- [x] CMS media detail page, phone-width overflow (pre-existing; fixed in the final targeted correction, merged in PR #22): the single editor column could not shrink below its widest content (3 px too wide at 390 px) and the file chooser was wider than a 320 px phone. Two scoped admin rules (`.adm-editor` column `minmax(0, 1fr)` below 1100 px; file inputs `min-width: 0; width: 100%`); no permission or upload change. `admin-visual` now checks 320, 360 and 390 px (29 checks).
- [ ] Not verified: hosted preview, real phones, Safari, Firefox for these five areas.

## Future phases (backlog only: do not start without the owner's go-ahead)
**Boundary for every future phase (owner decision, 16 December 2026):** Marketing & Growth lives in Enginious OS. The website CMS keeps publishing, technical SEO, GEO, AEO, content health and future integration support. Do not build a duplicate marketing management system inside the website CMS.
### Mandatory before launch (recorded at Phase 3 approval; the first two are built in Phase 5 and wait for the hosted migration; the last two are not started)
- [ ] **Structured storage for enquiry selections.** *Update 17 December 2026: the owner reports the migration applied and a regular Contact enquiry stored as version 2 (owner-reported, not independently verified). Kept open only for the deferred hosted checks: more than 12 selections and structured Project Brief answers.* *Earlier status: code merged to `main` (`2b3df5b`); migration complete and tested locally; NOT complete on hosted production until `20261219000000_phase5_enquiry_brief.sql` is applied with the owner's approval and verified with the preflight (`docs/cms-setup.md` section 16). Decided: no backfill; historical rows stay as written and remain readable.* Replace the twelve-technology workaround: a reviewed migration that lifts the rule on `enquiries.technologies`, gives the reference project its own columns (id, slug, title at submission), backfills existing rows from `source_path` and leaves `source_path` as the pathname only. Also required before the Enginious OS integration.
- [ ] **No silent loss during a catalogue outage.** *Phase 5 status: built and tested locally on both schemas (kept and marked unchecked on the new schema; refused with a retryable message on the earlier schema; a general enquiry is always accepted). Stays open until the Phase 5 application is on production and the behaviour is confirmed there.* Today, if published content cannot be read when an enquiry is submitted, technologies beyond the first twelve are not recorded and the reference project is dropped. The enquiry must keep the complete selection (or tell the visitor and staff plainly) in that case.
- [ ] **Real enquiry delivery.** With the owner's approval, send real test enquiries on the hosted site (with and without a reference project, more than twelve technologies, each region) and confirm the stored enquiry, the CMS inbox and the notification email show the same final list and the right recipients.
- [ ] **Real devices and browsers.** Check real phones (iOS and Android), Safari and Firefox: Contact selection and destination, Work filters, gallery lightbox, technology pages. Only emulated Chromium has been checked.

### Phase 3: portfolio, content and technology catalogue (DONE: approved by the owner, squash-merged to `main` via PR #11 as `13599ee` on 16 December 2026; production deployment successful. Open items below are owner and content actions, not code.)
- [x] P3-00 Owner-reported Phase 2 completion recorded as owner-reported (`docs/HANDOVER.md`).
- [x] P3-01 Content model: tags, case-study chapters, gallery and videos, verified figures, client approvals and relationship kinds, testimonial media, solution offerings, region enrichment, FAQ placement; derived relationships and deterministic recommendations.
- [x] P3-02 Technology catalogue (search, category and tag filters, shareable address) under the unchanged showroom; decision-ready technology pages.
- [x] P3-03 Work discovery and flexible case studies with lightbox gallery.
- [x] P3-04 Client showcase, testimonials, three Solutions offerings with fixed anchors, regional enrichment.
- [x] P3-05 CMS: tag manager, bulk tags, foldable groups, readiness summary, multi-select and multi-media pickers, grouped Content health reminders. CSV import assessed and not built (reason in `docs/HANDOVER.md`).
- [x] P3-06 Targeted checks: unit, database, one production build, `phase3-e2e` and affected suites.
- [x] P3-07 Docs and `docs/content-entry-guide.md`.
- [x] **Final correction pass (after independent review of `b2f4628`; same draft PR #11):** C1 client permissions enforced on every publishing path · C2 tag list protected on the server · C3 structured countries and alias-aware country filter · C4 managed industry list and CMS > Industries · C5 reference project and all technologies carried into the enquiry · C6 technology pages without empty headings · C7 compact Work filters · C8 case-study spacing and wrapping · C9 grouped Content health lines · new suite `correction-e2e`.
- [x] **Sign-off corrections (after the owner's test with real content; same draft PR #11):** S1 every technology of the reference project offered as individually selectable suggestions, no silent cut at twelve, no automatic refill, final choice on the enquiry page and in the email · S2 reference project identified by record id (renamed, reused, unpublished and missing handled; title at submission kept) · S3 destination shown, changeable, earlier choice kept, project's office only suggested · S4 `reference-e2e` (45 checks). No migration.
- [x] **Source-path correction (review of `9d285fa`):** submitted `sourcePath` reduced to a plain internal pathname; reference and extra-technology metadata written only by the server from validated published records; regression checks in `enquiry.test.ts` and `reference-e2e` section 6b (no reference, rejected reference, forged metadata, 14 unique technologies through to the CMS and the email).
- [ ] **(Now also listed under "Mandatory before launch".) Before the Enginious OS integration (needs a reviewed migration; not started):** replace the twelve-item workaround on `enquiries.technologies`. Lift the column rule so the whole selection sits in one column, give the reference project its own columns (id, slug, title at submission) instead of `source_path`, backfill existing rows from `source_path`, and leave `source_path` as the pathname only. Enginious OS should read columns, not parse an address.
- [ ] **Owner:** record name and logo permissions on clients before publishing or re-publishing them; review the recommended industry mappings in `docs/content-todo.md`; choose Countries on projects that Content health lists.
- [x] **Owner:** reviewed and approved PR #11 (merged `13599ee`).
- [x] **Owner:** migration `20261218000000_phase3_link_fields.sql` applied to the hosted database and the post-migration preflight verified (owner-reported, 16 December 2026; `docs/cms-setup.md` section 14).
- [ ] **Owner / website team:** content tasks in `docs/content-todo.md` section "Phase 3" (tags, technology details, case-study chapters, client approvals, split of the experience-centres and permanent-installations record, regional content, the four missing project covers and the one year discrepancy).
- [ ] Follow-ups (not done): portraits on the regional "local team" block; enquiry prefill from a Solutions offering; real-device checks of the lightbox; reference project as a column in the enquiry inbox list; enforcing approvals inside the database publish functions (needs a migration; today the application enforces them); an approval gate on a project's client text and attribution wording (today reported by Content health only).

### Phase 2: CMS workflow and media controls (DEVELOPMENT DONE: merged to `main` via PR #9, `a4b688d`, 16 December 2026. Open items below are hosted actions for the owner, not code.)
- [x] Bulk reviewed-import publish runs the same publish check as single publish, in the server action (correction pass; no migration).
- [x] Technology publication is validated against the published category list, with settings-read errors refused explicitly (correction pass).
- [x] Back/Forward between two anchors of one page keeps the browser's restored position (correction pass).
- [x] Database backstop for the publish rules: written and tested locally in `20261217000000_relationships_publish_guards.sql`. **Not applied to the hosted database: needs owner approval** (`docs/cms-setup.md` section 12).
- [x] Final QA: card cover works without a video; European branch office marker at Poznań.
- [x] Relationship integrity: identity-based links (`ref_ids`), one resolver for public pages, editor and audit; read-only audit with eight classes; reviewed repair queue (drafts only, version-checked, audited); slug history; publish safeguards.
- [x] Content Health dashboard (live / draft-only / relationships / missing / media / search readiness / regional), no score, "unable to verify" when a read is incomplete.
- [x] Draft versus live comparison, "Used by", live-problem notes, publish failure list; list filters, duplicate queue, public order preview, selected-record bulk actions.
- [x] Media Manager: search and filters, usage and unused, replace keeping the id, delete/replace warnings, focal and crop previews, duplicate warning, upload progress, direct-to-storage uploads up to 25 MB (bucket limit needs `20261217010000_media_phase2.sql`), on-demand video link check.
- [x] Search readiness: structured data from verified fields, short answers, search preview in the editor, AI-search and AI-training crawler switches, `/llms.txt` (off until indexing is on).
- [x] Enginious OS boundary documented (`docs/architecture.md`); nothing built.
- [x] Final correction pass: identity kept for unresolved links, history-checked binding on save, identity-based publish exemption (app and SQL), history fallback for reused slugs, deleted owners kept in history; repair screen scopes, counts, scoped accept, remembered dismissals, revalidation; category counts and wording; effective upload limit; showroom positioning; stock review note; regional short answers on pages; video structured data; crawler tokens checked; deployment sequence and read-only preflight.
- [x] Closing corrections: repair selections limited to the visible view; backfill skips archived records; media rollback restores recorded bucket limits.
- [x] (owner-reported 16 December 2026, not verified by the build session) **Owner approval, then apply the two Phase 2 migrations to the hosted database** (order, checks and rollback in `docs/cms-setup.md` section 12). Afterwards run "Bind link identities" once on Content Health.
- [x] (owner-reported, not verified by the build session) Repair queue worked: 83 outdated relationships repaired (47 technology corrections published, 36 client corrections in drafts), 24 working copies categorised, zero visitor-facing relationship issues in the latest audit. Client publishing and attribution approval remain open.
- [ ] Verify on hosted Supabase: signed direct upload and Storage CORS for files over 4 MB; the publish guards with real data.
- [x] Intercept Back/Forward with unsaved edits (tab close and in-app links are covered).
- [ ] `/work/whx` experience tabs render only the selected tab in the HTML. Region hero videos have no date field, so they emit no video structured data.
- [ ] Before indexing is enabled: open the vendor pages for the crawler tokens that were confirmed only through search summaries, and decide on CCBot and Bytespider (unverified list in `lib/seo/robots.ts`).
- [ ] A slug-only link that is already live and whose slug was reused still resolves by slug publicly until decided (reported as ambiguous). Consider hiding such links publicly once the backfill has run and the queue is empty.
- [ ] Check Back/Forward between anchors, and the CMS, on real Safari and Firefox and on real phones (only emulated Chromium was run).
- [ ] Remove the unused `lib/content/links.ts` once nothing refers to it.
### Phase 3: approved content
- [ ] Owner-approved copy, client relationships and attributions, project media, leadership messages (`docs/content-todo.md`).
### Phase 4: visual storytelling, interactive experiences and global presence (DONE: approved by the owner, squash-merged to `main` via PR #13 as `782bc6f` on 16 December 2026)
**Design objective (owner, 16 December 2026):** a futuristic, premium, interactive experiential technology website that immediately demonstrates its capabilities and international presence.
- [x] Visual technology catalogue cards (picture, optional muted preview, category, summary, tags, brief control, phone filter sheet).
- [x] Distinct showroom illustrations instead of repetitive generic shapes; grounding and selected hierarchy.
- [x] Muted video and motion previews (existing preview architecture reused; also respects data saving).
- [x] Interactive product demonstrations: reusable framework plus Tri-Helix, Sliding Screen, Kinetic Wall & Ceiling (conceptual, labelled, CMS on/off and type).
- [x] Cinematic project and case-study presentation (photography-led Work cards, full-width opening picture).
- [x] More immersive global presence (totals, thumbnails, technology connections, reset, keyboard) and regional page checks.
- [x] Visual project brief (thumbnails, count, reference project, routes; limits and server validation unchanged).
- [x] Homepage journey order and photography-led selected work.
- [x] CMS controls (four optional technology fields) and grouped Content health reminders for missing visual assets.
- [x] Performance, accessibility and reduced-motion rules applied; measurements in `docs/performance.md`.
- [ ] **Real product photography and transparent assets: content task for the team** (`docs/content-todo.md`, "Phase 4": consolidated checklist with specifications).
- [x] Owner review of the preview: approved, including the visual direction and the homepage section order.
- [ ] Owner decision still open (CMS switch, no code): whether each of the three demonstrations stays switched on, and whether any other technology should show one.
- [x] Tower layout shift on phones (found while measuring Phase 4): fixed in the final correction pass (fixed steps and a constant-height detail panel; CLS 0 in the controlled local run).
- [x] **Final correction and design polish (same draft PR #13):** one count for the brief everywhere with a breakdown; clean-up after a sent enquiry; collision-aware map labels, view-scoped counters, all technologies reachable, three marker kinds, regional coastline detail; mixed picture shapes and fitting fallback drawings in the catalogue with visible filter state; the phone filter sheet as a modal dialog; demonstration finish (cue, depth, tap-to-ripple, wall / ceiling views); regional offices strip and hero loading state; controlled performance comparison. Suite: `phase4-fix-e2e`.
- [x] Sign-off verification: stale reference project after an explicit invalid reference, and exclusions surviving a completed enquiry after a switch of reference project; both reproduced, fixed and covered (`phase4-fix-e2e` section 8). Homepage order and visual direction approved by the owner: no further change.
- [ ] Possible later polish, not started: free pan and zoom on the map; on wide screens the map column is shorter than a long place panel.
- [ ] Not done in Phase 4, by design: no new map engine or globe, no 3D engine, no configurator or pricing (Phase 5), no change to the hero showreel behaviour.
- **Boundary:** Marketing and Growth remains in Enginious OS. The website CMS keeps technical SEO, GEO, AEO, publishing, content health and integration support. No duplicate marketing system.
- **Standing constraints:** do not reintroduce the Digital Atrium, oversized platforms, overlapping slabs, tunnel effects or excessive scroll animation; never invent specifications or figures.
### Phase 5: Inside the Build, Experience Finder and project brief configurator (APPLICATION DEVELOPMENT COMPLETE AND MERGED to `main` as `2b3df5b`, 17 December 2026, PR #15; migration NOT applied to the hosted database: pending owner action)
- [x] Inside the Build: `/inside-the-build`, CMS-managed stages (order, hide, media, comparison, facts, links), illustrative diagrams labelled as such, hidden until switched on with two published stages.
- [x] Experience Finder: `/experience-finder`, five optional questions, deterministic and explained recommendations from recorded suitability only, exclusions only by explicit rules, related results kept apart, honest no-match route, never adds to the brief by itself; hidden until published, switched on and at least five technologies carry suitability.
- [x] Project brief configurator: `/project-brief`, the same selection and the same send as Contact; review before sending; typed details never stored in the browser; the simple form at `/contact` unchanged.
- [x] CMS: Finder record, technology suitability fields, bulk suitability matrix, recommendation preview on working copies, Inside the Build stages and switch, focused Content health checks.
- [x] Enquiry storage: structured columns, 40 technologies, outage handling, one reading for inbox and email, earlier-schema compatibility; migration, read-only preflight and rollback prepared and tested locally.
- [x] Inbox: structured brief, visitor-provided against verified, print layout.
- [x] Final correction pass (17 December 2026, same draft PR): shared eligibility for every positive mention (an excluded partner no longer appears under "Works well with"); space as three outcomes (fit, incompatible, incomplete) with "Space confirmation required"; conflicts inside the visitor's brief explained, never removed; floor-plan drawings and proposed ranges on the space choices; grouped results; compact brief summary on every step; rollback no longer lets an unchecked selection look verified, plus a tested restore script.
- [x] Final sign-off pass (17 December 2026, same draft PR): rollback takes the table lock first and verifies its backup (concurrency test added); a technology with no confirmed minimum is grouped under "Space confirmation required" when dimensions are typed; rollback documentation separates application rollback from schema rollback; separate content-types step.
- [ ] Intermittent React hydration error (#418) seen once on a CMS settings page during one local browser run of the correction pass. Not reproduced in four later runs; no log, trace or screenshot was kept. Not investigated. If it recurs: note the page, run the page against a development build to get the full message, and check for values that differ between server and browser (dates, times, locale formatting).
- [x] **Owner:** reviewed and approved; PR #15 squash-merged as `2b3df5b` (17 December 2026).
- [x] **Owner:** hosted backup, migration and preflight before and after: **owner-reported done on 17 December 2026, not independently verified** (19 → 23 reference fields, 0 → 8 structured columns, limit 12 → 40; 196 records, 123 published, version sum 555; enquiries zero at migration).
- [ ] **Owner / QA (deferred by the owner):** hosted enquiry with 13 to 40 technologies, a structured Project Brief enquiry, staff email against the inbox, real phones, Safari, Firefox (`docs/content-todo.md` QA tasks).
- [ ] **Team:** record suitability (all three minimum dimensions where they exist), write the stages and supply real workshop media (`docs/content-todo.md`, "Phase 5"). **Owner approves the content before either page is switched on.**
- [ ] **Owner / operations:** confirm or change the proposed space ranges (9 m² / 36 m²).
- [ ] Not verified: hosted behaviour, real devices, Safari and Firefox, real media. Limitations: `docs/HANDOVER.md` current state.
### Phase 6: search, AI discovery and launch readiness (DONE: approved by the owner, squash-merged to `main` via PR #17 as `783a50c` on 17 December 2026; production deployment successful. NOT launched, indexing NOT activated. Open items below are owner decisions, team tasks and the two mandatory engineering items before domain cutover.)
- [x] Route eligibility matrix and a crawl audit that proves it in the closed state and in a simulated launch (`docs/seo-route-matrix.md`, `scripts/test/seo-audit.sh`).
- [x] Sharing image fallback; canonical only with a public origin; `/project-brief` noindex; Finder page readable before the tool loads.
- [x] Crawler tokens re-checked with evidence levels (`docs/seo-crawlers.md`); lists unchanged; policy activation left to the owner.
- [x] Legacy URL register and fillable template (`docs/url-migration.md`). **Input missing: the old site's address list.**
- [x] AI visibility worksheet, ten buyer questions, no results invented (`docs/ai-visibility-worksheet.md`).
- [x] Analytics event map, consent-gated, no provider activated (`docs/analytics.md`).
- [x] Performance comparison with `main` (no regression) and targeted accessibility pass; 320 px reflow and breadcrumb target fixed.
- [x] Launch runbook with stop/go criteria and rollback (`LAUNCH.md`); single all-phases team checklist and Word export (`docs/content-todo.md`, `docs/handover/`).
- [x] Correction pass (17 December 2026, same draft PR): strict shared indexing policy with explicit production and a non-throwing rendering base; llms.txt links into a page follow the parent; analytics dispatch boundary, withdrawal control and failure isolation; provisional legacy register (ten rows, nothing activated); heading order fixed in the footer and on Work.
- [x] Vendor crawler pages (OpenAI, Perplexity, Apple, Common Crawl) read directly and the ten old addresses validated (read-only) on 17 December 2026. Still level B: Google, Microsoft, Meta, Amazon; level C: ByteDance.
- [ ] **Owner:** review and approve the 26 rows of the legacy register, including the sixteen found in the old sitemap.
- [x] **S11, one-hop redirects (engineering done and merged in PR #22; local tests only; hosted proof still open):** trailing slashes are handled in `src/proxy.ts` after the rule lookup (`skipTrailingSlashRedirect`); matrix 180 of 180 on the branch (176 earlier cases + 4 query-merge), 121 of 176 on unchanged `main`. **Still to do, hosted:** the rehearsal measurement with the approved rows (QA-07).
- [x] **S12, company profile PDF addresses (engineering done and merged in PR #22; local tests only; hosted proof still open):** `/company-profile.pdf` and the one historical WordPress address serve the published CMS profile directly (no redirect). **Still to do:** the owner's decision (OWN-03), the team uploads the approved file (CON-14), the hosted check (QA-07). Hosted media was not touched.
- [x] Final targeted correction (17 December 2026, same draft PR): events queued before the provider loads are cleared the moment consent is withdrawn, so a re-grant starts with an empty queue (`createTracker` in `lib/consent.ts`; unit and browser regression tests). Global slash handling deliberately not changed.
- [x] **Owner:** reviewed and approved PR #17 (merged `783a50c`). The merge launched nothing.
- [ ] **Owner:** supply the old site's address list (export, sitemap or analytics top pages) so the redirect register can be filled and tested before any domain move.
- [ ] **Owner:** decide the public domain, the launch date, the crawler policy (AI search / AI training switches), an analytics provider or none, and a default sharing picture in Site settings.
- [ ] **Team:** the tasks in `docs/content-todo.md` (content, media, operations, QA), in priority order.
- [ ] Advisory: regional page and Contact LCP on the emulated slow phone are about 1.3 to 1.6 s in the lab (same on `main`, inside the target, cause not investigated).
- [ ] Not started, separately approved work: Arabic / RTL (dependencies: translated and reviewed content for every published record, an RTL pass over every layout and demonstration, per-language addresses and only then hreflang, Arabic metadata and structured data, a language-aware enquiry flow and staff email).

---
*Everything below is historical (Milestones 1 and 2, October 2026). Open boxes there that still matter have been carried into the phases above or remain valid as written.*

## Milestone 1 (review): done
Home + Living Canvas, technologies showroom + Tri-Helix page, Work index + WHX case study, team gallery + leadership, Europe, contact + enquiry API/migration, noindex/robots/sitemap.

## Design revision (current): homepage benchmark
- [x] Profiling harness + before/after report (`docs/performance.md`).
- [x] Kinetic Tower hero, idea-to-experience story, evidence reel, real-geography map, routes, closing CTA.
- [x] Public review notes / placeholder labels removed (internal notes in `docs/content-todo.md`).
- [ ] **Awaiting visual approval of the homepage before rolling out:**
  - [ ] People: large-scale perspective gallery (transform-only motion, receding neighbours, swipe/keyboard).
  - [ ] Technologies: showroom using the distinct `TechForm` exhibits on a lit floor; per-technology pages.
  - [ ] Regions (UAE / Saudi Arabia / Europe) with the map and honest service lists.
  - [ ] Contact: stage-by-stage project-planning journey tied to the shortlist.
  - [ ] Work index/case studies and Insights/Careers in the same language.
  - [ ] Apply the same perf rules (no canvas loops, direct transforms, no backdrop/filter) and re-measure each page.

## Homepage revision 3 (this round): showreel + connected world
- [x] Showreel hero (file + YouTube modes, poster, controls, lightbox, phone composition, reduced motion, Save-Data).
- [x] Neon system (edges, routed traces, spine) and the seven scenes.
- [ ] Awaiting visual approval before extending the direction to People, Technologies, Regions, Contact, Work.
- [ ] Replace the YouTube background with the supplied file when available.
- [ ] Test the deployed preview on real desktop and phone devices (not possible from the build environment).

## Round 4 (this round)
- [x] Image registry (focal point, alt, licence, status), optimiser, media_assets migration; Juzar portrait in.
- [x] Hero regional strip, two-layer world map (19 project locations), people gallery, Company page, Contact redesign, scroll choreography.
- [ ] **Blocked on files:** the five attached photos (send as files) and stock sources; then `bash scripts/images/ingest-supplied.sh`.
- [ ] Reduce scroll cost (see docs/performance.md, revision 4).
- [ ] Brief uploads (storage + validation); Poznań office street address and local contact (city is done); real leadership messages.

## Milestone 2 (preview built; awaiting owner setup and review)
- [x] CMS: roles, invite-only access, content engine (draft/publish/unpublish/archive, revisions, slugs, redirects, ordering, featured), 13 content types, admin UI, import of the existing approved content.
- [x] Public site powered by the CMS with starter-content fallback; regions, Insights, Careers, FAQs, Solutions, Privacy (provisional), 404/error pages.
- [x] Media library (validated uploads, derivatives, private originals, picker, delete protection), company-profile PDF.
- [x] Enquiries: inbox, notes, triage, rate limiting, private attachments, notification adapter with retry (tested only against a local stand-in).
- [x] SEO infrastructure, indexing safeguards, structured data, redirects; consent-gated analytics integration point; i18n plan.
- [ ] **Owner:** apply migrations, bootstrap the first administrator, Supabase auth settings, SMTP, env vars (`docs/cms-setup.md`).
- [ ] **Owner:** approve content (see `docs/content-todo.md`), supply media (`docs/asset-handoff.md`), provide the old-site URL export (`docs/url-migration.md`), decide retention (`docs/privacy-retention.md`).
- [ ] Verify against the real Supabase project and a real email provider (stand-ins only so far).
- [ ] Larger uploads (signed direct-to-storage uploads; today limited to 4 MB by the hosting body cap) and video delivery service.
- [ ] Full Content-Security-Policy, MFA for CMS users, attachment malware scanning (`docs/security.md`).
- [ ] Per-locale content and language switching (`docs/i18n-plan.md`): only when Arabic content is ready.
- [ ] Accessibility audit with assistive technology; real-device performance review (see `docs/performance.md`).
- [ ] Remaining technology pages and case studies as content arrives (add them in the CMS: no code needed).

## PR #32 final QA erratum
- [x] Header Saved ideas button accessible name; Phase 6 and runners fail on failures; preflight section 7 null-safe; evidence gaps; corrected full run (61 of 61).
- [x] Independent review of the erratum; code merge (PR #32, `3e924af`, 24 December 2026).
- [x] `OWN-E05-7` Site approvals database update: completed by the owner on 24 December 2026, all seven hosted checks reported passing (S1 to S7, recorded in `docs/HANDOVER.md`). Owner-reported, not independently verified. No further SQL.
- [x] `OWN-E05-1` Homepage company figures: completed by the owner on 24 December 2026 (owner-reported): all four saved figures approved individually in the production CMS, Site settings published, all four seen on the homepage, in this order: 300+ Projects Delivered; 15 Countries Served; 50 In-house Specialists; 100+ Technologies Developed. They are manually managed company figures, independent of uploaded project and profile counts.
- [x] `OWN-E05-8` (company figures part): approved and published, as above.
- [ ] `OWN-E05-8` (privacy and retention wording part): still open. Not approved; the owner approves the wording in Site settings (Legal), then an administrator presses Approve and publishes.
- [ ] `OWN-E05-2` Privacy notice and retention wording: still open (owner to supply and approve).
- [ ] `OWN-E05-3` Experience-centre enquiries: decision still open. They currently use the existing permanent storage type; no fourth type has been added.
- [ ] Minor CMS usability follow-up (not implemented; the workflow worked): when the saved and live versions matched, the figures panel said "The figures need no publishing" while all four figures were "Waiting for approval". Suggest an actionable message such as "Approve the figures you want to show, then publish Site settings."
- [ ] Hosted QA still open: real phones, Safari, Firefox, screen readers, full hosted audit. The browser console resource-load errors seen in the 24 December smoke run were seen from a restricted sandbox network and are not resolved or explained.
- [x] Code freeze reinstated on 24 December 2026 after Enhancement 05 (status, not a task). Any further change needs a new owner-authorised exception.

## Later
- [ ] Experience composer (3D) only after core launch.
