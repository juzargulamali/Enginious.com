# Enhancement 04: CMS publishing and team workflows (17 findings) — report

**Status: DRAFT. Not merged. No hosted SQL, hosted CMS write, production configuration, DNS, indexing, mail or launch change was made.** Everything below was run against local stand-ins with synthetic data (local Postgres, local Supabase stand-in, local mail sink). The Vercel preview and any hosted check are listed as pending; a deployment reported as successful is not a browser verification.

Branch `claude/cms-workflow-04`, based on the earlier checkpoint `0a4e9cc` (`codex/cms-workflow-04`, untouched), merge base `main` `a05c7fa`. Migration: one additive file, `supabase/migrations/20261221000000_client_activation.sql`, **applied to the hosted database by the owner on 22 December 2026 (owner-reported and verified by the owner; not independently verified by Claude); Clients not yet started**. Release order, backup, verification and rollback: `docs/cms-setup.md` section 19. Staff guide: `docs/staff-guide-cms-publishing.md`.

## Evidence table (all 17)
Status words: **Complete (local)** = implemented and passing local tests; hosted verification still pending for all rows. Nothing is marked complete on the strength of a hosted check.

| ID | Problem | Behaviour now | Main files | Tests (suite: check) | Before → after | Evidence | Status | Outstanding |
|---|---|---|---|---|---|---|---|---|
| 01 | One "publish imported" action hid two different scopes | Two named actions: "Review all N imported drafts" (every page) and "Start with selected clients (N)"; counts show total vs selected on this page; the two never mix | `ActivationReview.tsx`, `BulkBar.tsx`, `lib/admin/selection.ts`, `lib/cms/activation.ts` | `cms-activation-e2e` (31): 01 checks; `activation.test.ts` | one button → two labelled scopes | `screens/clients-list-readiness-*`, `clients-activation-selected-*` | Complete (local) | hosted check |
| 02 | Only all-or-nothing first start | Administrator-only atomic start with the selected clients; one transaction verifies the exact reviewed set under row locks, publishes, adopts the section; editor never sees it | migration `cms_start_clients`, `actions/import.ts`, `lib/cms/activation.ts` | `cms-start-clients-db` (73, two real Postgres sessions: races, rollback); `cms-activation-e2e` 02 checks; `e04-journey` (one and seven clients) | not possible → 4 actions for one client, 10 for seven | `video/`, `step-counts.json`, `db/` logs | Complete (local) | migration not applied hosted (owner approval) |
| 03 | Readiness not comparable across list, editor, health, server | One shared rule set (`validateForPublish` + link checks). List filters and counts (ready / blocked / awaiting section start / could not be checked); editor "Needed to publish" now uses the same rules (it had missed client permissions) | `lib/cms/readiness.ts`, `content/[type]/page.tsx`, `ContentEditor.tsx` | `readiness-parity-e2e` (51: 15 types × list/editor/server/health); `lifecycle-matrix-e2e` (15); `readiness.test.ts` | editor gap on clients → none | `logs/readiness-parity-e2e.log`, `matrix.json` | Complete (local) | health counts a technology without a category as not blocked (existing, documented difference) |
| 04 | Error report counted reasons, not records | Counts unique records, all reasons grouped per record, each with a link to the field; blocked-only toggle | `ActivationReview.tsx`, `lib/cms/reasons.ts` | `cms-activation-e2e` 03/04 checks | n/a | `screens/clients-activation-all-blocked-*` | Complete (local) | |
| 05 | Review could be stale at publish time | Checked at commit time: id, version, order and featured must match; any edit, archive, reorder or publish since the review stops everything ("Nothing was published. Refresh and review again.") | migration, `lib/cms/activation.ts` | `cms-start-clients-db` (races); `cms-activation-e2e` 05 checks | silent publish of changed draft → refused | db log | Complete (local) | |
| 06 | Selection size mismatched caps | Cap 50 explained in the bar, publish disabled over the cap, enforced on the server (51 refused; replayed server action tested); 0/1/20/50/51/100 | `lib/cms/bulk.ts`, `BulkBar.tsx`, `actions/content.ts` | `cms-workflow-e2e` 06; `bulk.test.ts` | unexplained → explained, server-enforced | `logs/cms-workflow-e2e.log` | Complete (local) | |
| 07 | Failed batches hard to recover | Named outcome per record (done / already live / skipped / failed), "Retry failed only", "Review changed drafts" | `BulkBar.tsx` | `cms-workflow-e2e` 07; `e04-journey` failed batch | re-find and re-tick → one Retry button | `step-counts.json` | Complete (local) | "skipped" outcome covered by unit test only |
| 08 | Editing many records meant back-and-forth | Save draft & next, Previous/Next in the list queue, back to results at the same page | `ContentEditor.tsx` | `cms-workflow-e2e` 08; `e04-journey` consecutive edits | 11 actions + 2 list loads → 7 actions | `step-counts.json` | Complete (local) | |
| 09 | Order/featured applied blind | Live order preview ("Review live order changes") with signature check; hidden when no live rows; stale preview refused | `actions/content.ts` `previewOrder`/`applyOrder`, `ListTools.tsx` | `cms-workflow-e2e` 09; `site-fixes-e2e`; `showroom-visual-e2e` | blind apply → preview first | | Complete (local) | |
| 10 | Import could be repeated | Server action refuses a repeat import (`importBlock`), not only the hidden button | `actions/import.ts`, `lib/cms/activation.ts` | `cms-workflow-e2e` 10; `activation.test.ts` | repeat allowed → refused | | Complete (local) | no rename preview needed because repeat import is blocked outright |
| 11 | Tag/industry changes with unknown reach | Dependency panel: affected records with links, unrelated list, none, and a draft vs live comparison | `lib/cms/settings-dependency.ts`, `SettingsDependency.tsx` | `cms-workflow-e2e` 11; `settings-dependency.test.ts` | none → panel | | Complete (local) | retire-a-used-tag case unit-tested only (local starter set has no technology tags) |
| 12 | Several images uploaded one by one | Staged queue: per-file description, duplicate and same-file detection, per-file result, retry, remove, "apply to all" | `lib/cms/media-queue.ts`, `MediaQueue.tsx`, `MediaUploader.tsx` | `media-queue-e2e` (14); `media-queue.test.ts` | 9 actions for 3 files → 5 | `step-counts.json` | Complete (local) | retry of a fixed file in the browser not exercised |
| 13 | Redirect batch could not be checked first | Dry run: row-numbered reasons (external, loops, chains, duplicates, reserved, not a live target), only passing rows saved, always disabled, re-validated on the server | `lib/cms/redirect-batch.ts`, `RedirectBatch.tsx`, `actions/redirects.ts` | `redirect-batch-e2e` (26); `redirect-batch.test.ts` | | | Complete (local) | real redirect spreadsheet deliberately not imported |
| 14 | Health mixed visitor impact with to-dos | "Where to start": affecting visitors / blocks publishing (by section) / waiting for review / optional; links to the three unpublished relationship targets | `lib/cms/health.ts` `triage`, health `page.tsx` | `cms-workflow-e2e` 14; `health.test.ts` | | `screens/health-triage-*` | Complete (local) | |
| 15 | Audit log unfilterable | Filters (action, person, date range, text), exact count, paging of 50, strict date validation, beyond-last-page state | `lib/cms/audit-query.ts`, audit `page.tsx` | `cms-workflow-e2e` 15; `audit-query.test.ts` | | `screens/audit-log-*` | Complete (local) | |
| 16 | A failed enquiry read looked like "none" | Could not load vs none vs expired file are different messages; dashboard shows "?"; retry re-reads and never emails (mail sink checked) | enquiries pages, `actions/enquiries.ts`, `EnquiryPanel.tsx` | `enquiry-states-e2e` (13); `enquiry-e2e` (39; a test race fixed) | | | Complete (local) | |
| 17 | Finder/Build preview read as "live" | Each feature shows three separate answers: what the preview uses (simulation), public configuration (none / draft only / published / published with newer edits), public switch, and the result for visitors, with a link to the editor | `lib/cms/feature-visibility.ts`, `FeatureVisibility.tsx`, finder and build_stage pages | `feature-visibility-e2e` (14: empty, draft-only, published-off, published-on, both features); `feature-visibility.test.ts` | | `screens/finder-visibility-*`, `build-visibility-*` | Complete (local) | nothing enabled on the hosted site |

