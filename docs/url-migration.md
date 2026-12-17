# Old-site address register (enginious.ae): PROVISIONAL, nothing activated

**Status, 17 December 2026.** The register holds a **provisional inventory**: the ten candidate addresses supplied by the owner, plus sixteen more that the old site's own sitemap lists. They are candidates: **not a complete export, not approved mappings, and not tested as redirects**. **No redirect has been created, loaded or enabled anywhere, on the old site or the new one, and DNS is untouched.**

**Engineering status, 17 December 2026 (final pre-launch pass, merged in PR #22 as `320b704`; code freeze): the two mandatory engineering requirements are implemented and tested LOCALLY.** (S11) An old address reaches its destination in one redirect with or without the trailing slash. (S12) The company profile PDF is served at its historical address and at a stable address. Nothing is activated, no hosted setting has changed and the mappings below remain provisional and unapproved.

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
| `/wp-content/uploads/2023/12/Company-profile_web.pdf` | `(served in place)` | keep the address: the website itself serves the published company profile here, with no redirect (S12). The approved FILE is uploaded in the CMS by the team (CON-14); the owner still decides keep, replace or retire (OWN-03) | the route exists and is tested with labelled test files | 200 on `enginious.ae`, 17 Dec 2026 | pending |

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
| Chains | none on paper: every destination is a final page. If a chain is ever saved in the table it is followed in memory and answered in ONE redirect (tested). |
| Self-redirect | `/` and the old `/contact/` are "keep": the path is the same on the new site, so no rule is written (a rule would redirect the path to itself) |
| Unintended home redirects | none: no row sends a different page to `/`; the PDF is explicitly "not to home" |
| Slash variants | one rule per path covers `/contact-us` and `/contact-us/`. **Fixed and verified locally (S11):** trailing slashes are handled in `src/proxy.ts` AFTER the rule lookup (`skipTrailingSlashRedirect` in `next.config.ts`), so an old address typed with the slash that the old site uses answers in ONE hop (301, then 200); a query string is carried over; an address with no rule still gets the one 308 that removes the slash (never a second copy of a page). On unchanged `main` the same matrix passes 121 of 176 cases (the 55 failures are the two-hop chains and related slash cases); on this branch 176 of 176. Evidence: `redirects/` in the evidence pack |
| Host variants (`enginious.ae`, `www.enginious.ae`, http) | not a per-path matter: at cutover the non-chosen host and http redirect to the chosen https host (Vercel domain settings), then the path rule applies. Whether that is one hop or two on the real domain is **not tested** and must be measured at the rehearsal (LAUNCH.md D5, D6) |
| PDF | not a redirect at all: the old address and the stable address `/company-profile.pdf` stream the PUBLISHED company profile directly (GET, HEAD and byte ranges; no redirect; honest 404 when none is published, 503 when the CMS or storage cannot be read). CMS redirects still skip `.pdf` addresses by design. Tested locally with labelled test files (57 checks). The approved file is uploaded by the team (CON-14) |

## Engineering requirements S11 and S12: implemented; what is still not done
1. **S11, one-hop redirects for trailing-slash addresses: implemented and verified locally.** `src/proxy.ts` looks the rule up for the address in either form before any slash handling (pure logic and 19 unit tests in `src/lib/redirect-resolve.ts`). Local matrix `scripts/test/redirect-matrix.cjs`, 176 cases on the final build in a closed build, 178 cases in a simulated-launch build (canonical and sitemap checked), 58 cases with the database stand-in stopped. **Still to do, hosted:** repeat on the rehearsal host with the approved rows (QA-07, LAUNCH.md D5 and D6).
2. **S12, the company profile PDF: implemented and verified locally.** Both addresses serve the published CMS profile; replacement is a CMS action (`docs/cms-setup.md` section 18). **Still to do:** the owner's decision (keep, replace, retire: OWN-03), the team uploads the approved file (CON-14), and the hosted check (QA-07).

## All 26 entries accounted for (provisional; none approved)
Every row of the register falls in exactly one of these classes. The local matrix tests every row in both forms (with and without the trailing slash) using LABELLED FIXTURE rules; it proves the mechanism, not the mapping.
| Class | Count | Entries | What the site does today | What is still needed |
|---|---|---|---|---|
| Existing equivalent page (no rule, never a self-redirect) | 2 | `/`, `/contact/` | `/` answers 200; `/contact/` answers one 308 to `/contact` (the site's single address form) | nothing |
| Actual redirect candidates (provisional destination; owner approval pending) | 9 | `/contact-us/`, `/new/contact/` to `/contact`; `/projects/`, `/new/projects/` to `/work`; `/about-us/`, `/new/about-us/` to `/company`; `/new/technology/` and `/products/` to `/technologies`; `/blog/` to `/insights` | no rule is loaded; each would answer one 301 once approved and loaded | approval of each row (OWN-03), then load at launch step D6 |
| Owner decision required (destination not agreed) | 10 | `/services/` (intent to confirm); the seven `/products/<category>/` pages (catalogue only, no category view exists); the two old articles (no equivalent unless republished) | no rule; unknown addresses answer an honest 404 and never the homepage | the owner's decision per row (OWN-03) |
| File served in place | 1 | `/wp-content/uploads/2023/12/Company-profile_web.pdf` | serves the published company profile directly (S12) | decision and approved file (OWN-03, CON-14) |
| No appropriate equivalent (retire suggested) | 4 | `/category/uncategorized/`, `/home-cloned-2370/`, `/lorem-ipsum-dolor-sit-amet-2/`, `/lorem-ipsum-dolor-sit-amet-3/` | 404 (never the homepage) | the owner's confirmation that they are retired |
| **Total** | **26** | | | |

## Host and domain normalisation (separate from the per-address register; documented, NOT done, NOT tested on the real domain)
These are Vercel domain settings and DNS, not CMS redirect rows, and they are decided at launch steps D1, D5 and D7.
- **One public host.** The owner chooses `https://enginious.ae` or `https://www.enginious.ae` (LAUNCH.md D1). On 17 December 2026 the old site answered on the bare host and redirected `www` to it in one hop; keeping the bare host keeps addresses that other sites already link to.
- **The other host and plain `http://`** redirect to the chosen https host with a permanent redirect, configured in Vercel > Domains. The path rules in this register then apply on the chosen host. The number of hops for an old address typed on the non-chosen host or on `http://` (host redirect, then the path rule) is **not tested** and must be measured at the rehearsal (QA-07); the design target is that an address on the chosen https host is one hop, and any host-level redirect in front of it is one more and is documented, not hidden.
- **Certificate** must cover both hosts; **mail records** (MX, SPF, DKIM, DMARC) must not change.
- **Public origin variable** `NEXT_PUBLIC_SITE_URL` (LAUNCH.md D8) makes canonical addresses and the sitemap use the chosen host; the path rules never include a host.

## Still required from the owner before any activation
1. A crawl or Search Console export to confirm the list is complete: the sitemap lists 21 addresses, but four of the owner's ten are not in it, so other unlisted pages may exist.
2. The top landing pages by visits and any pages with links from other sites.
3. Every download that is linked from outside (the company profile PDF is one): keep, replace with an approved file, or retire.
4. The final public host (`enginious.ae` or `www.enginious.ae`). Today the old site answers on the bare host and redirects `www` to it; keeping that avoids changing addresses other sites already link to.
5. Sign-off of each row (the `approval` column), including the `/services/` intent.

## Editable register for the owner
`docs/handover/Enginious-legacy-url-register.xlsx` holds all 26 addresses (current URL, recommended destination and action, reason, owner approval status, owner comments, hosted verification status). It is generated from `docs/url-migration/enginious-ae-url-map.csv` by `python3 scripts/handover/build_owner_deliverables.py`. Every row is `Pending` / `Not tested`; **none is approved**. Approvals are recorded in the workbook and then in the CSV by the developer, never assumed.

## Register columns
`old_path`, `evidence`, `candidate_destination`, `proposed_disposition` (`keep`, `301 proposed`, `410`/`404` when there is no equivalent, `review`), `destination_checked_locally`, `source_validated` (did the old address answer, and with what), `approval` (`pending`, `approved`, `rejected`), `owner`, `tested_result` (date, hops and final status seen at the rehearsal), `notes`.

## Rules
- Map only to a **verified equivalent**. An old page with no equivalent is **not** sent to the homepage: it answers 404, or 410 if it is gone for good.
- One hop. No chains and no loops. Content health > Search reports both, and a redirect that hides a live page.
- Never redirect a path to itself on the same host.
- Keep useful parameters (for example a campaign code). The redirect MERGES the visitor's query string into an internal destination: the destination's own parameters win a clash, repeated values, encoding and the fragment are kept, and nothing is forwarded to an external destination.
- Redirects are loaded in CMS > Redirects on the **new** site, only after approval, at launch step D6. Nothing is changed on the old site.

## New addresses that exist
`/` `/work` `/work/<slug>` `/technologies` `/technologies/<slug>` `/solutions` `/company` `/company/team` `/uae` `/saudi-arabia` `/europe` `/insights` `/insights/<slug>` `/careers` `/careers/<slug>` `/contact` `/project-brief` `/privacy`; `/experience-finder` and `/inside-the-build` only when switched on.

## Checks at cutover (owner and developer together; see LAUNCH.md)
- Every `approved` row: request the old address on the new domain, with and without the trailing slash, on both hosts: expect the listed final address with status 200, and record the number of hops.
- `http://` to `https://`, and the non-chosen host to the chosen one.
- The TLS certificate covers both hosts.
- Mail records (MX, SPF, DKIM, DMARC) are unchanged.
