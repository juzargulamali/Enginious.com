# Launch runbook (NOT started; nothing below has been done)

**State, 17 December 2026.** All six development phases are merged to `main` (Phase 6 as `783a50c`); the merge launched nothing. The new site runs on Vercel with indexing closed. **CODE FREEZE since the final pre-launch pass (PR #22, `320b704`) was merged and deployed. S11 and S12 in section B: the application engineering is complete and merged, tested locally only; the rehearsal-host verification (QA-07) is still to do, so both rows stay STOP until it passes.** The owner's step-by-step list is `docs/handover/Enginious-owner-launch-checklist.docx`. `enginious.ae` still serves the existing site (`www.enginious.ae` redirects to it; checked read-only on 17 December 2026). DNS, mail, environment variables, crawler policy and the hosted CMS are untouched by the developer. The Experience Finder and Inside the Build are off. This document separates what is safe to do now from what needs the owner's approval, step by step. **Do not run a step marked OWNER without the owner's explicit go-ahead for that step.**

Related: team checklist `docs/content-todo.md` (top table) · route rules `docs/seo-route-matrix.md` · crawler switches `docs/seo-crawlers.md` · old addresses `docs/url-migration.md` · after launch `docs/ai-visibility-worksheet.md` · database `docs/cms-setup.md` section 16.

## A. Safe now (no approval needed; changes nothing public)
| # | Who | Check | Expected |
|---|---|---|---|
| A1 | Developer | `bash scripts/test/seo-audit.sh` and `bash scripts/test/indexing-check.sh` on the release commit | all pass |
| A2 | Team | Work through the P1 rows of the team checklist | Content health shows no blocker |
| A3 | Owner | Open the preview and read every page as a first-time buyer | wording approved |
| A4 | QA | Real iPhone Safari, Android Chrome, desktop Firefox and Safari on the preview (QA-02 to QA-04) | checklist returned |
| A5 | Owner | Supply the old site's address export (OWN-03) | register filled and approved |

## B. Stop / go (every row must be Go before section D)
| # | Criterion | Go when | Stop when |
|---|---|---|---|
| S1 | Content approvals | no published client, testimonial or portrait lacks its approval | any is unapproved |
| S2 | Offices | the three offices read the same on Contact, regional pages, map list and structured data | any difference |
| S3 | Enquiries | QA-01 passed on the hosted site: confirmation, stored enquiry, inbox and email agree, right office | any disagreement, or email not received |
| S4 | Real devices | QA-02 to QA-04 returned with no blocking defect | a blocking defect |
| S5 | Privacy | notice approved; names the analytics provider if one is used | not approved |
| S6 | Old addresses | every row of the register is approved, loaded and tested on the preview | untested rows |
| S7 | Search wording | Content health > Search has no missing or duplicate title on the fixed pages | open items on important pages |
| S8 | Backup | a database backup taken today and a restore point noted | none |
| S9 | Preview privacy | preview deployments are not publicly linked; `/setup-check` retired or its token rotated | exposed |
| S10 | Crawler policy | the two switches decided by the owner (OWN-04) | undecided |
| S11 | **Redirects: one hop (MANDATORY before domain cutover; engineering implemented locally, hosted proof pending)** | old addresses with a trailing slash reach their destination in ONE hop on the rehearsal host (QA-07), with the approved rows loaded. Engineering: `src/proxy.ts` handles the slash after the rule lookup; local matrix 176 of 176 (unchanged `main`: 121 of 176); details in `docs/url-migration.md` | two hops, or not measured on the rehearsal host |
| S12 | **Company profile PDF (MANDATORY before domain cutover; engineering implemented locally, decision and file pending)** | owner decision recorded (OWN-03: keep, replace or retire); if kept or replaced, the approved file (CON-14) answers at `/company-profile.pdf` AND `/wp-content/uploads/2023/12/Company-profile_web.pdf` on the rehearsal host (QA-07), with no redirect. Replacement is done in the CMS (`docs/cms-setup.md` section 18) | undecided, no approved file, or either address answers 404 or redirects |

## C. Database and enquiries during any rollback
The Phase 5 structured enquiry form stays in place through every step here. **Rolling the application back to an earlier build is not a complete rollback for staff:** the earlier inbox cannot show the checked / unchecked flag, the reference project or the brief answers of structured enquiries. Prefer rolling back to the previous Phase 5 or Phase 6 build (which reads everything). If an older build must be used, follow `docs/cms-setup.md` 16.7 first. Never run the schema rollback as part of a launch rollback.

## D. High-impact steps (OWNER approval for each; in this order)
| # | Step | Who | Exact check | Expected | If it fails | Rollback |
|---|---|---|---|---|---|---|
| D1 | Decide the one public address (`www.enginious.ae` or `enginious.ae`) | OWNER | written decision | one https origin | do not continue | none needed |
| D2 | Fresh database backup | OWNER | Supabase > Database > Backups shows today's backup; export of enquiries stored privately | backup listed | do not continue | none needed |
| D3 | Record current DNS | OWNER / IT | save every record of the zone (A, AAAA, CNAME, MX, TXT for SPF, DKIM, DMARC, verification records) and the TTLs | a file that can restore the zone | do not continue | none needed |
| D4 | Lower the TTL of the web records only | IT | TTL 300 on the records that will change, at least one old TTL before D7 | propagated | wait | restore the TTL |
| D5 | Rehearse on a subdomain | Developer + OWNER | add `new.enginious.ae` in Vercel > Domains; certificate issued; site opens; still `noindex` | 200, valid certificate, `X-Robots-Tag: noindex` | fix before continuing | remove the subdomain |
| D6 | Load and test redirects (the engineering for S11 and S12 is in place; their hosted checks are QA-07) | Developer | each approved row of the register on the subdomain, with and without the trailing slash; the PDF address | one 301 then 200; the PDF as decided | correct the row | disable the redirect in the CMS |
| D7 | Point the domain | OWNER / IT | add both hosts in Vercel; change only the web records Vercel shows; **MX, SPF, DKIM, DMARC unchanged** | both hosts open the new site over https; the non-chosen host redirects in one hop; send and receive a test email | restore the records saved in D3 | restore D3 records (takes one TTL) |
| D8 | Set the public origin | Developer, on OWNER's word | `NEXT_PUBLIC_SITE_URL` = the address from D1 written exactly as `https://host` (no path, port, query or trailing dot; a malformed, local, IP or `vercel.app` value is ignored and the site simply stays closed with no canonical), Production scope only; redeploy | canonical addresses show the public origin; site still `noindex` | remove the variable, redeploy | remove the variable |
| D9 | Smoke test, still closed | QA | home, one technology, one case study, each region, Contact (one approved test enquiry), consent choice if analytics is on, admin sign-in | all correct; enquiry reaches the right office | stop; fix; repeat | redeploy the previous build (see C) |
| D10 | Release indexing | OWNER | `ALLOW_INDEXING=true` (exactly that text), Production scope only, so it applies where Vercel sets `VERCEL_ENV=production`; redeploy; then view source of the home page, `/robots.txt`, `/sitemap.xml`, `/admin/login` | no `noindex` on public pages; robots allows `/` and closes `/admin`, `/api`; sitemap on the public domain only; admin still `noindex` | set the variable back and redeploy at once | remove the variable and redeploy: the site is closed again within minutes; already-crawled pages drop out over days |
| D11 | Submit the sitemap | OWNER | verify the domain in Google Search Console and Bing Webmaster Tools (DNS TXT record: an addition, not a change); submit `/sitemap.xml` | "Success" in both | check the sitemap opens publicly | remove the sitemap in the consoles |
| D12 | Restore the TTL | IT | TTL back to normal after 48 stable hours | done | none | none |

Preview deployments stay closed whatever variable is set: the rule is in the code, not in the settings.

**What to expect at each stage (so nobody reads a correct state as a fault):**
| Stage | Public pages | Canonical link | Sitemap / llms.txt |
|---|---|---|---|
| While no valid public origin is set (the hosted value was not read by the build session) | `noindex` header and tag | none on any page | empty / 404 |
| After D8, before D10 | still `noindex` | each page's own address on the public origin | empty / 404 |
| After D10 | indexable, except the next two rows and anything hidden in the CMS | as above | listed pages only |
| `/privacy`, always | `noindex` | **its own canonical** (from D8) | never listed |
| `/project-brief`, always | `noindex` | **no canonical** | never listed |

Noindex and canonical are separate signals: a page can be kept out of search and still name its own address. Indexing opens only with all three of: `ALLOW_INDEXING` exactly `true`, `VERCEL_ENV` exactly `production`, and a valid public https origin (`docs/seo-route-matrix.md`). If analytics is approved later, the footer shows the visitor's analytics choice; with no provider configured (today) it is absent.

## E. After launch
| When | Who | Check | Expected | If not |
|---|---|---|---|---|
| 24 hours | Developer | `/robots.txt`, `/sitemap.xml`, three public pages, `/admin/login` headers; Vercel error log; one enquiry in the inbox with a delivered notification | as D10; no new errors | fix forward, or close indexing (D10 rollback) |
| 24 hours | OWNER | mail still arrives and sends | normal | restore mail records from D3 |
| 7 days | OWNER / Content | Search Console: pages discovered, no "blocked by robots" on public pages, no soft 404; old addresses redirecting; Content health | pages being indexed | correct the reported pages |
| 30 days | Content | Search Console queries and pages; run `docs/ai-visibility-worksheet.md`; review redirect hits for old addresses with no row | accurate descriptions; few 404s for old addresses | add rows to the register; improve target pages |
| 30 days | OWNER | decide: Experience Finder, Inside the Build, analytics, Arabic | decisions recorded | none |

## F. Still open and outside this runbook
- Enhancement 04 (CMS publishing and team workflows) is a DRAFT pull request. Three separate owner approvals: code, hosted database step, client showcase activation. Order and rollback: `docs/cms-setup.md` section 19. It is not a launch step and changes nothing about DNS, indexing or environment.
- Plans: Vercel Pro (the Hobby plan is non-commercial) and Supabase Pro (backups, no pausing): owner decision.
- Notification email: provider variables set and tested with an override address on a preview before production (`docs/cms-setup.md`).
- Arabic / right-to-left: separate approved work (`docs/i18n-plan.md`); no language links exist and none should be added before reviewed Arabic content exists.
- Marketing campaigns, lead management and growth reporting: Enginious OS, not this site.
