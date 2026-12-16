# Site map for engineers (where things live)

An engineering navigation index: route or feature, where it starts, what it leans on, where its content comes from and the quickest relevant check. It is **not** `sitemap.xml` and not a public page. Paths are under `src/` unless they start with `scripts/`, `supabase/` or `docs/`.

**Verified against:** `main` at `03a8af6` plus the Phase 1 repair branch, 15 December 2026. To see when this file last changed: `git log -1 --format='%h %ad' -- docs/SITE-MAP.md`. Rows marked *(unverified)* were not opened in the last pass.

**Content pipeline (every public page):** `lib/cms/schema.ts` (types, fields, validation) → `lib/content/seed.ts` (starter content) → `lib/content/load.ts` `getContent()` (published rows, media, `/work/*` redirects; cache tag `content`) → `lib/content/assemble.ts` (mapping, safety re-checks) → `lib/content/lean.ts` → `components/SiteShell.tsx` → `components/ContentProvider.tsx` (`useContent()` in client components). A type is **starter** until an administrator adopts it; then the CMS is authoritative. More: `docs/architecture.md`, `docs/cms-setup.md`.

**Checks:** `npm run typecheck` · `npx eslint src` · `npm test` (unit, pure modules) · `bash scripts/test/e2e.sh <suite>` (local Postgres + stand-ins, one production build per suite; `REUSE_BUILD=1` after `rm -rf .next/cache/fetch-cache` to reuse a build). Suites live in `scripts/test/*-e2e.cjs`. Nothing in `scripts/test` may point at a real project.

## Public routes