## What was found and fixed while verifying (beyond the 17)
- The editor's "Needed to publish" list ignored client permission rules that the server enforced (finding 03 parity test). Fixed.
- `cms_publish` now also refuses a client without the recorded name permission in the database; the older database tests used clients without it and were corrected (`supabase/tests/rls.test.sql`, 228 pass).
- After a refused publish, keyboard focus was left on the page body; it now moves to the first field that needs attention.
- On a 320 px phone the Clients search/filter toolbar, one button row on the Finder page and one on the enquiries page were wider than the screen. Fixed in `admin.css`.
- Test fixtures followed intended behaviour changes (editor URL carries list position; no single-publish button before a section is started; "Save draft" matches two buttons). A cache-timing read in `public-e2e` was made to wait for revalidation.

## Compatibility with the previous database (`previous-schema-e2e`, 7 checks)
The new code on a database without the migration shows "not installed on this database yet" for the selected start, offers no publish button, publishes nothing and never falls back to publishing everything. Review-all, other sections and ordinary publishing keep working. The older code on the new database is unaffected except that the database now also refuses an unpermitted client.

## Release files (tested locally by `scripts/test/client-activation-rollback.sh`, 11 checks)
`supabase/preflight/client_activation_preflight.sql` (read-only), `supabase/rollback/client_activation_rollback.sql` (refuses once Clients run from the CMS), `docs/cms-setup.md` section 19.

