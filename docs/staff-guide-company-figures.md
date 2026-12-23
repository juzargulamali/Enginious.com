# Team guide: homepage company figures (Site settings)

Short version: **save, approve, publish.** Saving never approves. Nothing is live until you publish Site settings. Everything is in one area: **Site settings > Homepage company figures**.

Screenshots for each step are in `docs/screenshots/pr32-figures/` (made with synthetic figures on a local copy, never with real data).

| Step | What you do | What you see | Screenshot |
|---|---|---|---|
| 1 | Open Site settings. Find **Homepage company figures**. | One summary line, for example "Live: figures hidden. Draft: switched off." and the three-step path (save, approve, publish). | `fig-01-start.png` |
| 2 | Tick **Show the company figures row on the homepage**. Add two to four rows: a label, a number or a year, an optional plus sign and a short note. New rows start visible. Press **Save**. | "Live: figures hidden. Draft: 0 of 2 required figures ready. Approve Team members to continue." The row is labelled "Waiting for approval" with its exact saved label and value beside the button. | `fig-02-saved-awaiting-approval.png` |
| 3 | An **administrator** presses **Approve this saved figure** on each row. Editors can edit and save but not approve. | The row turns Approved. The summary counts the ready figures. Nothing is live yet. | `fig-03-ready-to-publish.png` |
| 4 | When two to four figures are approved the panel offers **Publish Site settings**. | "Live: figures hidden. Draft: 2 of 2 ready. Publish Site settings to show them." If other, unrelated Site settings changes are waiting, the panel lists them first: publishing sends those live too. | `fig-03-ready-to-publish.png` (publish button waiting) |
| 5 | Press **Publish Site settings**. | "Published. The public page shows the figures." Check the homepage below the hero. | `fig-04-published.png` |

Also in the folder: `fig-05-changed-since-approval.png` (a figure edited after approval), `fig-06-editor-view.png` (what an editor sees: no approve button, told who can approve) and `fig-07-fifth-refused.png` (the save is refused when more than four figures are visible).

## Rules worth remembering
- A figure is approved for the **exact saved** label, number, plus sign and note. Change any of them and its approval is cleared; reorder, hide and unrelated edits keep it.
- Fewer than two ready figures: the row is hidden (no empty box). More than four visible figures cannot be saved.
- If you have unsaved changes the Approve and Publish buttons wait for you to save.
- If someone else saved after you opened the page, you are told to reload; nothing is approved on an out-of-date page.
- Restoring an older revision of Site settings never brings an approval back; approve again.
- If the panel says **Setup unavailable**, the database update that records approvals has not been applied yet. Drafts save; nothing can be approved until it is applied (ask the person who looks after the database).
- Source and review notes go in the staff-only evidence list (collapsed under the rows); visitors never see them.

## Homepage "Selected work" (Featured projects)
Mark a project **Featured** and publish it. The homepage shows Featured projects in the order of the Projects list, **at most six**. A seventh is not shown on the homepage (it stays on Work): un-feature one or move it up. With none Featured, no cards show. The two proof figures above the row come from the first **verified** outcome of the shown projects, and are omitted when there is none.