| Route / feature | Entry file | Important component / helper | Content: CMS type.fields → fallback | Targeted check |
|---|---|---|---|---|
| Shell, header, footer, anchors | `app/(site)/layout.tsx`, `components/SiteShell.tsx` | `SiteHeader`, `SiteFooter`, `BriefProvider`, `ConsentGate`, **`AnchorSettle`** (re-aligns `#hash` targets while layout settles; stops on visitor input; never on Back/Forward, including between two anchors of one page) · `globals.css` `scroll-padding-top` | `setting.site` → `content/site.ts` | `site-fixes-e2e` (P1-01 block) |
| `/` home | `app/(site)/page.tsx`, `home.css` | sections below; `content-visibility` + `contain-intrinsic-size` estimates per section in `home.css` | see rows below | `site-fixes-e2e`, `public-e2e` |
| `/#capabilities` | `page.tsx` | `home/PortalCard.tsx`; links resolve to existing `/solutions#<slug>` (`solutionHref` in `page.tsx`) | `solution` slugs; image slots `setting.slot_cap_*` | `site-fixes-e2e` (P1-01) |
| `/#engineering` | `page.tsx` | `home/TowerSection.tsx` | built in | *(unverified)* |
| `/#technology` (home showroom) | `page.tsx` | `home/ShowroomTeaser.tsx`, `lib/useStageSteer.ts` | `technology` (★ featured, order, `showcase_*`) → built-in six | `showroom-lifecycle-e2e`, `showroom-visual-e2e` |
| `/#projects` | `page.tsx` | `home/EvidenceFilm`, `FilmFacade`, reel in `page.tsx` | `project` (featured first), `setting.film_youtube_id` | `public-e2e` |
| `/#clients` | `page.tsx` | `home/ClientsField.tsx`; links resolved in `lib/content/links.ts` (published slug or CMS redirect only) | `client.projects`, `relationship`, `attribution`, `logo` → `content/clients.ts` | `site-fixes-e2e` (P1-04), `lib/review.test.ts` |
| Testimonials (home) | `page.tsx` | `home/Testimonials.tsx` | `testimonial` (published, permission confirmed); samples only on previews | *(unverified)* |
| `/#people`, `/company/team` | `page.tsx`, `app/(site)/company/team/page.tsx` | `home/TeamGallery.tsx`, `home/people.css` | `person` → `content/team.ts`, `content/leaders.ts` | `public-e2e` |
| `/#global` map | `page.tsx` | `components/PlacesMap.tsx`; `content/mapView.ts` (selection, zoom, layers), `content/mapMatch.ts` (Location → place, country-level evidence), `content/mapProject.ts`, generated `content/map.ts` + `public/art/map-land.svg` (`scripts/build-map.mjs`); offices in `content/places.ts`: Dubai (Global Headquarters), Riyadh (Saudi Arabia Branch), Poznań (European Branch, place id `poland`) | `project.location`, `setting.map_places` → `content/places.ts` | `lib/mapMatch.test.ts`, `lib/map.test.ts`, `site-fixes-e2e` (P1-02) |
| `/work` | `app/(site)/work/page.tsx` | `components/WorkBrowser.tsx`; `lib/listing.ts` (`sectorKey`, `sectorOptions`, `coverFor`); `video/CardMedia.tsx`, `video/PreviewProvider.tsx` | `project` (sector, region, media, video_*) → `content/projects.ts` | `lib/review.test.ts`, `site-fixes-e2e` (P1-03, P1-05) |
| `/work/[slug]` | `app/(site)/work/[slug]/page.tsx` | `video/VideoPlayer.tsx`, `Photo`, `Markdown` | `project` | `site-fixes-e2e`, `media-e2e` |
| `/technologies` | `app/(site)/technologies/page.tsx` | `components/Showroom.tsx` (stage + "Filter the list"; only non-empty categories), `TechForm`, `AddToBrief` | `technology`, `setting.technology_categories` → `content/technologies.ts` | `site-fixes-e2e` (section 0–2), `showroom-*-e2e` |
| `/technologies/[slug]` | `app/(site)/technologies/[slug]/page.tsx` | `TriHelixDemo`, `VideoPlayer` | `technology` | `site-fixes-e2e` |
| `/solutions` (anchors = solution slugs) | `app/(site)/solutions/page.tsx` | `Markdown` | `solution` → `SERVICES` in `content/site.ts` | `site-fixes-e2e` (P1-01) |
| `/company` | `app/(site)/company/page.tsx` | *(unverified)* | `company_section` → `seed.ts` | `public-e2e` |
| `/uae`, `/saudi-arabia`, `/europe` | `app/(site)/<region>/page.tsx` | `components/RegionPage.tsx`, `RegionProjects.tsx`, `regions.css` | `region.*` → `REGIONS` in `content/site.ts` | `regions-e2e`, `video-region-e2e` |
| `/contact` (brief, enquiry) | `app/(site)/contact/page.tsx` | `components/EnquiryForm.tsx` (office = `?region=` in the address, single source), `BriefProvider`, `BriefMenu` | `region` contact fields, `faq`, `setting.slot_contact_scene` | `regions-e2e` (P1-07), `enquiry-e2e` |
| `/insights`, `/insights/[slug]` | `app/(site)/insights/**` | `Markdown` | `article` (empty until published) | `public-e2e` |
| `/careers`, `/careers/[slug]` | `app/(site)/careers/**` | — | `role` (empty until published) | `public-e2e` |
| `/privacy` | `app/(site)/privacy/page.tsx` | — | `setting.privacy_status` | *(unverified)* |
| `/setup-check` | `app/(site)/setup-check/page.tsx` | environment self-check | — | `docs/environment.md` |
| 404 / errors | `app/not-found.tsx`, `app/error.tsx`, `app/global-error.tsx` | `SiteShell` | — | `public-e2e` |

## Cross-cutting

| Feature | Entry file | Important helper | Notes | Targeted check |
|---|---|---|---|---|
| Media (public) | `components/Photo.tsx` | `lib/media.ts`, `content/images.ts`; `data-media` hand-over (pending/loaded/failed) | public bucket derivatives only; private media never reaches `images` (`assemble.ts`) | `media-e2e` |
| Card cover decision | `lib/listing.ts` `coverFor`; `lib/video.ts` `coverIdOf` (reads the field), `cardCover` (public card) | used by `video/CardMedia.tsx` (`cover` prop, independent of `video`) and `lib/cms/review.ts` | field `video_poster` ("Card cover / Video poster") → `cover` on Project/Technology via `lib/content/assemble.ts` and `lean.ts`. Order: chosen public cover → first public media image → YouTube/Drive thumbnail → branded text panel (`.vc-fb` in `video/video.css`). Private media never qualifies. | `lib/content/assemble.test.ts` (full pipeline), `lib/review.test.ts`, `site-fixes-e2e` |
| Video | `lib/video.ts`, `components/video/*` | `lib/youtubeApi.ts` | one preview player per listing; `docs/video.md` | `lib/video.test.ts`, `video-region-e2e` |
| Enquiries API | `app/api/enquiries/route.ts`, `.../attachments/route.ts` | `lib/enquiry.ts`, `lib/rate-limit.ts`, `lib/enquiry-notify.ts`, `lib/notify/` | `docs/privacy-retention.md`, `docs/security.md` | `lib/enquiry.test.ts`, `enquiry-e2e` |
| SEO | `lib/seo/{indexing,metadata,jsonld}.ts`, `app/sitemap.ts`, `app/robots.ts`, `next.config.ts` | `buildMetadata` | noindex unless `ALLOW_INDEXING=true`; `LAUNCH.md` | `scripts/test/indexing-check.sh` |
| Redirects | `proxy.ts` | `lib/redirect-map.ts` | table `redirects`; renamed published slugs redirect automatically | `admin-e2e` |
| Consent / analytics | `components/ConsentGate.tsx` | `lib/consent.ts` | `docs/analytics.md` | `lib/consent.test.ts` |

