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
- [ ] Follow-up found in Phase 1 (not done): sharper UAE basemap and country-level pins for Qatar and Oman via `scripts/build-map.mjs`; card eyebrow shows "· 0" when a project has no Location or Year; a separate Solutions section for permanent installations (content).

## Future phases (backlog only: do not start without the owner's go-ahead)
**Boundary for every future phase (owner decision, 16 December 2026):** Marketing & Growth lives in Enginious OS. The website CMS keeps publishing, technical SEO, GEO, AEO, content health and future integration support. Do not build a duplicate marketing management system inside the website CMS.
### Phase 2: CMS workflow and media controls
- [x] Bulk reviewed-import publish runs the same publish check as single publish, in the server action (correction pass; no migration).
- [x] Technology publication is validated against the published category list, with settings-read errors refused explicitly (correction pass).
- [x] Back/Forward between two anchors of one page keeps the browser's restored position (correction pass).
- [ ] Database backstop for the publish rules: repeat the category check inside `cms_publish` and `cms_publish_reviewed_import` (needs a migration, written and reviewed but applied only with owner approval). Until then the rule holds only through the admin screens.
- [ ] Check Back/Forward between anchors on real Safari and Firefox (only emulated Chromium was run).
- [x] Final QA: card cover works without a video (pipeline fix, no content change); European branch office marker at Poznań.
- [ ] **Relationship integrity (diagnosed in the final QA pass; nothing on the hosted CMS was changed).**
  - Findings (from the code and the dashboard counts; the hosted database was not read from the build session):
    - Every relationship field (`refs`: client → projects, technology → projects, project → technologies, region → projects and solutions, and others) stores the target's **slug as text**. Nothing rewrites those when a slug changes.
    - The starter clients (35) and technologies (20) carry the original short project slugs (`f1-etihad`, ...), and the import copies them into drafts unchanged. The hosted projects now have longer addresses (for example `f1-f1-etihad-airways-abu-dhabi-grand-prix-2025`), so those links no longer match: 34 of 35 clients and all 20 starter technologies is the count that pattern predicts. This is a slug change combined with the starter import, not evidence of deleted records.
    - A rename leaves a redirect only when the project was already published, and only client links consult redirects on the public site. Technology, project and region links do not, and the dashboard check ignores redirects completely, so it reports a link as broken even where the public client link still works.
    - "Technologies without a valid category" counts any category note on the **working copy**: no category chosen, a category that is not published, a category that exists only in a Site settings draft, or one being removed in a draft. The Phase 1 audit recorded 23 technology working copies with Category "Not set", which matches the 24 now reported. The dashboard does not say whether the live version has the same problem.
    - Not determined: whether any link points at a deleted record, and why those working copies have no category. Both need a read of the hosted `redirects`, `content_items` and `content_published` tables.
  - [ ] Read-only report first (no writes): for each stale link list record, field, stored slug, whether a redirect from that slug exists, and whether the record is live or draft. Same for categories: working copy and live version side by side.
  - [ ] Repair suggestions in the editor and dashboard: offer a target only from exact evidence (a redirect from the stored slug; a previous slug recorded in the target's revision history). Title similarity is shown as a hint to the reviewer, never applied. Each suggestion is accepted or rejected by a person.
  - [ ] Stable references: store the target's item id with each link (keep the slug for display and old data), resolve by id first. Needs a migration and a backfill from the reviewed suggestions; write it, test on a copy, apply only with owner approval.
  - [ ] Until then: when a slug changes, list the records that still point at the old one and offer to update them in the same step; make technology, project and region links consult rename redirects the way client links do.
  - [ ] Safe bulk correction: a review screen with one row per proposed change (from, to, evidence), select and apply as draft changes, with an audit entry; publishing stays a separate step.
  - [ ] Dashboard: separate "live now" problems (visitors affected) from "draft only" problems, and split the category line by cause.
- [ ] Guard Back/Forward for unsaved edits; larger uploads (signed direct-to-storage); verified-thumbnail check for external video covers.
### Phase 3: approved content
- [ ] Owner-approved copy, client relationships and attributions, project media, leadership messages (`docs/content-todo.md`).
### Phase 4: visual storytelling and global presence
### Phase 5: Inside the Build, experience finder and brief configurator
### Phase 6: regional SEO, launch, and separately approved Arabic / RTL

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

## Later
- [ ] Experience composer (3D) only after core launch.
