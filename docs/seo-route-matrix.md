# Route eligibility matrix (search, sharing and structured data)

One rule decides everything: `indexingAllowed()` in `src/lib/seo/indexing.ts`. It is true only when **all three** hold: `ALLOW_INDEXING=true`, the deployment is not a preview or development deployment, and `NEXT_PUBLIC_SITE_URL` is an https address that is not `*.vercel.app`. Anything else is **closed**. The header rule in `next.config.ts` repeats the same test (it cannot import application code).

## The three modes
| Mode | When | Robots header and tag | robots.txt | Sitemap | /llms.txt | Canonical |
|---|---|---|---|---|---|---|
| **Closed** (today, production) | `ALLOW_INDEXING` not `true` | `noindex, nofollow` on every response and page | `Disallow: /` only | empty | 404 | stated only if an approved public origin is configured; never a Vercel or local host |
| **Preview / development** | `VERCEL_ENV` is `preview` or `development`, whatever the flag says | as closed | as closed | empty | 404 | none (no approved origin is used for a preview) |
| **Launch** (owner action, not done) | all three conditions | per route family below | three groups (search, AI search, AI training) with private paths repeated | eligible pages only, on the public origin | listed pages only, when AI search is allowed | self, on the public origin, no query string |

A missing, http or `*.vercel.app` origin keeps everything closed even with the flag set (`scripts/test/indexing-check.sh`, section C).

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