## Admin (CMS) — all under `app/(admin)/admin/`

| Feature | Entry file | Important component / helper | Notes | Targeted check |
|---|---|---|---|---|
| Auth | `(public)/login`, `forgot-password`, `set-password`, `auth/callback`, `auth/confirm`; `proxy.ts` | `lib/cms/auth.ts`, `lib/supabase/server.ts`, `actions/auth.ts` | invite-only; roles administrator / editor | `auth-e2e` |
| Dashboard | `(app)/page.tsx` | `lib/cms/items.ts` `missingContent()` (missing content **and** review lists with record links) | media states, stale links, categories, title/Year | `site-fixes-e2e` (P1-05) |
| Lists | `(app)/content/[type]/page.tsx` | `components/admin/ListTools.tsx`, `RowActions.tsx`, `NewItemForm.tsx` | import + reviewed publish per type | `admin-e2e`, `cms-fixes-e2e` |
| Editor | `(app)/content/[type]/[id]/page.tsx` | `components/admin/ContentEditor.tsx`, `fields/Fields.tsx`, `ShowroomPreview.tsx`; **`lib/cms/review.ts`** (live review notes; `block` notes stop publishing) | builds `ReviewContext` (links, sectors, draft categories for guidance, **published categories** for what can go live, map places, public images) | `lib/review.test.ts`, `site-fixes-e2e` |
| Publish check | `lib/cms/publish-check.ts` | `liveTechCategories` (published list with the public fallback rule, refuses when unreadable), `publishErrors`; used by `actions/content.ts` `publishItem` and `actions/import.ts` `publishReviewedImport` | `content_published` setting `site`, `cms_type_initialised()` · `content/technologies.ts` `effectiveTechCategories` (shared with `lib/content/assemble.ts`) | `lib/review.test.ts`, `site-fixes-e2e` "PUBLISH RULES" |
| Draft preview | `(app)/content/[type]/[id]/preview/page.tsx` | *(unverified)* | staff only | `admin-e2e` |
| Actions | `actions/content.ts` (create, saveDraft, publish, unpublish, archive, delete, order, featured), `import.ts`, `media.ts`, `enquiries.ts`, `redirects.ts`, `users.ts` | `lib/cms/schema.ts` `cleanData` / `validateForPublish`, `lib/cms/result.ts` | act as the signed-in user (RLS) | `admin-e2e`, `scripts/test/rls.sh` |
| Publish → cache | `actions/content.ts` `refreshPublic()` | `updateTag("content")` + `revalidatePath("/", "layout")`; reader `lib/content/load.ts` (5 min fallback) | DB functions `cms_publish`, `cms_unpublish`, `cms_publish_reviewed_import` in `supabase/migrations/` | `admin-e2e` |
| Media library | `(app)/media/**`, `app/api/admin/media/route.ts` | `lib/cms/media-process.ts` (sharp), `lib/upload.ts`, `components/admin/MediaUploader.tsx`, `MediaEditor.tsx` | 4 MB upload cap; private originals | `media-e2e`, `lib/upload.test.ts` |
| Enquiry inbox | `(app)/enquiries/**` | `components/admin/EnquiryPanel.tsx`, `PurgeTool.tsx` | personal data: never copy into docs | `enquiry-e2e` |
| Redirects, users, audit | `(app)/redirects`, `(app)/users`, `(app)/audit` | `RedirectsPanel.tsx`, `UsersPanel.tsx` | administrators only | `admin-e2e` |
| Database | `supabase/migrations/*.sql`, `supabase/tests/rls.test.sql` | `scripts/test/{pg-start,db-reset,rls}.sh`, `mock-supabase.cjs` | never run against the hosted project from a session | `npm run test:db` |
