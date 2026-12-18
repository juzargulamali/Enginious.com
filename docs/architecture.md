# Architecture

**Stack:** Next.js 16 (App Router, TypeScript, Tailwind 4) on Vercel; Supabase (dedicated project) for auth, content, media and enquiries. No 3D library: interactions use plain canvas 2D and CSS 3D transforms.

## Creative approach
- **Home**: a full-width showreel hero (`home/ShowreelHero.tsx`) followed by scenes joined by a travelling neon line (`components/neon/*`): capability portals, the rotating tower, the showroom teaser, project evidence, clients, people and the map. (The earlier "Living Canvas" point-field was removed in the homepage revisions and no longer exists.)
- **Digital showroom** (technologies): a perspective stage with abstract exhibit glyphs or transparent product images, a guided tour and a filterable list. Shortlisted technologies flow into the enquiry as a **project brief** (stored only in the visitor's browser).
- **Team gallery**: one CSS 3D portrait carousel (drag/swipe, arrows, keyboard, department filters). There is no second "everyone" list beneath it.
- Readable content is always in the HTML; the visuals are enhancements with 2D fallbacks.

## Why no WebGL yet
Canvas 2D + CSS 3D give the depth and interaction in the brief at a fraction of the weight, with no extra dependency. Revisit (React Three Fiber) only if a real 3D model viewer or the later experience-composer needs it.

## Data flow (Milestone 2)

```
Editors -> /admin (Next.js pages + Server Actions, acting AS the signed-in user)
            |  RLS + SECURITY DEFINER functions (cms_publish, cms_unpublish, ...)
            v
Supabase Postgres:  content_items (drafts, staff only)  --publish-->  content_published (public read, "_" fields stripped)
                    content_revisions (history)   redirects   media_assets   enquiries (+notes, attachments)   cms_roles   cms_audit
Supabase Storage:   media (public derivatives)  documents (public PDFs)  private (originals)  enquiry-attachments (private)

Public site (Next.js, ISR): getContent() reads content_published + media_assets with the anon key, cached under the tag "content".
   - Publishing/unpublishing/archiving/media changes call updateTag("content") + revalidatePath("/", "layout"): pages update immediately.
   - For each content type the CMS has not been initialised for, the built-in starter content (src/content/*.ts via lib/content/seed.ts)
     is served, so nothing breaks before import. Once a type is in the CMS, the CMS is authoritative (unpublishing never resurrects starter content).
   - Server components call getContent(); client components read a lean slice through ContentProvider (src/components/ContentProvider.tsx).
```

**Content model.** One generic engine, 13 types defined in `src/lib/cms/schema.ts` (field definitions drive the editor form, format validation, publish-time validation and the public mapping in `src/lib/content/assemble.ts`). Keys starting `_` are internal (approval flags, notes) and are removed from the public snapshot by the database. Publishing is validated twice: field-level messages in the app, a backstop in `cms_validate_publish` (testimonials need permission and cannot be samples; direct/agency clients need approval and wording; outcomes and specifications must be verified/confirmed).

**Auth.** Supabase Auth cookies via `@supabase/ssr`; `src/proxy.ts` refreshes the session and gates `/admin`; `src/lib/cms/auth.ts` re-checks the role everywhere. Roles in `public.cms_roles` (administrator / editor), invite-only.

**Media.** `/api/admin/media` validates by signature, re-encodes with sharp to 480/960/1600 px WebP, stores derivatives in a public bucket under random paths and the original in a private bucket. `Photo` renders `srcset` from the library or the built-in registry and labels concept/stock/preview images.

**Enquiries.** `POST /api/enquiries` validates, rate-limits (database-backed), stores (service role), then notifies staff after the response (`after()`); notification outcome is recorded and retryable. Attachments are a second request (`/api/enquiries/attachments`) to a private bucket.

**Redirects, trailing slashes and the company profile PDF (final pre-launch pass).** `next.config.ts` sets `skipTrailingSlashRedirect`; `src/proxy.ts` looks up the CMS rule for an address in either form (`lib/redirect-resolve.ts`: chains resolved in memory, loops ignored, one redirect per request) and only then removes a trailing slash with a single 308, so an old address typed with a slash is ONE hop. `/admin`, `/api` and `/_next` never reach the rule lookup; file-like addresses are skipped. **Query strings are merged, never replaced** (`mergeQueries`, `withIncomingQuery`): destination parameters first, then those of rules passed on the way, then the visitor's own (campaign tags such as `utm_*`); the destination wins a clash, repeated values and the original encoding are kept (segments are copied as written, so nothing is encoded twice), the destination's fragment is kept, and an external destination never receives the visitor's parameters. **Outage behaviour:** the rule table is cached per server instance; when a refresh fails (database unreachable or an error answer) the previous rules are KEPT, so a visitor with an old link is still served, and a rule removed while the database is unreachable keeps answering until the next successful refresh (the refresh interval is 60 s in production). A fresh instance that starts while the database is unreachable has no rules: pages and slash handling work, an unknown legacy address is an honest 404, and the rules arrive by themselves on the first refresh after recovery (`scripts/test/redirect-outage.cjs`). The company profile is not a redirect: `app/company-profile.pdf/route.ts` and the one historical WordPress address `app/wp-content/uploads/2023/12/Company-profile_web.pdf/route.ts` call `lib/company-profile.ts`, which reads the PUBLISHED Site settings record and its public, published document through the anonymous (row-level-security) client and streams it (200, 206, 304, 416; plain-text 404 when none is published; 503 with `Retry-After` when the CMS or storage cannot be read). Responsive rules: a single-column grid track is `minmax(0, 1fr)`, a flex or grid child that holds text may shrink (`min-width: 0`), and the shared `.btn` rule carries no layout beyond `max-width` and `overflow-wrap`.

**SEO.** `lib/seo/indexing.ts` is the single indexing decision (previews never indexable; needs a real https public origin). `buildMetadata()` merges page fields, CMS page settings and defaults; sitemap and robots follow the same rule; JSON-LD uses verified facts only; redirects live in a validated table applied by the proxy.

**Tests.** `docs/test-report.md`. Local stand-ins for Supabase live in `scripts/test/` (never used against a real project).

**Where each route and feature lives:** `docs/SITE-MAP.md`. Shared rules used by both the public listings and the CMS are pure modules: `src/lib/listing.ts` (sector key, card cover, title/Year), `src/lib/cms/review.ts` (review notes), `src/lib/content/links.ts` (client links), `src/content/mapView.ts` and `mapMatch.ts` (map).

## System boundary: website CMS and Enginious OS (decided 16 December 2026)
Marketing & Growth will live in Enginious OS. The website CMS is responsible for publishing, technical SEO, GEO (generative engine optimisation), AEO (answer engine optimisation), content health, and support for future integrations with other systems. A marketing management system must not be duplicated inside the website CMS; features that belong to marketing management are built in Enginious OS and connected through an integration point when needed.

## Relationships between records (Phase 2)
A link field (`ref` / `refs` in `lib/cms/schema.ts`) stores the target's slug, as before. Each record also carries `ref_ids`: `{ fieldKey: { storedSlug: targetItemId } }`, written when a draft is saved (`bindRefIds`) and, once the migration is applied, by the database for existing rows (`cms_bind_refs`). One resolver (`lib/cms/refs.ts` `publicResolver`) serves every public list: bound id first; without an id, exact published slug; then the rename redirects (chains up to eight steps; loops, conflicts and targets outside the type are rejected). A bound id never falls back to the record that holds the slug today, and an unpublished, archived or deleted target is simply left out, so no unpublished data reaches a public page. The same module produces the audit (`auditRefs`: valid, redirect, outdated, unpublished, archived, missing, ambiguous, unverified) and applies reviewed repairs (`applyRepairs`). Order within a field is the stored order. Revisions and imports keep working because the slug text is still there.

**Who decides a link's identity.** Never the slug alone. (1) A link that already has an identity keeps it, even when that record is gone, until an editor removes the link or picks another record. (2) A link picked in the editor carries the id of the record that was picked. (3) A slug-only link (old data, imports) is given the identity of the slug's current holder only when no other record has ever held that slug and no redirect starts at its address; otherwise it stays text and is reported as ambiguous. The save action, the SQL backfill, the publish safeguard and the audit all use this one rule (`slugStanding` / `cms_bind_refs`). Publishing treats a link as "already live" only when text and identity are both unchanged. Slug history comes from `content_slug_history` (kept after a record is deleted) or, before the migration, from version history plus recorded deletions (`lib/cms/slug-evidence.ts`).

Content Health (`lib/cms/health.ts`, `health-load.ts`) is computed on request from paged reads of `content_items`, `content_published`, `media_assets`, `redirects` and slug history. Each source reports whether it was read completely; an incomplete source yields "Unable to verify", never "Healthy".

Database backstop (`supabase/migrations/20261217000000_relationships_publish_guards.sql`, applied only with owner approval): `content_slug_history`, `cms_publish_guard` inside `cms_publish` and the reviewed import (serialised with an advisory transaction lock), and the id backfill. The application behaves correctly without it; with it, the rules also hold for direct database calls and concurrent publishes.

## Phase 3: content model, relationship ownership and recommendations
All Phase 3 content is optional fields in the existing draft/published JSON (`lib/cms/schema.ts`); nothing needs a migration to work. Internal fields are top-level keys starting with `_` and never reach `content_published`.

| Relationship | Edited on (authoritative) | Derived on |
|---|---|---|
| Project ↔ Technology | `project.technologies` | technology page "See it in action" (`projectsForTechnology`; `technology.projects` only adds extras) |
| Project ↔ Client | `client.projects` | project page credit, client showcase |
| Project ↔ Region | `project.region` (where it was delivered) and `location` | Work filters, regional pages; `region.projects` is an editorial "featured" pick |
| Project ↔ Testimonial | `testimonial.project` | case study (`testimonialForProject`) |
| Technology ↔ Solution | `solution.technologies` (picks) + `technology.event_types` | Solutions offering (`technologiesForSolution`) |
| Project ↔ Solution | `solution.projects` (picks) + `project.project_type` | Solutions offering (`projectsForSolution`) |
| FAQ ↔ Solution / Technology / Region | `faq.solutions`, `faq.technologies`, `faq.regions` | those pages (`faqsFor`), with FAQ structured data where the questions are visible |
| Technology ↔ Technology, Project ↔ Project | optional picks `related` | filled up by scoring (`relatedTechnologies`, `similarProjects`) |

Link fields use the Phase 2 identity system (`ref_ids`); the database list `cms_ref_fields()` is brought in line by the optional migration `20261218000000_phase3_link_fields.sql` and checked against the schema by `lib/cms/refs-sql.test.ts`. Recommendations (`lib/content/related.ts`) are pure, deterministic functions over **published** content: editor picks first, then a score (projects: shared technology 3, industry 2, type 2, region +1 only alongside another match; technologies: shared tag 2, category 1), ties by title; never the record itself, never twice.

**Categories and tags.** One category per technology (`setting.technology_categories`), any number of tags (`setting.technology_tags`: label, stable key, retired). Records store keys, so a rename never breaks a link. The public site uses the **published** Site settings; the CMS shows the working list and marks what is not public yet.

**Correction pass (December 2026).** Three small pure modules own the new rules, so the public site, the CMS and the tests agree:
- `lib/cms/dictionary.ts`: integrity of the two managed lists in Site settings (`technology_tags`, `industries`) and industry matching (key, name or listed spelling). Projects keep `sector` as free text; `assemble.ts` shows the list's name when the text matches.
- `src/content/countries.ts`: country ids, names, aliases; `projectCountries` (structured field first, then an unambiguous Location), `inRegion` (the Region field, or country `ae` / `sa` for the UAE and Saudi Arabia pages and filters).
- `lib/enquiry.ts` `referencePath` / `parseReferencePath`: the reference project of an enquiry, kept in the existing `source_path` column.

Publishing rules live in `validateForPublish` (`schema.ts`), which every publishing path calls; database functions do not repeat them (see `docs/HANDOVER.md`, known limitations).

## Phase 4: visual layer, demonstrations and media fallback rules
Status: on `main` since `782bc6f` (16 December 2026). The rules in this section and in "Phase 4 correction pass: rules added" below are current architecture, not proposals.
No new dependency. Everything is CSS (transforms and opacity), inline SVG, pointer events and the Web Animations API. Evaluated and not installed: Motion and GSAP (the motion here is small state changes that CSS already does), Embla and Swiper (the existing showroom and reel already scroll natively), React Three Fiber / Three (no page needs real 3D; the demonstrations use CSS 3D on a handful of elements), MapLibre and D3-geo at run time (the map is a pre-built SVG; `d3-geo` stays a build-time tool), `react-zoom-pan-pinch` (the map has four fixed views). `yet-another-react-lightbox` stays the only gallery library.

**One picture rule for a technology** (`lib/demos.ts` `techVisual`, rendered by `components/TechPicture.tsx`): Card cover → first public Media photograph → Showroom cut-out (shown as a product on a stage) → the technology's own line drawing, tagged "Illustration". The CMS field *Card picture presentation* can force photograph or product framing. A drawing is never presented as the real product, and a picture that fails to load falls back to the drawing. Projects: Card cover → first public photograph → video thumbnail → branded panel (unchanged, `lib/listing.ts` `coverFor`); the case-study opening uses the cover or first gallery photograph and is a plain title without one.

**Demonstrations** (`lib/demos.ts`, `components/demos/`): `DEMOS` is the registry (key, CMS label, the technology slugs it shows on automatically, hint text). `demoFor(technology)` decides: *Hide the interactive demonstration* wins; a chosen *Interactive demonstration* type wins next (an unknown key shows nothing); otherwise the automatic match by slug. `DemoFrame` loads the component only when the frame approaches the viewport, tells it when it is on screen (`active`) and whether reduced motion or data saving is on (`reduced`), offers Reset, and prints that the demonstration is conceptual and not to scale. Demonstrations use `touch-action: pan-y`, so a vertical swipe still scrolls the page. They state no dimensions, ranges or capabilities.

**Adding a demonstration:** (1) add an entry to `DEMOS` in `lib/demos.ts`; (2) add `components/demos/<Name>.tsx` taking `DemoProps` (`images`, `reduced`, `active`): transform/opacity only, keyboard operable, a static state when `reduced`, nothing running when `active` is false; (3) register its loader in `LOADERS` in `DemoFrame.tsx`; (4) add styles to `demos.css`; (5) extend `lib/demos.test.ts` and `scripts/test/phase4-e2e.cjs`. The CMS selector, the technology page and the tests read the registry, so nothing else changes.

**Visual brief:** still `BriefProvider` (local storage, twelve technologies) and the server validation from Phase 3. `lib/briefRef.ts` keeps the reference project's identity for the session so the header panel and the Contact form show the same thing; removing it in either place removes it in both.

### Phase 4 correction pass: rules added
- **Enquiry contents are computed once.** `enquiryScope(own, projectTechnologies, leftOut)` returns the personal selection, the project's remaining suggestions, the chosen ones and the deduplicated total; every surface renders from it. The server still validates and resolves the reference project and its technologies itself; nothing the browser sends about them is trusted (the sourcePath protections are unchanged).
- **Browser storage for an enquiry in progress:** `localStorage` holds the personal selection; `sessionStorage` holds the reference project and the left-out list (keyed by the project's stable id). A successful send removes all three; the chosen office is separate and survives.
- **Map.** Three kinds of place, never merged: an office; a delivery location with individually published projects; a delivery location known only from confirmed company material. A place with no published project links to the Work page rather than implying a project. Label sides and visibility are computed from the frame size; counters are computed from the places inside the visible view. Regional coastline layers are static SVG files loaded on first use; there is still no map engine.
- **Pictures.** A technology picture is one of: photograph (fills the stage), product (transparent or product-style, shown whole on the stage), portrait (narrow file, shown whole and centred), or a drawing (own drawing, else by name keywords, else by category, else the brand mark), always labelled "Illustration".
- **Modal surfaces** use `<dialog>.showModal()`.
- **Layout stability.** Content that changes by itself (scroll-driven stages, rotating items) must occupy a constant box.

## Phase 5: Inside the Build, Experience Finder, project brief and enquiry storage
Status: merged to `main` as `2b3df5b` (PR #15, 17 December 2026); the database migration is applied to the hosted database (owner-reported, not independently verified). No new dependency.

**Publication gates (one rule each, computed on the server from published content only).**
- *Experience Finder* (`lib/finder.ts` `finderReadiness`, read through `lib/finder-public.ts`): the page `/experience-finder` and every link to it exist only when the `finder` record is published, its box "Show the Experience Finder" is ticked, each of the three questions has at least two visible real answers, and at least five published technologies carry suitability (`FINDER_MIN_TECH`). Otherwise the route answers 404 and no link is rendered.
- *Inside the Build* (`lib/content/assemble.ts`, `build.live`): `/inside-the-build` and its links exist only when Site settings is published with "Show Inside the Build" ticked and at least two published, not hidden stages have a summary.
- The project brief `/project-brief` is always available; it uses the published Finder's answers when there is one and the built-in list otherwise.

**Recommendation rules (`lib/finder.ts` `recommend`, pure and unit-tested; no AI service, no external call).** Input: the Finder configuration, the published catalogue with each technology's recorded suitability, and the visitor's answers. For every technology, in catalogue order:
1. *Left out, with a stated reason,* only by an explicit record: "Never recommend in the Experience Finder" (silently); recorded as incompatible with a technology already in the brief (either record may say so); recorded space sizes that do not include the size chosen; custom dimensions smaller than a **confirmed** minimum space (a footprint may be turned). Nothing else ever excludes.
2. *Reasons.* **Confirmed** (3 points): the technology's own record marks it for the chosen project kind, objective, experience preference or space size, or its confirmed minimum fits the given dimensions. **Related** (1 point): it only shares what the chosen answer is mapped to in the Finder record (a "Suitable for" project type, a category or a tag). Location adds a reason only where the record's "Available in" confirms the market, and only beside another reason; a curated combination with a technology in the brief likewise.
3. *Unknown is never a match.* Where a record says nothing about a question the result lists "not recorded"; a technology with no reason at all is not shown.
4. Result state: `matches` (at least one confirmed result), `related` (only related results, shown with a plain note), `none` (an honest alternative route: change answers, browse, describe the project), `unanswered`. Ordering is by points, ties by catalogue order, so results never reshuffle between visits. One entry per technology. Curated combinations ("Works well with") are shown from both sides and never when the same pair is also marked incompatible.
5. Nothing is added to the brief by the Finder: adding is the same explicit `AddToBrief` control as everywhere else.

**Corrected matching rules (final correction pass; do not reintroduce the two defects).**
- *One eligibility decision per technology, made before and apart from scoring* (`hard()` inside `recommend`): hidden, clash with anything in the brief (read from both records), recorded sizes that exclude the chosen size, dimensions that are `incompatible`. Results, `pairsWith` and the curated-combination reason all read it through `eligible()`. Defect that this replaces: `pairsWith` checked only "exists, visible, not directly incompatible", so a partner excluded by the visitor's space still appeared under "Works well with". Never compute a positive mention from catalogue data without `eligible()`.
- *The brief is never changed by the engine.* A chosen technology that breaks a hard rule goes to `conflicts` (explained to the visitor), not to `excluded`, and is not used as a reason for its partners.
- *Space is three outcomes* (`assessSpace`): `fit` only when the record states width, depth and height and the visitor gave all three and they are met (footprint may turn; height is independent); `incompatible` only when a given figure makes it impossible in every orientation (height below minimum; both floor sides given and not fitting either way; one floor side shorter than the shorter required side; with a single recorded floor side, both given sides shorter than it); otherwise `incomplete`, which carries what is satisfied, what the visitor has not given (`needVisitor`) and what the record does not state (`needRecord`). Only `fit` adds a reason and points. Defect that this replaces: any one overlapping dimension earned "Fits the dimensions you gave", and a single floor side was compared without rotation. Never add a boolean "comparable" shortcut.
- *A chosen size (small, medium, large) is an approximate area*: compared with `fit_spaces` only; where a confirmed minimum exists the result carries `space.state = "info"` with the minimum to check. The range texts on the Finder record (`space_small`, `space_medium`, `space_large`, `space_note`) are editorial and never read by a rule.
- *Dimensions typed and no confirmed minimum on the record* (sign-off pass): `space = { state: "confirm", minimum: "" }` with the sentence that Enginious must confirm the installation requirements. Same grouping as an incomplete comparison; no score, no exclusion, no figure. The tier still comes from the other criteria alone.
- Wording comes from one place (`spaceNote`, `minimumText`) and never promises physical suitability.

**Where suitability lives.** On each technology (group "Experience finder": `fit_events`, `fit_objectives`, `fit_preferences`, `fit_spaces`, `min_width/depth/height` + `min_space_confirmed`, `pairs_with`, `avoid_with`, `finder_why`, `finder_hidden`). The answers and their mappings live in the single `finder` record (fixed slug `experience-finder`). `pairs_with`, `avoid_with` and the stage links are ordinary link fields (stable identities, relationship audit, publish guard); the database list `cms_ref_fields()` gains them in the Phase 5 migration (19 → 23).

**Data flow, visitor side.** Finder answers (keys only, nothing personal) are kept for the tab in `sessionStorage` (`enginious.finder.v1`, `lib/finderStore.ts`) and steps are in the address (`?step=`). The selection is the existing shared state (`useEnquiryScope`); the configurator (`components/finder/BriefConfigurator.tsx`) is a second view of the same enquiry, not a second shortlist, and sends through the same function as Contact (`lib/enquirySubmit.ts`). Everything typed on the brief page (venue, notes, contact details, files) is held in memory only. A stored enquiry clears the selection, the reference project, the left-out lists and the Finder answers; a failed send clears nothing; the office preference is kept.

**Enquiry storage (`lib/enquiry.ts`, `app/api/enquiries/route.ts`).**
- `settleSelection` keeps three outcomes apart: published (kept, confirmed); read but not published (recorded in `technologies_unmatched` / `reference_project_state = 'not_published'`, and reported to the visitor); catalogue unreadable (everything kept as sent, `catalogue_checked = false`, reference `unchecked`, no title claimed). `getContentChecked()` says whether the catalogue was really read; starter content is never used to judge a selection, and a failed read is evicted from the content cache at once.
- *Structured form* (`storage_version = 2`, after the migration): up to 40 technologies in `technologies`, the reference project in `reference_project_id/slug/title/state`, the configurator answers in `brief` (JSON, `v: 1`, each choice stored as key and label), and `source_path` holds a validated pathname only.
- *Earlier schema* (application deployed before the migration): the route detects the missing columns on its first insert (PostgREST `PGRST204` / `42703`), stores the earlier way (twelve in the column, the checked rest and the confirmed reference in `source_path`, the brief appended to the message as plain lines) and re-tests after ten minutes. Two cases cannot be stored faithfully there and are **refused with a retryable 503 `catalogue_unavailable`** instead of being stored with something missing: an unchecked selection, and a message that would overflow.
- *One reading for everything:* `readEnquiry(row)` returns the same view for the inbox, the staff email and any later integration, for both forms. Historical rows are never rewritten (no backfill); they are read the earlier way for good.
- Limits unchanged: 12 personal, 40 final; 41 is a validation error.

**Prepared for Enginious OS, nothing built:** the structured columns and the versioned `brief` JSON are the stable shape a future export would read; no CRM, pipeline, quotation or marketing function exists in the website.

**Inside the Build** (`app/(site)/inside-the-build`, `components/build/`): stages are `build_stage` records (ordered, hideable, individually published). A stage shows real media when it has any (gallery, before/after comparison with a native range input, a video) and otherwise one of seven line diagrams that is always labelled "Illustration". Facts are shown only when their "confirmed" box is ticked. CSS transitions and `IntersectionObserver` only.

## Integration boundary with Enginious OS (documented only; nothing is built)
The website stays the publishing system; Marketing & Growth (campaigns, leads pipeline, attribution reporting, social scheduling, competitor monitoring, ROI) lives in Enginious OS. Neither system reads the other's database.

- **Direction and transport.** Server to server only: the website calls an OS endpoint (or the OS pulls from a website endpoint) with a secret held in server environment variables. Nothing from the OS is called from the visitor's browser, and no OS credential is ever shipped to it. Deliveries are signed, retried and idempotent (the event id is the idempotency key).
- **Stable identifiers the website can hand over.** Content: `content_items.id` (UUID, never reused, survives slug changes), with `type`, current public path and `published_version`. Media: `media_assets.id`. Enquiries: the public enquiry reference shown to the visitor, plus the enquiry row id; region and office as the existing `region` key (`uae`, `ksa`, `europe`).
- **Attribution fields to carry with an enquiry (when the integration is built).** Landing path, referring host, `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, `utm_term`, an OS-issued campaign id if present in the address, the pages and brief items the visitor chose (content ids), consent state. Captured only with consent where consent is required, stored with the enquiry, never in public pages.
- **Events the website would emit.** `enquiry.created`, `enquiry.attachment_added`, `content.published`, `content.unpublished`, `content.slug_changed` (old and new path), `media.replaced`. The OS would send back at most a status for an enquiry reference; it does not write content.
- **Not in the website.** Campaign management, scoring, pipelines, dashboards, scheduling. If a view of marketing data is ever wanted inside the CMS, it is a link out to the OS.

## Internationalisation plan
English at unprefixed URLs today. Add `next-intl` with `localePrefix: "as-needed"` so English URLs never change; add `hreflang` and RTL (`dir`) for Arabic when reviewed translations exist. Content tables get a `locale` column / translation table.

## Indexing
Everything is `noindex` and `robots.txt` disallows all unless `ALLOW_INDEXING=true`. See `LAUNCH.md`.

## Client logo display (post-freeze Enhancement 01, 18 December 2026)
**Problem.** Logos were drawn in one fixed 110 x 30 px box with `object-fit: contain`, so proportion and transparent borders decided how small a logo looked.
**Model (no migration).** Optional `logo_display` inside the client record: `{ main, dark?, separate, bounds? }`. `main`/`dark` hold `size` (50 to 150, step 5), `format` (auto or portrait, square, landscape, wide), `h`/`v` alignment, `pad` (0 to 24 px), `bg` (auto, transparent, white, light, dark), `trim` (auto, on, off). `bounds` holds the server-measured visible area (fractions) per file, keyed by the file's storage path and original size. Defaults are never stored; an all-default record is removed. Draft, publish, version history and restore already carry it.
**Rules (`src/lib/client-logo.ts`, pure).** `classify(aspect)`: under 0.8 portrait, 0.8 to 1.25 square, up to 3.5 landscape, above wide. `resolveLogo` returns the shape, the artwork's aspect after an optional trim, the size (capped so the artwork stays inside the safe area; `limited` is reported) and the numbers the CSS uses (`--ar --k --bw --bh --x0 --y0 --pad`: numbers only, never CSS text). `parseLogoDisplay(raw, strict)` whitelists every value, clamps and rounds, drops unknown keys, validates bounds, and is the only reader (public mapping lenient, CMS save strict).
**Presentation (`ClientLogo.tsx`, `client-logo.css`).** One component and one stylesheet serve the homepage and the CMS preview. Container height is fixed per breakpoint (72, 68, 64 px); width comes from the shape; the artwork box is sized with container queries (`cqw`, `cqh`) so it can never leave its safe area; no `overflow: hidden` crops the selected scale. A unit test keeps the CSS constants equal to `GEOMETRY` and `FILL` in the TypeScript.
**Measurement (`lib/cms/logo-bounds.ts`, server only).** `sharp` reads a stored derivative (alpha above 2 counts as visible, widened by the larger of 0.4 % and 1 px). It runs in the editor (`measureLogo`, read-only, staff only) and on every client save (`remeasureDisplay`), never per visitor and never from browser-supplied numbers. A bounds record is used only when its key and original size match the current file. Trim is applied automatically only when the empty margin is at least 12 %.
**Uploads.** Logos accept 32 px minimum on the shorter side (photographs keep 200).
**Boundaries.** Testimonial and project-quote organisation logos (different data) are unchanged. Nothing here changes who may be shown: approvals and publish rules are unchanged.

## Code freeze (17 December 2026)
After PR #22 (`320b704`) the application is under a feature and code freeze. Only genuine defects, security issues, launch blockers found during hosted verification and separately approved enhancements may change `src/`. Hosted verification (the rehearsal, the real-device checks, the hosted enquiry test) is separate from engineering completion and is tracked in `LAUNCH.md` and the owner checklist.