## Workflow measurements (user actions counted by the script; "before" is counted by hand from the unchanged flow on `main`, not re-run)
| Journey | Before | After (measured) |
|---|---|---|
| Start with one client | not possible (only all imported drafts; every other draft would first have to be fixed or archived) | 4 actions, 1 page load |
| Start with seven clients | not possible | 10 actions (7 ticks), 1 page load |
| Failed batch of 3 (1 fails), fix and retry | re-find the failed record, tick, Publish selected, confirm again: 8 actions | 7 actions; the retry itself is 2 (Retry failed only, confirm) and cannot touch other records |
| Three consecutive edits | 11 actions, 3 list loads (back, open, edit, save, repeat) | 7 actions, no list reload |
| Three pictures | 9 actions (choose, describe, upload × 3) | 5 actions (choose all, describe × 3, upload all) |
| Ordinary publish of one record | 1 | 1 |

## 15-section lifecycle matrix (`lifecycle-matrix-e2e`, 15 of 15 pass; `matrix.json` in the evidence)
| Section | Kind | Editor | Administrator |
|---|---|---|---|
| setting, project, technology, solution, region, person, company_section, client, page_seo | starter-backed | cannot start the section, no publish button before the start (a pointer to the list review), publishes an update to a live record after the start | imports, reviews and starts the section (client: after permissions were recorded in the fixture) |
| testimonial, article, role, faq, build_stage, finder | created in the CMS | a blank record is refused with the list of what is needed; a valid record publishes; an edit publishes as an update; the live title changes | can open the same record |

## Operations by section (PR #29 review; `lifecycle-matrix-e2e`, now 30 of 30 checks, `matrix-ops.json`)
Every one of the 15 sections was driven through the editor with real controls, on synthetic data. Measured by the script (not hand-counted): reopen a published record, preview of the draft (route returns 200 and the editor shows "Preview draft"), unpublish (editor, confirmation accepted; no longer live, back to a draft), republish, archive then restore (administrator; restored as a draft, then republished), restore of an earlier revision as the current draft while the live version stays unchanged, and permissions (the editor never sees "Delete permanently"; the administrator sees it except in fixed-slug sections).
| Operation | Result in all 15 sections |
|---|---|
| create and edit | starter-backed: after the administrator starts the section the editor edits and publishes an update; created in the CMS: blank refused with the list of what is needed, valid record publishes, edit publishes as an update |
| validation | blank or unapproved record refused with a reason (matrix, `readiness-parity-e2e`, `cms-publish-race-db`) |
| draft, reopen | passed, 15 of 15 |
| preview | passed, 15 of 15 |
| publish, unpublish, republish | passed, 15 of 15 |
| archive, restore, revision restore | passed, 15 of 15 |
| permissions | editor cannot start a section or publish its first content before the start, and never deletes; administrator starts sections. Delete is **unsupported by design** for `setting`, `region`, `page_seo` and `finder` (fixed-slug sections: records are never removed) |
Run gaps: none for these operations. Not covered by this matrix: bulk actions per section (covered for clients and technologies in `cms-workflow-e2e`, `correction-e2e`, `selection-e2e`), hosted behaviour, real devices.

## Browser and accessibility checks (`e04-evidence`, 89 checks, all pass)
12 screens × (320, 390, 768, 1024, 1440 px, plus text at 200% at 1280 and 640): no horizontal page overflow; keyboard: tick a client, reach Start with selected, open the review (focus moves into the panel), approve and reach Publish; focus after a refused publish lands on the first invalid field; a very long client name at 320 px; ticking several clients on a phone keeps the counts readable. On a 320 px phone the select-all header checkbox was not reachable in this test (row ticks work); the cause was not investigated. Real phones, Safari, Firefox and screen readers were not used.

## Not verified (honest list)
Anything hosted: the preview, the hosted database, the hosted CMS. Real devices and browsers other than emulated Chromium. Screen readers. The real client permissions, real redirect spreadsheet and real enquiries (none used).

## Exact decisions needed from the owner (three separate approvals)
1. **Code approval**: may the draft pull request be merged? (Application only; the new start action stays off hosted until step 2.)
2. **Hosted database approval**: may the preflight, backup and the one migration be run on the hosted database, in the order in `docs/cms-setup.md` section 19?
3. **Client showcase activation**: which clients may be named, and when to press "Start with selected clients".
