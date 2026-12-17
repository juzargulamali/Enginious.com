# Old-site address register (enginious.ae): PROVISIONAL, nothing activated

**Status, 17 December 2026.** The register holds a **provisional inventory**: the ten candidate addresses supplied by the owner, plus sixteen more that the old site's own sitemap lists. They are candidates: **not a complete export, not approved mappings, and not tested as redirects**. **No redirect has been created, loaded or enabled anywhere, on the old site or the new one, and DNS is untouched.**

**Source validation (done 17 December 2026, after the owner allowed the host for the build session):** one read-only request per address. All ten owner-supplied addresses answer 200 on `https://enginious.ae`. `https://www.enginious.ae` redirects each page to the bare host in one hop (301), so **the old site's primary host today is `enginious.ae`, not `www`**; the PDF answers 200 on both hosts. Plain `http://` could not be checked from the build session. The old site publishes `sitemap_index.xml` with three parts (pages, posts, categories) and 21 addresses in total; the four `/new/...` addresses are not in it. Raw results: `old-site-validation.log` and `old-sitemap-urls.txt` in the evidence pack.

## Provisional inventory A: the ten owner-supplied candidates
File: `docs/url-migration/enginious-ae-url-map.csv` (same rows, more columns).

| Old path | Candidate destination | Proposed disposition | Destination checked against local routes | Source validated | Approval |
|---|---|---|---|---|---|
| `/` | `/` | keep (same path; never redirect a path to itself) | route exists (home) | 200 on `enginious.ae`, 17 Dec 2026 | pending |
| `/contact-us/` | `/contact` | 301 proposed | route exists; intent matches | 200 on `enginious.ae`, 17 Dec 2026 | pending |
| `/new/contact/` | `/contact` | 301 proposed | route exists; intent matches | 200 on `enginious.ae`, 17 Dec 2026 | pending |
| `/projects/` | `/work` | 301 proposed | route exists; intent matches (listing) | 200 on `enginious.ae`, 17 Dec 2026 | pending |
| `/new/projects/` | `/work` | 301 proposed | route exists; intent matches (listing) | 200 on `enginious.ae`, 17 Dec 2026 | pending |
| `/about-us/` | `/company` | 301 proposed | route exists; intent matches | 200 on `enginious.ae`, 17 Dec 2026 | pending |
| `/new/about-us/` | `/company` | 301 proposed | route exists; intent matches | 200 on `enginious.ae`, 17 Dec 2026 | pending |
| `/services/` | `/solutions` | 301 proposed | route exists; intent to confirm by the owner (page content was not compared) | 200 on `enginious.ae`, 17 Dec 2026 | pending |
| `/new/technology/` | `/technologies` | 301 proposed | route exists; intent matches (catalogue) | 200 on `enginious.ae`, 17 Dec 2026 | pending |
| `/wp-content/uploads/2023/12/Company-profile_web.pdf` | `(none yet)` | review: preserve the download or obtain an approved replacement; never to home | no equivalent file in the new site | 200 on `enginious.ae`, 17 Dec 2026 | pending |

## Provisional inventory B: sixteen more addresses from the old sitemap (not on the owner's list; suggestions are unreviewed)
| Old path | Candidate destination | Suggested disposition | Destination check | Approval |
|---|---|---|---|---|
| `/contact/` | `/contact` | keep (same path apart from the slash; no rule needed, and a rule would redirect the path to itself) | route exists | pending |
| `/blog/` | `/insights` | 301 suggested, unreviewed | route exists; intent probably matches (articles) | pending |
| `/products/` | `/technologies` | 301 suggested, unreviewed | route exists; intent probably matches | pending |
| `/products/ar-vr-metaverse/` | `/technologies` | review: catalogue, or a category view if the owner confirms an equivalent category | catalogue exists; category match NOT checked | pending |
| `/products/audio-visual-tech/` | `/technologies` | review (as above) | catalogue exists; category match NOT checked | pending |
| `/products/holograms/` | `/technologies` | review (as above) | catalogue exists; category match NOT checked | pending |
| `/products/interactive-games/` | `/technologies` | review (as above) | catalogue exists; category match NOT checked | pending |
| `/products/interactives/` | `/technologies` | review (as above) | catalogue exists; category match NOT checked | pending |
| `/products/kinetic-art/` | `/technologies` | review (as above) | catalogue exists; category match NOT checked | pending |
| `/products/robotics/` | `/technologies` | review (as above) | catalogue exists; category match NOT checked | pending |
| `/revolutionising-the-future-of-payments-enginious-partners-with-j-p-morgan-at-iaa-mobility-2023/` | `(none yet)` | review: the same article under /insights if it is republished with approval, otherwise 410; never to home | equivalence with the new Insights articles was not checked | pending |
| `/the-future-of-events-virtual-reality-revolutionizing-the-event-experience/` | `(none yet)` | review (as above) | equivalence with the new Insights articles was not checked | pending |
| `/category/uncategorized/` | `(none)` | retire suggested (404 or 410); never to home | no equivalent | pending |
| `/home-cloned-2370/` | `(none)` | retire suggested (looks like a leftover copy of the home page); owner to confirm | no equivalent | pending |
| `/lorem-ipsum-dolor-sit-amet-2/` | `(none)` | retire suggested (placeholder text in the address); owner to confirm | no equivalent | pending |
| `/lorem-ipsum-dolor-sit-amet-3/` | `(none)` | retire suggested (placeholder text in the address); owner to confirm | no equivalent | pending |

