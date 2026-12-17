# Old-site address register (enginious.ae): INPUT MISSING

**Status, 17 December 2026: not started, because the input is missing.** `www.enginious.ae` is the existing public site. It could not be opened from the build environment (the network policy blocks it) and no export has been supplied, so **no old address is recorded and none has been guessed**. The existing site stays exactly as it is until the owner approves the domain step in `LAUNCH.md`. No redirect has been deployed anywhere.

## What the owner sends (any one)
1. The old site's sitemap (`/sitemap.xml`, and `sitemap_index.xml` if there is one), saved as a file.
2. Google Search Console > Pages > Export, and Performance > Pages (the 50 to 100 most visited).
3. A crawl export (for example Screaming Frog, Internal > HTML, as CSV).
Also useful: any pages that other sites link to, and printed material or email signatures that carry a web address.

## The register
File: `docs/url-migration/enginious-ae-url-map.csv`. One row per old address.

| Column | Meaning |
|---|---|
| `old_url` | The full old address, exactly as exported |
| `evidence` | Where it came from: sitemap, Search Console, crawl, backlink, print |
| `old_title` | Its title on the old site |
| `new_path` | The verified equivalent on the new site, or empty |
| `action` | `301` to the equivalent; `keep` when the address is unchanged; `410`/`404` when there is no equivalent; `review` when unsure |
| `status` | `proposed`, `approved`, `loaded`, `tested` |
| `owner` | Who approves the row |
| `tested_result` | Date, final address and status code seen on the preview |
| `notes` | Anything a reviewer needs |

## Rules
- Map only to a **verified equivalent**. An old product page goes to its technology page, or to `/technologies` when the product has no page. An old page with no equivalent is **not** sent to the homepage: it answers 404, or 410 if it is gone for good.
- One hop. No chains (old > interim > new) and no loops. Content health > Search reports both, and reports a redirect that hides a live page.
- Keep useful parameters (for example a campaign code). Drop only parameters that mean nothing on the new site.
- Decide `www` against the bare domain once (`LAUNCH.md`, step D1): the other redirects to it, and http redirects to https.
- Redirects are loaded in CMS > Redirects on the **new** site (external destinations need the host listed in Site settings > Redirects > Allowed redirect hosts). Nothing is changed on the old site.

## New addresses that exist
`/` `/work` `/work/<slug>` `/technologies` `/technologies/<slug>` `/solutions` `/company` `/company/team` `/uae` `/saudi-arabia` `/europe` `/insights` `/insights/<slug>` `/careers` `/careers/<slug>` `/contact` `/project-brief` `/privacy`; `/experience-finder` and `/inside-the-build` only when switched on.

## Checks at cutover (owner and developer together; see LAUNCH.md)
- Every `approved` row: request the old address on the new domain, expect one 301 to the listed address, then 200.
- `http://` to `https://`, and the non-chosen host to the chosen one: one hop each.
- The TLS certificate covers both hosts.
- Mail records (MX, SPF, DKIM, DMARC) are unchanged.
