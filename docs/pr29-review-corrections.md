# PR #29 independent review: corrections and evidence

Review of head `e516d7d` (tested application `bd42d26`, main `a05c7fa`). Local stand-ins and synthetic data only. No hosted SQL, no hosted CMS write, no client publication, no mail, no launch change, nothing merged. Hosted and real-device checks are separate and still pending.

## 1. Finding 05: ordinary publication must check the copy it writes — CONFIRMED, FIXED

**Reproduced first** on the reviewed head with two real local database sessions and Clients already active (`scripts/test/cms-publish-race-db.cjs`). Synchronisation is deterministic, not timed: a controller session holds the publish advisory lock; the publisher is observed in `pg_stat_activity` waiting on that lock; an editor session then commits a change to the draft; the lock is released and the publisher resumes.

Before the fix (`review2/BEFORE-cms-publish-race-db.log`, 17 pass, **7 fail**): `cms_publish` read `type, draft` before taking the lock, checked that stale copy, then `cms_publish_core` locked and re-read the row later.
- fresh draft, name permission withdrawn while waiting: **published anyway** (public copy created at the newer version);
- already live with a pending edit, permission withdrawn while waiting: the **live copy was replaced** by the unapproved pending edit and a new published revision was written;
- dark-only logo (`logo_dark`) with `_logo_approved` withdrawn while waiting: **published with the logo**;
- the administrator path behaved the same.
Relationship approval withdrawn and approved wording cleared were refused only because the reference guard re-read the row; they are kept as tests.

**Fix** (`20261221000000_client_activation.sql`, unapplied when this review was written; since applied by the owner, see `docs/HANDOVER.md`; idempotent): `cms_publish` now takes the publish advisory lock first and then reads `type, draft` with `FOR UPDATE`. The permission check, the reference guard and the copy written by `cms_publish_core` are therefore the same locked version. A change committed while the call waited is either seen by the check (and refused) or cannot happen until the publish finished.

After (`review2/AFTER-cms-publish-race-db.log`): **24 pass, 0 fail**. For every case: refused with the permission message; nothing public; no published revision; the previous live copy (and its version) unchanged; the editor's latest draft kept; no audit entry. A harmless concurrent edit publishes the latest draft and the published revision equals the public copy version. Name approval, dark-only logo approval, relationship approval and relationship wording are tested separately. Administrator and editor use the same function and the same result. A 4-record by 3-session storm (publish, edit, unpublish) produced no deadlock and no partial write.

**Lock order** (one order everywhere): 1. publish advisory lock `enginious.cms_publish`; 2. the record row. `cms_start_clients` (lock, then `FOR UPDATE` on the reviewed rows), ordinary `cms_publish`, bulk publish (the application calls `cms_publish` per record), `cms_publish_reviewed_import`, and now `cms_unpublish` and `cms_archive` all follow it.

**Legacy `cms_publish_reviewed_import(p_type, p_reviewed)`** takes a type and a confirmation, not the reviewed set. After this migration it would have published whatever client drafts exist now. It now refuses `'client'` ("Clients are started from the reviewed list ... Nothing was published."); other types are unchanged except for the lock order. Tests (`cms-start-clients-db`, 75): the call is refused for administrators with failing drafts, with all-passing drafts, and for editors (42501); nothing is published. Consequence for compatibility: **the previously deployed application, on a database with this migration, can no longer start Clients with "Review all imported drafts"**; it shows the refusal. The release order (code first, then migration) means the new application is already running. If the migration is ever applied first, the new application is not affected (it uses `cms_start_clients`).

**Previous-schema behaviour is separate and unchanged** (`previous-schema-e2e`, 7): on a database WITHOUT the migration, "Start with selected clients" is blocked, publishes nothing and offers no button. "Review all N imported drafts" is a different button and, on that old schema, still publishes every imported draft (the older function). **That is not a workaround for the blocked selected start and must never be advised as one.** Applying the migration is the only way to start with selected clients. Selected activation is never downgraded to a full import by the application (tested).

**Release files on isolated databases** (`client-activation-rollback.sh`, 13 checks): preflight before and after; migration applies twice; totals identical; rollback before activation restores the previous `cms_publish`, `cms_unpublish`, `cms_archive` and `cms_publish_reviewed_import` bodies and the migration re-applies; rollback after activation is refused ("STOPPED: Clients are already running from the CMS") and removes nothing. Post-activation recovery stays a separate, reviewed, owner-approved change (`docs/cms-setup.md` 19.5).

## 2. Findings 01, 06, 07: selecting a page on phones, honest checkbox state — CONFIRMED, FIXED

Confirmed: at 760px and below the table header is hidden and it held the only "select this page" box, so phones had no select-all (the earlier 320px evidence ticked three rows one by one). `BulkBar` set rows from the master box but never updated the master box when rows changed.

Fix: one labelled control "Select this page (N rows)" above the cards in the shared list page (every content type), with the scope text "Only the rows shown on this page. At most 50 at once; nothing is published until you confirm." Exactly one of the two controls is visible and accessible in any layout (header box above 760px, card control at 760px and below). `BulkBar` now keeps every select-page box in step with the rows (ticked / mixed / empty / disabled when there are no rows) after every change, Back/forward and row replacement. Pages hold 20 rows (50 only for the technology category view), so a page can never exceed the 50-record limit; the 51/100 cases cannot be reached by selecting a page, and the server and bar still refuse more than 50.

Evidence (`selection-e2e`, **177 pass, 0 fail**; before: `BEFORE-selection-e2e.log` fails at 320, 390, 760 (no control) and at 761 (header box stays unticked/not mixed after untick, retick, manual tick of all rows)). Real controls found by accessible name; state is only read, nothing is force-clicked or injected. Widths 320, 390, 760, 761, 768, 1440; no rows; select all; untick one (mixed); retick; Clear; manual tick of all rows; unticking the control; page switch (15 rows on page 2); Back; filter change; one-client activation, review discarded when the selection changes, cancel, first publication; ordinary publication after activation (confirmation first, nothing published before it), refused rows, "Retry failed only" (only failed rows ticked, mixed, confirmation asked again, nothing runs by itself); keyboard Space; touch taps (44px row); text at 200%; live resize between 320, 390, 760, 761, 1440; technology list and its empty state. Screens and a recording are in `review2/selection/`.

## 3. Evidence and release record

- **Final code SHA** and the full-run summary are recorded in the PR description and `review2/README.txt`.
- **Carried forward unchanged** from the reviewed head: all 17 Enhancement 04 changes, measurements (`step-counts.json`), the redacted evidence from `bd42d26`. Re-run on the final code: every suite listed in the PR.
- **Measured vs hand-counted steps**: "after" counts come from the script (`e04-journey`, actions and page loads counted by the harness). "Before" counts were hand-counted from the unchanged flow and are labelled so.
- **Operations matrix** (original brief operations by section): see the table in `docs/enhancement-04-report.md`, section "Operations by section".
