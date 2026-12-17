# Route eligibility matrix (search, sharing and structured data)

One rule decides everything: `indexingDecision()` in `src/lib/seo/indexing-policy.ts`, a pure file read by the application (`lib/seo/indexing.ts`: page tags, robots.txt, sitemap, llms.txt, structured data) **and** by `next.config.ts` (the `X-Robots-Tag` header), so tags and headers cannot disagree. Indexing opens only when **all three** hold:

1. `ALLOW_INDEXING` is exactly `true` (not `TRUE`, `1`, `yes` or a padded value);
2. `VERCEL_ENV` is exactly `production` (unset, `preview`, `development` or anything else is closed; `NODE_ENV` is never consulted, because every production build sets it);
3. `NEXT_PUBLIC_SITE_URL` is a valid public HTTPS origin: `https://host` or `https://host/` only. Rejected: text that does not parse, another scheme, credentials, a port, a path, a query, a fragment, a trailing dot, single-label and local names (`localhost`, `.local`, `.internal`, `.test`, `.example`, `.invalid` and similar), every IP address, and Vercel deployment hosts (`*.vercel.app`, `*.vercel.dev`, `*.vercel.sh`, `*.now.sh`). Look-alikes such as `notvercel.app` are ordinary domains and pass. An internationalised name must be in its `xn--` form.

**Deployment assumption:** the site runs on Vercel, which sets `VERCEL_ENV`. On another host the operator must set `VERCEL_ENV=production` on purpose. A local launch simulation sets all three by hand (`scripts/test/indexing-check.sh`, `scripts/test/seo-audit.sh`; the reserved public name `www.example.org` stands in for the real domain).

**Two different questions, kept apart:**
- *May this page be indexed?* (robots header and tag). Closed mode: no page. Launch: per family below.
- *May this page name a canonical address?* Only when a valid public origin is configured, and never a fallback host. `/project-brief` never has one. `/privacy` is noindex **and** keeps its own canonical. A CMS page marked "hide from search engines" is noindex and keeps its canonical. Neither `/privacy` nor `/project-brief` is in the sitemap or llms.txt.

**Rendering base (not a public address):** Next needs a base to turn relative sharing-image paths into full addresses. It is the valid public origin, else the deployment's own Vercel host, else localhost, and it never throws on a bad setting. It is used for sharing-image addresses and the staff link in notification emails only: never for canonical links, the sitemap, structured data, robots.txt or llms.txt.

## The modes
| Mode | When | Robots header and tag | robots.txt | Sitemap | /llms.txt | Canonical |
|---|---|---|---|---|---|---|
| **Closed, no valid origin** (missing, malformed, local, IP or Vercel host) | any environment | `noindex, nofollow` on every response and page | `Disallow: /` only, no sitemap line | empty | 404 | **none anywhere**; structured data carries no URL |
| **Closed, valid origin configured** (launch step D8 before D10; also a preview given the variable) | opt-in missing, or `VERCEL_ENV` not `production` | as above | as above | empty | 404 | the page's own address on the public origin (prepares launch; the page is still noindex) |
| **Launch** (owner action, not done) | all three conditions | per route family below | three groups (search, AI search, AI training) with private paths repeated | eligible pages only, on the public origin | listed pages only, when AI search is allowed | self, on the public origin, no query string |

Admin, API and `/setup-check` are `noindex` in every mode. Proven by `scripts/test/indexing-check.sh` (sections A to E, rendered responses and headers) and `src/lib/seo/indexing-policy.test.ts`.

**/llms.txt links:** every link follows the sitemap rule (`listedAt` in `src/lib/seo/llms.ts`). A link into a page follows its parent: the service anchors (`/solutions#...`) are written only while Solutions itself may be listed. If Solutions is hidden from search engines or its canonical points elsewhere, no service anchor is written and the fragment is never attached to another address. A heading with nothing under it is omitted.

## Route families at launch
| Route family | Indexable | Canonical | In sitemap | Sharing preview | Structured data | Internal links |
|---|---|---|---|---|---|---|
| Home `/` | yes | self | yes | title, description, image | Organization (three offices by city and country), WebSite | to every section, regions, featured work |
| Sections: `/work`, `/technologies`, `/solutions`, `/company`, `/company/team`, `/insights`, `/careers`, `/contact` | yes, unless hidden in Page search settings | self, or the CMS override | yes, unless hidden or the canonical points elsewhere | yes | BreadcrumbList; Service list on Solutions; FAQPage where questions are shown | to detail pages |
| Regions: `/uae`, `/saudi-arabia`, `/europe` | yes | self | yes | yes | WebPage about the office (Place), BreadcrumbList, FAQPage where questions are shown | services, projects in that market, technologies, own enquiry route |
| Case study `/work/<slug>` | yes when published and not hidden | self | yes | cover, else first photograph, else default | CreativeWork, BreadcrumbList, VideoObject only when every fact is real | technologies used, related work, enquiry |
| Technology `/technologies/<slug>` | as above | self | yes | first public picture, else default | BreadcrumbList, FAQPage, VideoObject under the same rule | projects that used it, related technologies, enquiry |
| Article `/insights/<slug>`, role `/careers/<slug>` | as above | self | yes, with the record's own date | yes | Article / JobPosting, BreadcrumbList | section |
| Experience Finder, Inside the Build | only when live (published, switched on, ready); otherwise the address answers 404 and nothing links to it | self | only when live | yes | BreadcrumbList | from Technologies and the homepage when live |
| Project brief `/project-brief` | **never** (personal, transactional) | none | no | title only | none | from the brief button |
| Privacy `/privacy` | no (kept out on purpose) | self | no | minimal | none | footer |
| Admin `/admin/*`, API `/api/*`, `/setup-check` | **never**, in every mode (header) | none | no | none | none | none |
| Unknown address | 404, noindex | none | no | none | none | none |

## Addresses with a query string
Filters (`/work?industry=`), selections (`/contact?region=`, `/contact?project=`, `/experience-finder?step=`), tracking parameters (`utm_*`, `gclid`, `fbclid`) and anchors all answer normally and keep the visitor's state. Each names the plain page as its canonical address, so a search engine sees one page. They are never listed in the sitemap.

## Renamed and retired addresses
A renamed record keeps working through the slug history and the CMS redirects (Content health reports loops, chains and redirects that hide a live page). A retired address with no equivalent answers 404; it is not sent to the homepage.

## What is not access control
`robots.txt` and `noindex` are requests to well-behaved crawlers. Admin pages and private files are protected by sign-in and storage rules, not by these.

## How it is checked (local stand-ins and labelled fixtures only)
- `bash scripts/test/seo-audit.sh <out>`: builds closed and simulated launch from one database, crawls every reachable page and checks this matrix (14 checks closed, 29 at launch). Writes `matrix-closed.md`, `matrix-open.md`, the robots, sitemap and llms outputs and sample page heads.
- `bash scripts/test/indexing-check.sh`: five builds for the fail-closed cases (production without the flag; preview with the flag; no origin; a `vercel.app` origin; launched).
- `src/lib/seo/robots.test.ts`, `jsonld.test.ts`: both CMS crawler switches independently, private paths repeated in every allowed group, safe serialisation.