These pages were not opened; only their presence in the old sitemap was read. Where a row says "review", no destination is proposed until the owner decides. "Pending" means not done. **No row is marked tested.**

## What was checked on paper and locally (fixtures only; not the old site, not hosted)
| Check | Result |
|---|---|
| Every destination is a real route of the new site | yes: `/`, `/contact`, `/work`, `/company`, `/solutions`, `/technologies` |
| Duplicate old paths | none (26 distinct paths). Several old paths share one destination, which is allowed |
| Loops | none: no destination is itself an old path in the register |
| Chains | none on paper: every destination is a final page, not another redirect. **But see the slash row: a local fixture test found a two-hop chain for the trailing-slash form.** |
| Self-redirect | `/` and the old `/contact/` are "keep": the path is the same on the new site, so no rule is written (a rule would redirect the path to itself) |
| Unintended home redirects | none: no row sends a different page to `/`; the PDF is explicitly "not to home" |
| Slash variants | the redirect lookup ignores trailing slashes (`src/lib/redirect-map.ts`), so one rule per path covers `/contact-us` and `/contact-us/`. **Finding (local fixture test, 17 December 2026, local database and build only):** without the slash the rule answers in one hop (301 to the destination, then 200; a query string is carried over). **With the trailing slash, which is the form the old site uses, it takes two hops:** the framework first answers 308 to the same path without the slash, then the rule answers 301. Both are permanent and the visitor arrives, but it breaks the one-hop rule below. Fix before activation (not done in this pass, because it changes slash handling for every address on the site): let the request filter handle trailing slashes itself (`skipTrailingSlashRedirect` plus a rule lookup in `src/proxy.ts`), then repeat this test. Evidence: `redirects-local.log` in the evidence pack |
| Host variants (`enginious.ae`, `www.enginious.ae`, http) | not a per-path matter: at cutover the non-chosen host and http redirect to the chosen https host (Vercel domain settings), then the path rule applies. Whether that is one hop or two on the real domain is **not tested** and must be measured at the rehearsal (LAUNCH.md D5, D6) |
| PDF | CMS redirects cannot serve it: the request filter skips addresses ending in `.pdf`. Needs the approved file at the same path, or a small developer change. Not done |

## Mandatory before domain cutover (not done; stop/go rows S11 and S12 in LAUNCH.md)
1. **One-hop redirects for trailing-slash addresses.** Engineering change in `src/proxy.ts`, then repeat the local test and the rehearsal test. Deliberately not changed in the Phase 6 corrections, because it alters slash handling for every address.
2. **The company profile PDF.** Owner decides keep, replace or retire; if kept or replaced, the approved file must answer at its old address. CMS redirects cannot serve it.

## Still required from the owner before any activation
1. A crawl or Search Console export to confirm the list is complete: the sitemap lists 21 addresses, but four of the owner's ten are not in it, so other unlisted pages may exist.
2. The top landing pages by visits and any pages with links from other sites.
3. Every download that is linked from outside (the company profile PDF is one): keep, replace with an approved file, or retire.
4. The final public host (`enginious.ae` or `www.enginious.ae`). Today the old site answers on the bare host and redirects `www` to it; keeping that avoids changing addresses other sites already link to.
5. Sign-off of each row (the `approval` column), including the `/services/` intent.

## Register columns
`old_path`, `evidence`, `candidate_destination`, `proposed_disposition` (`keep`, `301 proposed`, `410`/`404` when there is no equivalent, `review`), `destination_checked_locally`, `source_validated` (did the old address answer, and with what), `approval` (`pending`, `approved`, `rejected`), `owner`, `tested_result` (date, hops and final status seen at the rehearsal), `notes`.

## Rules
- Map only to a **verified equivalent**. An old page with no equivalent is **not** sent to the homepage: it answers 404, or 410 if it is gone for good.
- One hop. No chains and no loops. Content health > Search reports both, and a redirect that hides a live page.
- Never redirect a path to itself on the same host.
- Keep useful parameters (for example a campaign code); the redirect passes the query string through.
- Redirects are loaded in CMS > Redirects on the **new** site, only after approval, at launch step D6. Nothing is changed on the old site.

## New addresses that exist
`/` `/work` `/work/<slug>` `/technologies` `/technologies/<slug>` `/solutions` `/company` `/company/team` `/uae` `/saudi-arabia` `/europe` `/insights` `/insights/<slug>` `/careers` `/careers/<slug>` `/contact` `/project-brief` `/privacy`; `/experience-finder` and `/inside-the-build` only when switched on.

## Checks at cutover (owner and developer together; see LAUNCH.md)
- Every `approved` row: request the old address on the new domain, with and without the trailing slash, on both hosts: expect the listed final address with status 200, and record the number of hops.
- `http://` to `https://`, and the non-chosen host to the chosen one.
- The TLS certificate covers both hosts.
- Mail records (MX, SPF, DKIM, DMARC) are unchanged.
